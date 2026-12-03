package mib

import (
	"fmt"
	"net"
	"sort"
	"strconv"
	"strings"
	"unicode/utf8"

	"github.com/sahilm/fuzzy"
	"github.com/sleepinggenius2/gosmi"
	"github.com/sleepinggenius2/gosmi/models"
	"github.com/sleepinggenius2/gosmi/smi"
	"github.com/sleepinggenius2/gosmi/types"
)

// NodeSummary is what the tree and search results need.
type NodeSummary struct {
	Oid         string `json:"oid"`
	Name        string `json:"name"`
	Module      string `json:"module"`
	Kind        string `json:"kind"`
	Access      string `json:"access,omitempty"`
	Status      string `json:"status,omitempty"`
	Syntax      string `json:"syntax,omitempty"`
	HasChildren bool   `json:"hasChildren"`
}

type NamedNumber struct {
	Name  string `json:"name"`
	Value int64  `json:"value"`
}

type Range struct {
	Min int64 `json:"min"`
	Max int64 `json:"max"`
}

// TypeInfo describes a node's SYNTAX, following the textual-convention chain.
type TypeInfo struct {
	Name        string        `json:"name"`
	Module      string        `json:"module,omitempty"`
	BaseType    string        `json:"baseType"`
	DisplayHint string        `json:"displayHint,omitempty"`
	Description string        `json:"description,omitempty"`
	Enums       []NamedNumber `json:"enums,omitempty"`
	Ranges      []Range       `json:"ranges,omitempty"`
	Chain       []string      `json:"chain,omitempty"` // e.g. [InterfaceIndex, Integer32]
}

// NodeDetail is the full description of a node, for the detail pane.
type NodeDetail struct {
	NodeSummary
	Description string        `json:"description,omitempty"`
	Reference   string        `json:"reference,omitempty"`
	Units       string        `json:"units,omitempty"`
	Type        *TypeInfo     `json:"type,omitempty"`
	Index       []NodeSummary `json:"index,omitempty"`
	Augments    *NodeSummary  `json:"augments,omitempty"`
	Implied     bool          `json:"implied,omitempty"`
	Columns     []NodeSummary `json:"columns,omitempty"`
	Objects     []NodeSummary `json:"objects,omitempty"` // notification OBJECTS / group members
	Path        []NodeSummary `json:"path"`
	ModulePath  string        `json:"modulePath,omitempty"`
	TableOid    string        `json:"tableOid,omitempty"` // for rows & columns: the enclosing table
}

type SearchHit struct {
	NodeSummary
	Matched []int  `json:"matched,omitempty"` // indexes into Name that matched
	Snippet string `json:"snippet,omitempty"` // description excerpt when matched there
}

type searchEntry struct {
	sum   NodeSummary
	lname string
	ldesc string
	desc  string
}

// --- lookups (callers hold r.mu) -------------------------------------------

func parseOid(s string) (types.Oid, error) {
	s = strings.TrimPrefix(strings.TrimSpace(s), ".")
	if s == "" {
		return nil, fmt.Errorf("empty OID")
	}
	return types.OidFromString(s)
}

func oidString(o types.Oid) string {
	parts := make([]string, len(o))
	for i, v := range o {
		parts[i] = strconv.FormatUint(uint64(v), 10)
	}
	return strings.Join(parts, ".")
}

// exactNode returns the node registered at exactly oid, or nil.
func exactNode(o types.Oid) *types.SmiNode {
	n := smi.GetNodeByOID(o)
	if n == nil || n.OidLen != len(o) {
		return nil
	}
	return n
}

// prefixNode returns the deepest registered node that is a prefix of o.
func prefixNode(o types.Oid) *types.SmiNode {
	for l := len(o); l > 0; l-- {
		if n := smi.GetNodeByOID(o[:l]); n != nil && n.OidLen <= l {
			return n
		}
	}
	return nil
}

func typeName(t *types.SmiType) string {
	for t != nil && t.Name == "" {
		t = smi.GetParentType(t)
	}
	if t == nil {
		return ""
	}
	return string(t.Name)
}

