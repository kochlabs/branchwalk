package snmpc

import (
	"context"
	"net"
	"os"
	"strconv"
	"testing"
	"time"

	"github.com/gosnmp/gosnmp"
)

// Integration tests against a real agent; set SNMP_TEST_AGENT=host:port.
func testAgent(t *testing.T) Agent {
	addr := os.Getenv("SNMP_TEST_AGENT")
	if addr == "" {
		t.Skip("SNMP_TEST_AGENT not set")
	}
	host, port, err := net.SplitHostPort(addr)
	if err != nil {
		t.Fatal(err)
	}
	p, _ := strconv.Atoi(port)
	return Agent{Host: host, Port: uint16(p), Version: "2c", Community: "public", TimeoutMs: 2000, Retries: 1}
}

func TestGetWalkV2(t *testing.T) {
	a := testAgent(t)
	vbs, err := Get(context.Background(), a, []string{"1.3.6.1.2.1.1.5.0", "1.3.6.1.2.1.1.3.0"})
	if err != nil {
		t.Fatal(err)
	}
	t.Logf("%+v", vbs)
	n := 0
	cnt, err := Walk(context.Background(), a, "1.3.6.1.2.1.2.2", func(b []VarBind) { n += len(b) })
	if err != nil || cnt == 0 || n != cnt {
		t.Fatalf("walk: cnt=%d n=%d err=%v", cnt, n, err)
	}
	t.Logf("walked %d", cnt)

	ctx, cancel := context.WithCancel(context.Background())
	cnt, err = Walk(ctx, a, "1.3.6.1", func(b []VarBind) { cancel() })
	if err != context.Canceled {
		t.Fatalf("expected cancel, got %v after %d", err, cnt)
	}
}

func TestV3AndSet(t *testing.T) {
	a := testAgent(t)
	a.Version, a.User, a.SecLevel = "3", "tester", "authPriv"
	a.AuthProto, a.AuthPass, a.PrivProto, a.PrivPass = "SHA", "authpass123", "AES", "privpass123"
	vbs, err := Get(context.Background(), a, []string{"1.3.6.1.2.1.1.6.0"})
	if err != nil {
		t.Fatal(err)
	}
	t.Logf("v3: %+v", vbs)
	if vbs[0].Value != "Test lab" {
		t.Fatalf("unexpected %q", vbs[0].Value)
	}
	vbs, err = Set(context.Background(), a, "1.3.6.1.2.1.1.5.0", "s", "renamed-by-test")
	t.Logf("set: %+v err=%v", vbs, err)
}

func TestTrapReceiver(t *testing.T) {
	testAgent(t)
	got := make(chan Trap, 1)
	r := &TrapReceiver{OnTrap: func(tr Trap) { got <- tr }}
	if err := r.Start(TrapConfig{Address: "127.0.0.1:11162"}); err != nil {
		t.Fatal(err)
	}
	defer r.Stop()
	g := &gosnmp.GoSNMP{Target: "127.0.0.1", Port: 11162, Version: gosnmp.Version2c, Community: "public", Timeout: time.Second}
	if err := g.Connect(); err != nil {
		t.Fatal(err)
	}
	_, err := g.SendTrap(gosnmp.SnmpTrap{Variables: []gosnmp.SnmpPDU{
		{Name: ".1.3.6.1.2.1.1.3.0", Type: gosnmp.TimeTicks, Value: uint32(1234)},
		{Name: ".1.3.6.1.6.3.1.1.4.1.0", Type: gosnmp.ObjectIdentifier, Value: ".1.3.6.1.6.3.1.1.5.3"},
		{Name: ".1.3.6.1.2.1.2.2.1.1.2", Type: gosnmp.Integer, Value: 2},
	}})
	if err != nil {
		t.Fatal(err)
	}
	select {
	case tr := <-got:
		t.Logf("trap: %+v", tr)
		if tr.TrapOid != "1.3.6.1.6.3.1.1.5.3" || len(tr.VarBinds) != 1 {
			t.Fatal("bad trap decode")
		}
	case <-time.After(3 * time.Second):
		t.Fatal("no trap received")
	}
}
