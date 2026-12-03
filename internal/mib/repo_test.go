package mib

import "testing"

func TestLoadBundled(t *testing.T) {
	r := NewRepo()
	st := r.Load(nil)
	t.Logf("stats: %+v", st)
	if st.Loaded < 50 {
		for _, m := range r.Modules() {
			if m.Error != "" {
				t.Logf("%s: %s", m.Name, m.Error)
			}
		}
		t.Fatalf("expected most bundled modules to load")
	}
	roots := r.Children("")
	t.Logf("roots: %+v", roots)
	if len(roots) == 0 {
		t.Fatal("no roots")
	}
	if oid := r.Lookup("ifDescr"); oid != "1.3.6.1.2.1.2.2.1.2" {
		t.Fatalf("lookup ifDescr = %q", oid)
	}
	if oid := r.Lookup("IF-MIB::ifDescr.3"); oid != "1.3.6.1.2.1.2.2.1.2.3" {
		t.Fatalf("lookup qualified = %q", oid)
	}
	d, err := r.Detail("1.3.6.1.2.1.2.2.1.8")
	if err != nil {
		t.Fatal(err)
	}
	t.Logf("ifOperStatus: kind=%s type=%+v index=%v table=%s path=%d", d.Kind, d.Type, d.Index, d.TableOid, len(d.Path))
	if d.Type == nil || len(d.Type.Enums) == 0 {
		t.Fatal("expected enums for ifOperStatus")
	}
	hits := r.Search("ifoper", 5)
	t.Logf("search: %+v", hits)
	if len(hits) == 0 || hits[0].Name != "ifOperStatus" {
		t.Fatal("bad search")
	}
	a := r.Annotate("1.3.6.1.2.1.2.2.1.8.3", KindInt, 1)
	t.Logf("annotate: %+v", a)
	if a.Display != "up(1)" || a.Instance != ".3" {
		t.Fatal("bad annotation")
	}
	a = r.Annotate("1.3.6.1.2.1.4.20.1.1.10.0.0.1", KindIP, "10.0.0.1")
	t.Logf("annotate ip index: %+v", a)
	a = r.Annotate("1.3.6.1.2.1.1.3.0", KindTimeTicks, uint32(123456))
	t.Logf("annotate ticks: %+v", a)
	a = r.Annotate("1.3.6.1.2.1.2.2.1.6.2", KindBytes, []byte{0, 0x1a, 0x2b, 0x3c, 0x4d, 0x5e})
	t.Logf("annotate mac: %+v", a)
	a = r.Annotate("1.3.6.1.2.1.1.1.0", KindBytes, []byte("Darwin box"))
	t.Logf("annotate descr: %+v", a)
	a = r.Annotate("1.3.6.1.2.1.1.2.0", KindOid, ".1.3.6.1.4.1.8072.3.2.16")
	t.Logf("annotate objectid: %+v", a)
}

// SMIv1 tables (common in vendor MIBs) must still expose columns and INDEX.
func TestSMIv1Table(t *testing.T) {
	r := NewRepo()
	r.Load([]string{"testdata"})
	tbl := r.Lookup("TEST-V1-MIB::testTable")
	if tbl == "" {
		for _, m := range r.Modules() {
			if m.Name == "TEST-V1-MIB" {
				t.Fatalf("module: %+v", m)
			}
		}
		t.Fatal("test MIB not loaded")
	}
	d, err := r.Detail(tbl)
	if err != nil {
		t.Fatal(err)
	}
	t.Logf("columns=%v index=%v", d.Columns, d.Index)
	if len(d.Columns) != 3 || d.Columns[0].Kind != "column" {
		t.Fatalf("expected 3 columns, got %+v", d.Columns)
	}
	if len(d.Index) != 1 || d.Index[0].Name != "testIndex" {
		t.Fatalf("expected INDEX testIndex, got %+v", d.Index)
	}
	a := r.Annotate(tbl+".1.2.7", KindBytes, []byte("eth7"))
	if a.Kind != "column" || a.Display != "eth7" || a.Syntax != "TestString" || len(a.IndexValues) != 1 || a.IndexValues[0] != "7" {
		t.Fatalf("bad annotation %+v", a)
	}
}

// Enumerated SMIv1 type assignments must resolve, even when they follow a
// type derived from a TEXTUAL-CONVENTION (gosmi used to drop them all).
func TestSMIv1Enum(t *testing.T) {
	r := NewRepo()
	r.Load([]string{"testdata"})
	oid := r.Lookup("TEST-V1-MIB::testState")
	if oid == "" {
		t.Fatal("testState not found")
	}
	a := r.Annotate(oid+".3", KindInt, 2)
	if a.Display != "down(2)" || a.Syntax != "TestState" {
		t.Fatalf("bad enum annotation %+v", a)
	}
}