func summarize(n *types.SmiNode) NodeSummary {
	s := NodeSummary{
		Oid:         oidString(n.Oid),
		Name:        string(n.Name),
		Kind:        kindString(nodeKind(n)),
		Access:      accessString(n.Access),
		Status:      statusString(n.Status),
		HasChildren: smi.GetFirstChildNode(n) != nil,
	}
	if m := smi.GetNodeModule(n); m != nil {
		s.Module = string(m.Name)
	}
	if k := nodeKind(n); k == types.NodeScalar || k == types.NodeColumn {
		s.Syntax = typeName(smi.GetNodeType(n))
		if s.Syntax == "Enumeration" {
			s.Syntax = "INTEGER"
		}
	}
	return s
}

func (r *Repo) buildIndex() {
	r.index = r.index[:0]
	r.byName = map[string][]string{}
	seen := map[string]bool{}
	for m := smi.GetFirstModule(); m != nil; m = smi.GetNextModule(m) {
		count := 0
		for n := smi.GetFirstNode(m, types.NodeAny); n != nil; n = smi.GetNextNode(n, types.NodeAny) {
			count++
			s := summarize(n)
			key := s.Oid + "|" + s.Name
			if seen[key] {
				continue
			}
			seen[key] = true
			r.index = append(r.index, searchEntry{
				sum:   s,
				lname: strings.ToLower(s.Name),
				ldesc: strings.ToLower(n.Description),
				desc:  n.Description,
			})
			ln := strings.ToLower(s.Name)
			r.byName[ln] = append(r.byName[ln], s.Oid)
		}
		if mi, ok := r.modules[string(m.Name)]; ok {
			mi.NodeCount = count
		}
	}
}

// --- public queries ---------------------------------------------------------

// Children returns the children of oid; "" returns the top-level roots.
func (r *Repo) Children(oid string) []NodeSummary {
	r.mu.RLock()
	defer r.mu.RUnlock()
	var out []NodeSummary
	if oid == "" {
		for _, top := range []types.Oid{{0}, {1}, {2}} {
			if n := exactNode(top); n != nil {
				out = append(out, summarize(n))
			}
		}
		return out
	}
	o, err := parseOid(oid)
	if err != nil {
		return nil
	}
	n := exactNode(o)
	if n == nil {
		return nil
	}
	for c := smi.GetFirstChildNode(n); c != nil; c = smi.GetNextChildNode(c) {
		out = append(out, summarize(c))
	}
	sort.SliceStable(out, func(i, j int) bool {
		a, _ := parseOid(out[i].Oid)
		b, _ := parseOid(out[j].Oid)
		return a[len(a)-1] < b[len(b)-1]
	})
	return out
}

// Lookup resolves a name ("ifDescr", "IF-MIB::ifDescr") or numeric OID to
// the OID of a node, or "" if unknown.
func (r *Repo) Lookup(q string) string {
	r.mu.RLock()
	defer r.mu.RUnlock()
	return r.lookup(q)
}

func (r *Repo) lookup(q string) string {
	q = strings.TrimSpace(q)
	if q == "" {
		return ""
	}
	if o, err := parseOid(q); err == nil {
		return oidString(o)
	}
	// name[.instance] with optional MODULE:: prefix
	var mod string
	if i := strings.Index(q, "::"); i >= 0 {
		mod, q = q[:i], q[i+2:]
	}
	name, inst := q, ""
	if i := strings.IndexByte(q, '.'); i >= 0 {
		name, inst = q[:i], q[i:]
	}
	var n *types.SmiNode
	if mod != "" {
		if m := smi.GetModule(mod); m != nil {
			n = smi.GetNode(m, name)
		}
	}
	if n == nil {
		if oids := r.byName[strings.ToLower(name)]; len(oids) > 0 {
			return oids[0] + inst
		}
		return ""
	}
	return oidString(n.Oid) + inst
}

