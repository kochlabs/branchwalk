// Package snmpc is a thin layer over gosnmp: agent profiles, value
// normalisation, streaming walks, typed sets and a trap receiver.
package snmpc

import (
	"context"
	"encoding/hex"
	"fmt"
	"math/big"
	"net"
	"strconv"
	"strings"
	"time"
	"unicode/utf8"

	"github.com/gosnmp/gosnmp"
)

// Agent is a saved target. Secrets (Community, AuthPass, PrivPass) are kept
// out of the settings file by the store package.
type Agent struct {
	ID             string `json:"id"`
	Name           string `json:"name"`
	Host           string `json:"host"`
	Port           uint16 `json:"port"`
	Version        string `json:"version"` // "1", "2c", "3"
	Community      string `json:"community,omitempty"`
	WriteCommunity string `json:"writeCommunity,omitempty"`
	TimeoutMs      int    `json:"timeoutMs"`
	Retries        int    `json:"retries"`
	MaxRepetitions uint32 `json:"maxRepetitions"`

	// SNMPv3
	User            string `json:"user,omitempty"`
	SecLevel        string `json:"secLevel,omitempty"` // noAuthNoPriv | authNoPriv | authPriv
	AuthProto       string `json:"authProto,omitempty"`
	AuthPass        string `json:"authPass,omitempty"`
	PrivProto       string `json:"privProto,omitempty"`
	PrivPass        string `json:"privPass,omitempty"`
	ContextName     string `json:"contextName,omitempty"`
	ContextEngineID string `json:"contextEngineId,omitempty"`
}

// VarBind is a normalised SNMP variable binding.
type VarBind struct {
	Oid   string `json:"oid"`
	Type  string `json:"type"`
	Value string `json:"value"`         // best-effort textual value
	Hex   string `json:"hex,omitempty"` // for octet strings
	// Native value for MIB-aware formatting (not sent to the UI).
	Native any    `json:"-"`
	Kind   string `json:"-"`
}

var authProtos = map[string]gosnmp.SnmpV3AuthProtocol{
	"MD5": gosnmp.MD5, "SHA": gosnmp.SHA, "SHA224": gosnmp.SHA224,
	"SHA256": gosnmp.SHA256, "SHA384": gosnmp.SHA384, "SHA512": gosnmp.SHA512,
}

var privProtos = map[string]gosnmp.SnmpV3PrivProtocol{
	"DES": gosnmp.DES, "AES": gosnmp.AES, "AES192": gosnmp.AES192, "AES256": gosnmp.AES256,
	"AES192C": gosnmp.AES192C, "AES256C": gosnmp.AES256C,
}

// Session opens a connected gosnmp client for a.
func Session(ctx context.Context, a Agent, write bool) (*gosnmp.GoSNMP, error) {
	if a.Host == "" {
		return nil, fmt.Errorf("agent has no host")
	}
	g := &gosnmp.GoSNMP{
		Context:            ctx,
		Target:             a.Host,
		Port:               a.Port,
		Transport:          "udp",
		Timeout:            time.Duration(a.TimeoutMs) * time.Millisecond,
		Retries:            a.Retries,
		MaxOids:            gosnmp.MaxOids,
		MaxRepetitions:     a.MaxRepetitions,
		ExponentialTimeout: false,
	}
	if g.Port == 0 {
		g.Port = 161
	}
	if g.Timeout <= 0 {
		g.Timeout = 3 * time.Second
	}
	if g.MaxRepetitions == 0 {
		g.MaxRepetitions = 25
	}
	switch a.Version {
	case "1":
		g.Version = gosnmp.Version1
	case "3":
		g.Version = gosnmp.Version3
	default:
		g.Version = gosnmp.Version2c
	}
	if g.Version == gosnmp.Version3 {
		usm, flags, err := usmFor(a)
		if err != nil {
			return nil, err
		}
		g.SecurityModel = gosnmp.UserSecurityModel
		g.MsgFlags = flags
		g.ContextName = a.ContextName
		g.ContextEngineID = a.ContextEngineID
		g.SecurityParameters = usm
	} else {
		g.Community = a.Community
		if write && a.WriteCommunity != "" {
			g.Community = a.WriteCommunity
		}
		if g.Community == "" {
			g.Community = "public"
		}
	}
	if err := g.Connect(); err != nil {
		return nil, err
	}
	return g, nil
}

