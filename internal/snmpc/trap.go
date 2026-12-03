package snmpc

import (
	"fmt"
	"log"
	"net"
	"strings"
	"sync"
	"sync/atomic"
	"time"

	"github.com/gosnmp/gosnmp"
)

// Trap is a received notification, normalised to the SNMPv2 shape.
type Trap struct {
	ID        int64     `json:"id"`
	Time      time.Time `json:"time"`
	Source    string    `json:"source"`
	Version   string    `json:"version"`
	Community string    `json:"community,omitempty"`
	User      string    `json:"user,omitempty"`
	Inform    bool      `json:"inform"`
	TrapOid   string    `json:"trapOid"`
	Uptime    string    `json:"uptime,omitempty"`
	VarBinds  []VarBind `json:"varbinds"`
}

// TrapConfig configures the receiver.
type TrapConfig struct {
	Address string `json:"address"` // host:port, e.g. "0.0.0.0:1162"
	// Optional SNMPv3 user for authenticated/encrypted traps.
	User      string `json:"user,omitempty"`
	SecLevel  string `json:"secLevel,omitempty"`
	AuthProto string `json:"authProto,omitempty"`
	AuthPass  string `json:"authPass,omitempty"`
	PrivProto string `json:"privProto,omitempty"`
	PrivPass  string `json:"privPass,omitempty"`
}

// TrapReceiver wraps gosnmp.TrapListener with start/stop semantics.
type TrapReceiver struct {
	mu      sync.Mutex
	tl      *gosnmp.TrapListener
	addr    string
	nextID  atomic.Int64
	OnTrap  func(Trap)
	OnError func(error)
}

const (
	oidSysUpTime   = "1.3.6.1.2.1.1.3.0"
	oidSnmpTrapOID = "1.3.6.1.6.3.1.1.4.1.0"
)

func (r *TrapReceiver) Running() (bool, string) {
	r.mu.Lock()
	defer r.mu.Unlock()
	return r.tl != nil, r.addr
}

func (r *TrapReceiver) Start(cfg TrapConfig) error {
	r.Stop()
	params := &gosnmp.GoSNMP{
		Port:      0,
		Transport: "udp",
		Version:   gosnmp.Version2c,
		Timeout:   2 * time.Second,
		Logger:    gosnmp.NewLogger(log.New(nopWriter{}, "", 0)),
	}
	if cfg.User != "" {
		a := Agent{Version: "3", User: cfg.User, SecLevel: cfg.SecLevel, AuthProto: cfg.AuthProto,
			AuthPass: cfg.AuthPass, PrivProto: cfg.PrivProto, PrivPass: cfg.PrivPass}
		usm, flags, err := usmFor(a)
		if err != nil {
			return err
		}
		params.Version = gosnmp.Version3
		params.SecurityModel = gosnmp.UserSecurityModel
		params.MsgFlags = flags
		params.SecurityParameters = usm
	}

	tl := gosnmp.NewTrapListener()
	tl.Params = params
	tl.OnNewTrap = r.handle

	errc := make(chan error, 1)
	go func() { errc <- tl.Listen(cfg.Address) }()
	select {
	case <-tl.Listening():
	case err := <-errc:
		return friendlyListenErr(cfg.Address, err)
	case <-time.After(3 * time.Second):
		tl.Close()
		return fmt.Errorf("timed out starting trap listener on %s", cfg.Address)
	}
	go func() {
		if err := <-errc; err != nil && r.OnError != nil {
			r.OnError(err)
		}
	}()
	r.mu.Lock()
	r.tl, r.addr = tl, cfg.Address
	r.mu.Unlock()
	return nil
}

func (r *TrapReceiver) Stop() {
	r.mu.Lock()
	tl := r.tl
	r.tl, r.addr = nil, ""
	r.mu.Unlock()
	if tl != nil {
		tl.Close()
	}
}

func (r *TrapReceiver) handle(p *gosnmp.SnmpPacket, addr *net.UDPAddr) {
	t := Trap{
		ID:        r.nextID.Add(1),
		Time:      time.Now(),
		Source:    addr.IP.String(),
		Community: p.Community,
		Inform:    p.PDUType == gosnmp.InformRequest,
	}
	switch p.Version {
	case gosnmp.Version1:
		t.Version = "v1"
	case gosnmp.Version3:
		t.Version = "v3"
		t.Community = ""
		if usm, ok := p.SecurityParameters.(*gosnmp.UsmSecurityParameters); ok {
			t.User = usm.UserName
		}
	default:
		t.Version = "v2c"
	}
	vbs := Convert(p.Variables)
	if p.Version == gosnmp.Version1 {
		// RFC 3584 section 3.1: map a v1 trap to its v2 snmpTrapOID.
		ent := strings.TrimPrefix(p.Enterprise, ".")
		if p.GenericTrap >= 0 && p.GenericTrap < 6 {
			t.TrapOid = fmt.Sprintf("1.3.6.1.6.3.1.1.5.%d", p.GenericTrap+1)
		} else {
			t.TrapOid = fmt.Sprintf("%s.0.%d", ent, p.SpecificTrap)
		}
		if p.AgentAddress != "" && p.AgentAddress != "0.0.0.0" {
			t.Source = p.AgentAddress
		}
		t.Uptime = fmt.Sprint(p.Timestamp)
		t.VarBinds = vbs
	} else {
		for _, vb := range vbs {
			switch vb.Oid {
			case oidSysUpTime:
				t.Uptime = vb.Value
			case oidSnmpTrapOID:
				t.TrapOid = vb.Value
			default:
				t.VarBinds = append(t.VarBinds, vb)
			}
		}
	}
	if r.OnTrap != nil {
		r.OnTrap(t)
	}
}

func usmFor(a Agent) (*gosnmp.UsmSecurityParameters, gosnmp.SnmpV3MsgFlags, error) {
	usm := &gosnmp.UsmSecurityParameters{UserName: a.User}
	flags := gosnmp.NoAuthNoPriv
	switch a.SecLevel {
	case "authPriv":
		flags = gosnmp.AuthPriv
	case "authNoPriv":
		flags = gosnmp.AuthNoPriv
	}
	if flags&gosnmp.AuthNoPriv != 0 {
		p, ok := authProtos[strings.ToUpper(a.AuthProto)]
		if !ok {
			return nil, 0, fmt.Errorf("unknown auth protocol %q", a.AuthProto)
		}
		usm.AuthenticationProtocol, usm.AuthenticationPassphrase = p, a.AuthPass
	}
	if flags == gosnmp.AuthPriv {
		p, ok := privProtos[strings.ToUpper(a.PrivProto)]
		if !ok {
			return nil, 0, fmt.Errorf("unknown privacy protocol %q", a.PrivProto)
		}
		usm.PrivacyProtocol, usm.PrivacyPassphrase = p, a.PrivPass
	}
	return usm, flags, nil
}

func friendlyListenErr(addr string, err error) error {
	if err == nil {
		return fmt.Errorf("trap listener on %s stopped", addr)
	}
	if strings.Contains(err.Error(), "permission denied") {
		return fmt.Errorf("cannot bind %s: ports below 1024 need admin rights; try 1162 and forward 162 to it", addr)
	}
	if strings.Contains(err.Error(), "address already in use") {
		return fmt.Errorf("cannot bind %s: something else (snmptrapd?) is already listening there", addr)
	}
	return err
}

type nopWriter struct{}

func (nopWriter) Write(p []byte) (int, error) { return len(p), nil }