// Detail returns everything known about the node at exactly oid.
func (r *Repo) Detail(oid string) (*NodeDetail, error) {
	r.mu.RLock()
	defer r.mu.RUnlock()
	o, err := parseOid(oid)
	if err != nil {
		return nil, err
	}
	n := exactNode(o)
	if n == nil {
		return nil, fmt.Errorf("no MIB object at %s", oid)
	}
	d := &NodeDetail{
		NodeSummary: summarize(n),
		Description: strings.TrimSpace(n.Description),
		Reference:   strings.TrimSpace(n.Reference),
		Units:       n.Units,
		Implied:     n.Implied,
	}
	if m := smi.GetNodeModule(n); m != nil {
		d.ModulePath = m.Path
		if mi, ok := r.modules[string(m.Name)]; ok {
			d.ModulePath = mi.Path
		}
	}
	for l := 1; l <= len(o); l++ {
		if p := exactNode(o[:l]); p != nil {
			d.Path = append(d.Path, summarize(p))
		}
	}
	if t := smi.GetNodeType(n); t != nil {
		d.Type = describeType(n, t)
		if d.Units == "" {
			d.Units = t.Units
		}
	}

	switch nodeKind(n) {
	case types.NodeTable, types.NodeRow:
		row := rowOf(n)
		for _, c := range rowColumns(row) {
			d.Columns = append(d.Columns, summarize(c))
		}
		idx, aug, implied := rowIndex(row)
		for _, i := range idx {
			d.Index = append(d.Index, summarize(i))
		}
		if aug != nil {
			s := summarize(aug)
			d.Augments = &s
		}
		d.Implied = implied
		if n.NodeKind == types.NodeTable {
			d.TableOid = d.Oid
		} else if p := smi.GetParentNode(n); p != nil {
			d.TableOid = oidString(p.Oid)
		}
	case types.NodeColumn:
		if row := smi.GetParentNode(n); row != nil {
			if tbl := smi.GetParentNode(row); tbl != nil {
				d.TableOid = oidString(tbl.Oid)
			}
			idx, _, _ := rowIndex(row)
			for _, i := range idx {
				d.Index = append(d.Index, summarize(i))
			}
		}
	case types.NodeNotification, types.NodeGroup, types.NodeCompliance:
		for e := smi.GetFirstElement(n); e != nil; e = smi.GetNextElement(e) {
			if en := smi.GetElementNode(e); en != nil {
				d.Objects = append(d.Objects, summarize(en))
			}
		}
	}
	return d, nil
}

// nodeKind is n's kind, correcting gosmi's handling of SMIv1 MIBs (common
// in vendor MIBs, e.g. Dell's), where table columns come back as scalars.
func nodeKind(n *types.SmiNode) types.NodeKind {
	if n.NodeKind == types.NodeScalar {
		if p := smi.GetParentNode(n); p != nil && p.NodeKind == types.NodeRow {
			return types.NodeColumn
		}
	}
	return n.NodeKind
}

// rowOf returns the conceptual row of a table or row node.
func rowOf(n *types.SmiNode) *types.SmiNode {
	if n.NodeKind == types.NodeRow {
		return n
	}
	if c := smi.GetFirstChildNode(n); c != nil && c.NodeKind == types.NodeRow {
		return c
	}
	return nil
}

// rowColumns lists a row's columns by walking its children, rather than
// gosmi's GetColumns, which gives up on SMIv1 rows.
func rowColumns(row *types.SmiNode) []*types.SmiNode {
	if row == nil {
		return nil
	}
	var out []*types.SmiNode
	for c := smi.GetFirstChildNode(row); c != nil; c = smi.GetNextChildNode(c) {
		out = append(out, c)
	}
	return out
}

// rowIndex returns the INDEX objects of a row (following AUGMENTS), whether
// gosmi recorded the row as SMIv2 or SMIv1.
func rowIndex(row *types.SmiNode) (idx []*types.SmiNode, augments *types.SmiNode, implied bool) {
	if row == nil {
		return nil, nil, false
	}
	if row.IndexKind == types.IndexAugment {
		if rel := smi.GetRelatedNode(row); rel != nil && rel.NodeKind == types.NodeRow {
			augments, row = rel, rel
		}
	}
	for e := smi.GetFirstElement(row); e != nil; e = smi.GetNextElement(e) {
		if en := smi.GetElementNode(e); en != nil {
			idx = append(idx, en)
		}
	}
	return idx, augments, row.Implied
}