func normOids(oids []string) []string {
	out := make([]string, len(oids))
	for i, o := range oids {
		o = strings.TrimSpace(o)
		if !strings.HasPrefix(o, ".") {
			o = "." + o
		}
		out[i] = o
	}
	return out
}

func packetErr(p *gosnmp.SnmpPacket) error {
	if p.Error != gosnmp.NoError {
		return fmt.Errorf("agent returned %s (index %d)", p.Error, p.ErrorIndex)
	}
	return nil
}

func Get(ctx context.Context, a Agent, oids []string) ([]VarBind, error) {
	g, err := Session(ctx, a, false)
	if err != nil {
		return nil, err
	}
	defer g.Conn.Close()
	p, err := g.Get(normOids(oids))
	if err != nil {
		return nil, err
	}
	return Convert(p.Variables), packetErr(p)
}

func GetNext(ctx context.Context, a Agent, oids []string) ([]VarBind, error) {
	g, err := Session(ctx, a, false)
	if err != nil {
		return nil, err
	}
	defer g.Conn.Close()
	p, err := g.GetNext(normOids(oids))
	if err != nil {
		return nil, err
	}
	return Convert(p.Variables), packetErr(p)
}

func GetBulk(ctx context.Context, a Agent, oids []string, nonRepeaters uint8, maxReps uint32) ([]VarBind, error) {
	g, err := Session(ctx, a, false)
	if err != nil {
		return nil, err
	}
	defer g.Conn.Close()
	if g.Version == gosnmp.Version1 {
		return nil, fmt.Errorf("GETBULK is not available in SNMPv1")
	}
	p, err := g.GetBulk(normOids(oids), nonRepeaters, maxReps)
	if err != nil {
		return nil, err
	}
	return Convert(p.Variables), packetErr(p)
}

// Walk streams the subtree under root to emit in batches. It uses GETBULK
// where the protocol allows. Cancel ctx to stop early.
func Walk(ctx context.Context, a Agent, root string, emit func([]VarBind)) (int, error) {
	g, err := Session(ctx, a, false)
	if err != nil {
		return 0, err
	}
	defer g.Conn.Close()
	var (
		batch []VarBind
		count int
		last  = time.Now()
	)
	flush := func() {
		if len(batch) > 0 {
			emit(batch)
			batch = nil
			last = time.Now()
		}
	}
	fn := func(pdu gosnmp.SnmpPDU) error {
		if err := ctx.Err(); err != nil {
			return err
		}
		batch = append(batch, convert(pdu))
		count++
		if len(batch) >= 200 || time.Since(last) > 150*time.Millisecond {
			flush()
		}
		return nil
	}
	oid := normOids([]string{root})[0]
	if g.Version == gosnmp.Version1 {
		err = g.Walk(oid, fn)
	} else {
		err = g.BulkWalk(oid, fn)
	}
	flush()
	if ctx.Err() != nil {
		return count, context.Canceled
	}
	return count, err
}

// SetTypes are the value types a user can SET, net-snmp style letters.
var SetTypes = []string{"i", "u", "c", "t", "a", "o", "s", "x", "C"}

// Set writes one value. typ is a net-snmp style type letter:
// i INTEGER, u Gauge32/Unsigned32, c Counter32, t TimeTicks, a IpAddress,
// o OBJECT IDENTIFIER, s OCTET STRING (text), x OCTET STRING (hex), C Counter64.
func Set(ctx context.Context, a Agent, oid, typ, value string) ([]VarBind, error) {
	pdu := gosnmp.SnmpPDU{Name: normOids([]string{oid})[0]}
	var err error
	switch typ {
	case "i":
		var v int64
		v, err = strconv.ParseInt(strings.TrimSpace(value), 10, 32)
		pdu.Type, pdu.Value = gosnmp.Integer, int(v)
	case "u":
		var v uint64
		v, err = strconv.ParseUint(strings.TrimSpace(value), 10, 32)
		pdu.Type, pdu.Value = gosnmp.Gauge32, uint(v)
	case "c":
		var v uint64
		v, err = strconv.ParseUint(strings.TrimSpace(value), 10, 32)
		pdu.Type, pdu.Value = gosnmp.Counter32, uint(v)
	case "t":
		var v uint64
		v, err = strconv.ParseUint(strings.TrimSpace(value), 10, 32)
		pdu.Type, pdu.Value = gosnmp.TimeTicks, uint32(v)
	case "C":
		var v uint64
		v, err = strconv.ParseUint(strings.TrimSpace(value), 10, 64)
		pdu.Type, pdu.Value = gosnmp.Counter64, v
	case "a":
		ip := net.ParseIP(strings.TrimSpace(value)).To4()
		if ip == nil {
			err = fmt.Errorf("%q is not an IPv4 address", value)
		}
		pdu.Type, pdu.Value = gosnmp.IPAddress, ip.String()
	case "o":
		pdu.Type, pdu.Value = gosnmp.ObjectIdentifier, normOids([]string{value})[0]
	case "s":
		pdu.Type, pdu.Value = gosnmp.OctetString, []byte(value)
	case "x":
		var b []byte
		b, err = hex.DecodeString(strings.NewReplacer(" ", "", ":", "", "-", "").Replace(value))
		pdu.Type, pdu.Value = gosnmp.OctetString, b
	default:
		err = fmt.Errorf("unknown SET type %q", typ)
	}
	if err != nil {
		return nil, err
	}
	g, err := Session(ctx, a, true)
	if err != nil {
		return nil, err
	}
	defer g.Conn.Close()
	p, err := g.Set([]gosnmp.SnmpPDU{pdu})
	if err != nil {
		return nil, err
	}
	return Convert(p.Variables), packetErr(p)
}