func describeType(n *types.SmiNode, t *types.SmiType) *TypeInfo {
	ti := &TypeInfo{
		Name:     typeName(t),
		BaseType: strings.TrimPrefix(t.BaseType.String(), "BaseType"),
	}
	if m := smi.GetTypeModule(t); m != nil {
		ti.Module = string(m.Name)
	}
	if st := gosmi.CreateTypeFromNode(n); st != nil {
		if st.Enum != nil {
			for _, v := range st.Enum.Values {
				ti.Enums = append(ti.Enums, NamedNumber{Name: v.Name, Value: v.Value})
			}
		}
		for _, rg := range st.Ranges {
			ti.Ranges = append(ti.Ranges, Range{Min: rg.MinValue, Max: rg.MaxValue})
		}
	}
	for cur := t; cur != nil; cur = smi.GetParentType(cur) {
		if ti.DisplayHint == "" && cur.Format != "" {
			ti.DisplayHint = cur.Format
		}
		if ti.Description == "" && cur.Description != "" && cur.Name != "" {
			ti.Description = strings.TrimSpace(cur.Description)
		}
		if cur.Name != "" && (len(ti.Chain) == 0 || ti.Chain[len(ti.Chain)-1] != string(cur.Name)) {
			ti.Chain = append(ti.Chain, string(cur.Name))
		}
	}
	return ti
}

// Search finds nodes by name (fuzzy), numeric OID prefix, or description.
func (r *Repo) Search(q string, limit int) []SearchHit {
	r.mu.RLock()
	defer r.mu.RUnlock()
	q = strings.TrimSpace(q)
	if q == "" || limit <= 0 {
		return nil
	}
	var hits []SearchHit

	// Numeric OID: prefix match.
	if o, err := parseOid(q); err == nil {
		qs := oidString(o)
		for _, e := range r.index {
			if e.sum.Oid == qs || strings.HasPrefix(e.sum.Oid, qs+".") {
				hits = append(hits, SearchHit{NodeSummary: e.sum})
			}
		}
		sort.Slice(hits, func(i, j int) bool {
			return len(hits[i].Oid) < len(hits[j].Oid) || (len(hits[i].Oid) == len(hits[j].Oid) && hits[i].Oid < hits[j].Oid)
		})
		if len(hits) > limit {
			hits = hits[:limit]
		}
		return hits
	}

	if i := strings.Index(q, "::"); i >= 0 {
		q = q[i+2:]
	}
	lq := strings.ToLower(q)

	// Fuzzy name matching, boosted for exact / prefix hits.
	matches := fuzzy.FindFrom(q, nameSource(r.index))
	type scored struct {
		hit   SearchHit
		score int
	}
	ranked := make([]scored, 0, len(matches))
	seen := map[int]bool{}
	for _, m := range matches {
		e := r.index[m.Index]
		s := m.Score
		switch {
		case e.lname == lq:
			s += 10000
		case strings.HasPrefix(e.lname, lq):
			s += 5000
		case strings.Contains(e.lname, lq):
			s += 2500
		}
		seen[m.Index] = true
		ranked = append(ranked, scored{SearchHit{NodeSummary: e.sum, Matched: m.MatchedIndexes}, s})
	}
	sort.SliceStable(ranked, func(i, j int) bool { return ranked[i].score > ranked[j].score })
	for _, s := range ranked {
		hits = append(hits, s.hit)
		if len(hits) >= limit {
			return hits
		}
	}

	// Then description matches.
	if len(lq) >= 3 {
		for i, e := range r.index {
			if seen[i] {
				continue
			}
			if p := strings.Index(e.ldesc, lq); p >= 0 {
				hits = append(hits, SearchHit{NodeSummary: e.sum, Snippet: snippet(e.desc, p, len(lq))})
				if len(hits) >= limit {
					break
				}
			}
		}
	}
	return hits
}

type nameSource []searchEntry

func (s nameSource) String(i int) string { return s[i].sum.Name }
func (s nameSource) Len() int            { return len(s) }

func snippet(desc string, pos, n int) string {
	start := pos - 40
	if start < 0 {
		start = 0
	}
	end := pos + n + 60
	if end > len(desc) {
		end = len(desc)
	}
	for start > 0 && !utf8.RuneStart(desc[start]) {
		start--
	}
	for end < len(desc) && !utf8.RuneStart(desc[end]) {
		end++
	}
	s := strings.Join(strings.Fields(desc[start:end]), " ")
	if start > 0 {
		s = "…" + s
	}
	if end < len(desc) {
		s += "…"
	}
	return s
}

// --- value annotation -------------------------------------------------------

// Annotation is MIB knowledge applied to one varbind.
type Annotation struct {
	Name        string   `json:"name,omitempty"`
	Module      string   `json:"module,omitempty"`
	Kind        string   `json:"kind,omitempty"`
	NodeOid     string   `json:"nodeOid,omitempty"`
	Instance    string   `json:"instance,omitempty"` // ".0", ".3", ".1.4.10.0.0.1"
	IndexValues []string `json:"indexValues,omitempty"`
	Syntax      string   `json:"syntax,omitempty"`
	Display     string   `json:"display,omitempty"` // formatted per MIB (enums, hints, units)
	Units       string   `json:"units,omitempty"`
}

// ValueKind is the coarse type of an SNMP value, independent of gosnmp.
type ValueKind string

const (
	KindInt       ValueKind = "int"
	KindUint      ValueKind = "uint"
	KindBytes     ValueKind = "bytes"
	KindOid       ValueKind = "oid"
	KindIP        ValueKind = "ip"
	KindTimeTicks ValueKind = "timeticks"
	KindOther     ValueKind = "other"
)

// Annotate resolves oid to a MIB node and formats value using its SYNTAX.
func (r *Repo) Annotate(oid string, kind ValueKind, value any) Annotation {
	r.mu.RLock()
	defer r.mu.RUnlock()
	return r.annotate(oid, kind, value)
}

// AnnotateMany is Annotate for a batch, taking the lock once.
func (r *Repo) AnnotateMany(n int, get func(i int) (string, ValueKind, any), set func(i int, a Annotation)) {
	r.mu.RLock()
	defer r.mu.RUnlock()
	for i := 0; i < n; i++ {
		oid, k, v := get(i)
		set(i, r.annotate(oid, k, v))
	}
}

func (r *Repo) annotate(oid string, kind ValueKind, value any) Annotation {
	var a Annotation
	o, err := parseOid(oid)
	if err != nil {
		return a
	}
	n := prefixNode(o)
	if n == nil {
		return a
	}
	// Prefer an enclosing object type over a plain OBJECT IDENTIFIER that
	// happens to sit on an instance (e.g. sysUpTimeInstance = sysUpTime.0).
	if k := nodeKind(n); k != types.NodeScalar && k != types.NodeColumn && n.OidLen > 1 {
		if p := prefixNode(o[:n.OidLen-1]); p != nil && (nodeKind(p) == types.NodeScalar || nodeKind(p) == types.NodeColumn) {
			n = p
		}
	}
	a.Name = string(n.Name)
	a.Kind = kindString(nodeKind(n))
	a.NodeOid = oidString(n.Oid)
	if m := smi.GetNodeModule(n); m != nil {
		a.Module = string(m.Name)
	}
	inst := o[n.OidLen:]
	if len(inst) > 0 {
		a.Instance = "." + oidString(inst)
	}
	if nodeKind(n) == types.NodeColumn {
		if row := smi.GetParentNode(n); row != nil {
			a.IndexValues = decodeIndex(row, inst)
		}
	}

	t := smi.GetNodeType(n)
	if t == nil {
		if kind == KindOid {
			a.Display = r.oidLabel(value)
		}
		return a
	}
	a.Syntax = typeName(t)
	a.Units = n.Units
	if a.Units == "" {
		a.Units = t.Units
	}
	node := gosmi.CreateNode(n)
	if node.Type == nil {
		return a
	}
	base := node.Type.BaseType
	switch kind {
	case KindBytes:
		if base == types.BaseTypeOctetString || base == types.BaseTypeBits {
			if b, ok := value.([]byte); ok && base == types.BaseTypeOctetString && node.Type.Format == "" && !isTextual(node.Type) {
				a.Display = defaultBytes(b)
			} else {
				a.Display = node.Type.FormatValue(value, models.FormatAll).String()
			}
		}
	case KindInt, KindUint, KindTimeTicks:
		if base != types.BaseTypeOctetString && base != types.BaseTypeBits && base != types.BaseTypeObjectIdentifier {
			v := node.Type.FormatValue(value, models.FormatAll)
			a.Display = v.String()
			if base == types.BaseTypeEnum {
				a.Display = enumLabel(node.Type.Enum, value)
			}
		}
	case KindOid:
		a.Display = r.oidLabel(value)
	}
	if a.Syntax == "Enumeration" {
		a.Syntax = "INTEGER"
	}
	if a.Display != "" && a.Units != "" && kind != KindTimeTicks && base != types.BaseTypeEnum {
		a.Display += " " + a.Units
	}
	return a
}