// Convert normalises gosnmp PDUs.
func Convert(pdus []gosnmp.SnmpPDU) []VarBind {
	out := make([]VarBind, len(pdus))
	for i, p := range pdus {
		out[i] = convert(p)
	}
	return out
}

func convert(p gosnmp.SnmpPDU) VarBind {
	v := VarBind{Oid: strings.TrimPrefix(p.Name, "."), Type: p.Type.String(), Native: p.Value, Kind: "other"}
	switch p.Type {
	case gosnmp.OctetString, gosnmp.Opaque, gosnmp.BitString:
		b, _ := p.Value.([]byte)
		v.Native = b
		v.Hex = hexString(b)
		v.Value = printable(b)
		v.Kind = "bytes"
	case gosnmp.Integer:
		v.Value = fmt.Sprint(p.Value)
		v.Kind = "int"
	case gosnmp.Counter32, gosnmp.Gauge32, gosnmp.Uinteger32, gosnmp.Counter64:
		v.Value = gosnmp.ToBigInt(p.Value).String()
		v.Kind = "uint"
		if p.Type == gosnmp.Counter64 {
			v.Native = gosnmp.ToBigInt(p.Value).Uint64()
		}
	case gosnmp.TimeTicks:
		t := gosnmp.ToBigInt(p.Value)
		v.Value = t.String() + " (" + ticks(t) + ")"
		v.Native = uint32(t.Uint64())
		v.Kind = "timeticks"
	case gosnmp.IPAddress:
		v.Value = fmt.Sprint(p.Value)
		v.Kind = "ip"
	case gosnmp.ObjectIdentifier:
		s, _ := p.Value.(string)
		v.Value = strings.TrimPrefix(s, ".")
		v.Kind = "oid"
	case gosnmp.Null, gosnmp.NoSuchObject, gosnmp.NoSuchInstance, gosnmp.EndOfMibView:
		v.Value = ""
	default:
		v.Value = fmt.Sprint(p.Value)
	}
	return v
}

func ticks(t *big.Int) string {
	cs := t.Uint64()
	d := cs / 8640000
	cs %= 8640000
	h := cs / 360000
	cs %= 360000
	m := cs / 6000
	cs %= 6000
	return fmt.Sprintf("%dd %02d:%02d:%02d.%02d", d, h, m, cs/100, cs%100)
}

func hexString(b []byte) string {
	if len(b) == 0 {
		return ""
	}
	s := strings.ToUpper(hex.EncodeToString(b))
	var sb strings.Builder
	for i := 0; i < len(s); i += 2 {
		if i > 0 {
			sb.WriteByte(' ')
		}
		sb.WriteString(s[i : i+2])
	}
	return sb.String()
}

func printable(b []byte) string {
	t := b
	for len(t) > 0 && t[len(t)-1] == 0 {
		t = t[:len(t)-1]
	}
	if len(t) > 0 && utf8.Valid(t) {
		ok := true
		for _, r := range string(t) {
			if r < 0x20 && r != '\n' && r != '\r' && r != '\t' {
				ok = false
				break
			}
		}
		if ok {
			return string(t)
		}
	}
	return hexString(b)
}