func enumLabel(e *models.Enum, value any) string {
	iv, err := models.ToInt64(value)
	if err != nil || e == nil {
		return ""
	}
	return fmt.Sprintf("%s(%d)", e.Name(iv), iv)
}

func isTextual(t *models.Type) bool {
	switch t.Name {
	case "DisplayString", "SnmpAdminString", "OwnerString", "DateAndTime":
		return true
	}
	return false
}

func (r *Repo) oidLabel(value any) string {
	s, ok := value.(string)
	if !ok {
		return ""
	}
	o, err := parseOid(s)
	if err != nil {
		return ""
	}
	n := prefixNode(o)
	if n == nil {
		return ""
	}
	label := string(n.Name)
	if m := smi.GetNodeModule(n); m != nil {
		label = string(m.Name) + "::" + label
	}
	if rest := o[n.OidLen:]; len(rest) > 0 {
		label += "." + oidString(rest)
	}
	return label
}

// defaultBytes renders an octet string with no display hint: as text if it
// is printable UTF-8, otherwise as hex.
func defaultBytes(b []byte) string {
	if len(b) == 0 {
		return ""
	}
	trim := b
	for len(trim) > 0 && trim[len(trim)-1] == 0 {
		trim = trim[:len(trim)-1]
	}
	if utf8.Valid(trim) {
		printable := true
		for _, c := range string(trim) {
			if c < 0x20 && c != '\n' && c != '\r' && c != '\t' {
				printable = false
				break
			}
		}
		if printable && len(trim) > 0 {
			return string(trim)
		}
	}
	return hexBytes(b)
}

func hexBytes(b []byte) string {
	parts := make([]string, len(b))
	for i, c := range b {
		parts[i] = fmt.Sprintf("%02X", c)
	}
	return strings.Join(parts, " ")
}

// decodeIndex splits a row instance into human-readable index values, per
// RFC 2578 section 7.7.
func decodeIndex(row *types.SmiNode, inst types.Oid) []string {
	idxNodes, _, implied := rowIndex(row)
	if len(idxNodes) == 0 || len(inst) == 0 {
		return nil
	}
	idx := make([]gosmi.SmiNode, len(idxNodes))
	for i, n := range idxNodes {
		idx[i] = gosmi.CreateNode(n)
	}
	var out []string
	rest := inst
	for i, col := range idx {
		if len(rest) == 0 {
			return out
		}
		last := i == len(idx)-1
		var t *models.Type
		if col.Type != nil {
			t = col.Type
		}
		base := types.BaseTypeInteger32
		name := ""
		var fixed int64 = -1
		if t != nil {
			base = t.BaseType
			name = t.Name
			if len(t.Ranges) == 1 && t.Ranges[0].MinValue == t.Ranges[0].MaxValue {
				fixed = t.Ranges[0].MinValue
			}
		}
		switch {
		case name == "IpAddress":
			if len(rest) < 4 {
				return append(out, "."+oidString(rest))
			}
			out = append(out, net.IPv4(byte(rest[0]), byte(rest[1]), byte(rest[2]), byte(rest[3])).String())
			rest = rest[4:]
		case base == types.BaseTypeOctetString || base == types.BaseTypeObjectIdentifier:
			var n int
			switch {
			case last && implied:
				n = len(rest)
			case fixed >= 0:
				n = int(fixed)
			default:
				n = int(rest[0])
				rest = rest[1:]
			}
			if n > len(rest) {
				return append(out, "."+oidString(rest))
			}
			part := rest[:n]
			rest = rest[n:]
			if base == types.BaseTypeObjectIdentifier {
				out = append(out, oidString(part))
				continue
			}
			b := make([]byte, len(part))
			for j, v := range part {
				b[j] = byte(v)
			}
			if t != nil && t.Format != "" {
				out = append(out, t.FormatValue(b, models.FormatAll).String())
			} else {
				out = append(out, defaultBytes(b))
			}
		default:
			v := int64(rest[0])
			rest = rest[1:]
			if base == types.BaseTypeEnum && t != nil && t.Enum != nil {
				out = append(out, enumLabel(t.Enum, v))
			} else {
				out = append(out, strconv.FormatInt(v, 10))
			}
		}
	}
	if len(rest) > 0 {
		out = append(out, "."+oidString(rest))
	}
	return out
}
