package main

import (
	"context"
	"crypto/rand"
	"encoding/hex"
	"fmt"
	"os"
	"strings"
	"sync"
	"time"

	"github.com/wailsapp/wails/v3/pkg/application"

	"github.com/kochlabs/branchwalk/internal/mib"
	"github.com/kochlabs/branchwalk/internal/snmpc"
	"github.com/kochlabs/branchwalk/internal/store"
)

// App is bound to the frontend; every exported method is callable from JS.
type App struct {
	ctx   context.Context
	app   *application.App
	repo  *mib.Repo
	store *store.Store
	traps *snmpc.TrapReceiver

	mu       sync.Mutex
	settings store.Settings
	ops      map[string]context.CancelFunc
	loading  bool
}

func NewApp() *App {
	return &App{repo: mib.NewRepo(), traps: &snmpc.TrapReceiver{}, ops: map[string]context.CancelFunc{}}
}

// ServiceStartup runs once the Wails application is up.
func (a *App) ServiceStartup(ctx context.Context, _ application.ServiceOptions) error {
	a.ctx = ctx
	a.app = application.Get()
	st, err := store.New()
	if err != nil {
		a.app.Logger.Error("settings", "err", err)
	}
	a.store = st
	if st != nil {
		s, err := st.Load()
		if err != nil {
			a.app.Logger.Error("settings", "err", err)
		}
		a.settings = s
	} else {
		a.settings = store.Defaults()
	}

	a.repo.OnProgress = func(p mib.Progress) { a.emit("mibs:progress", p) }
	a.traps.OnTrap = func(t snmpc.Trap) { a.emit("trap", a.annotateTrap(t)) }
	a.traps.OnError = func(err error) { a.emit("trap:error", err.Error()) }

	go a.reload()
	return nil
}

// ServiceShutdown stops background work before the app exits.
func (a *App) ServiceShutdown() error { a.traps.Stop(); return nil }

// emit sends an event to every window.
func (a *App) emit(name string, data any) { a.app.Event.Emit(name, data) }

// filesDropped imports MIB files dropped onto the window.
func (a *App) filesDropped(paths []string) {
	mods, err := a.ImportMibPaths(paths)
	if err != nil {
		a.emit("mibs:import-error", err.Error())
		return
	}
	a.emit("mibs:imported", mods)
}

// ---------------------------------------------------------------- MIBs ----

// Status is what the UI needs at boot and after a reload.
type Status struct {
	Loading     bool          `json:"loading"`
	Stats       mib.LoadStats `json:"stats"`
	UserMibDir  string        `json:"userMibDir"`
	ConfigDir   string        `json:"configDir"`
	TrapRunning bool          `json:"trapRunning"`
	TrapAddress string        `json:"trapAddress"`
}

func (a *App) GetStatus() Status {
	a.mu.Lock()
	loading := a.loading
	a.mu.Unlock()
	running, addr := a.traps.Running()
	s := Status{Loading: loading, Stats: a.repo.Stats(), TrapRunning: running, TrapAddress: addr}
	if a.store != nil {
		s.UserMibDir, s.ConfigDir = a.store.UserMibDir(), a.store.Dir()
	}
	return s
}

func (a *App) mibDirs() []string {
	a.mu.Lock()
	defer a.mu.Unlock()
	var dirs []string
	if a.store != nil {
		dirs = append(dirs, a.store.UserMibDir())
	}
	return append(dirs, a.settings.MibDirs...)
}

func (a *App) reload() {
	a.mu.Lock()
	if a.loading {
		a.mu.Unlock()
		return
	}
	a.loading = true
	a.mu.Unlock()
	a.emit("mibs:loading", true)
	stats := a.repo.Load(a.mibDirs())
	a.mu.Lock()
	a.loading = false
	a.mu.Unlock()
	a.emit("mibs:loaded", stats)
}

// ReloadMibs rescans every MIB directory in the background.
func (a *App) ReloadMibs() { go a.reload() }

func (a *App) Children(oid string) []mib.NodeSummary      { return a.repo.Children(oid) }
func (a *App) Detail(oid string) (*mib.NodeDetail, error) { return a.repo.Detail(oid) }
func (a *App) Search(q string, limit int) []mib.SearchHit { return a.repo.Search(q, limit) }
func (a *App) Lookup(q string) string                     { return a.repo.Lookup(q) }
func (a *App) Modules() []mib.ModuleInfo                  { return a.repo.Modules() }

// AddMibDir asks for a folder and adds it to the MIB search path.
func (a *App) AddMibDir() (string, error) {
	dir, err := a.app.Dialog.OpenFile().SetTitle("Add MIB folder").
		CanChooseDirectories(true).CanChooseFiles(false).PromptForSingleSelection()
	if err != nil || dir == "" {
		return "", err
	}
	a.mu.Lock()
	for _, d := range a.settings.MibDirs {
		if d == dir {
			a.mu.Unlock()
			return dir, nil
		}
	}
	a.settings.MibDirs = append(a.settings.MibDirs, dir)
	a.mu.Unlock()
	if err := a.save(); err != nil {
		return "", err
	}
	go a.reload()
	return dir, nil
}

func (a *App) RemoveMibDir(dir string) error {
	a.mu.Lock()
	out := a.settings.MibDirs[:0]
	for _, d := range a.settings.MibDirs {
		if d != dir {
			out = append(out, d)
		}
	}
	a.settings.MibDirs = out
	a.mu.Unlock()
	if err := a.save(); err != nil {
		return err
	}
	go a.reload()
	return nil
}

// ImportMibFiles asks for MIB files, copies them into the user MIB folder
// and reloads.
func (a *App) ImportMibFiles() ([]string, error) {
	paths, err := a.app.Dialog.OpenFile().SetTitle("Import MIB files").CanChooseFiles(true).PromptForMultipleSelection()
	if err != nil || len(paths) == 0 {
		return nil, err
	}
	return a.ImportMibPaths(paths)
}

func (a *App) ImportMibPaths(paths []string) ([]string, error) {
	if a.store == nil {
		return nil, fmt.Errorf("no settings directory")
	}
	var files []string
	for _, p := range paths {
		if fi, err := os.Stat(p); err == nil && !fi.IsDir() {
			files = append(files, p)
		}
	}
	mods, err := mib.AddFiles(a.store.UserMibDir(), files)
	if len(mods) > 0 {
		go a.reload()
	}
	return mods, err
}

func (a *App) OpenUserMibDir() {
	if a.store != nil {
		_ = os.MkdirAll(a.store.UserMibDir(), 0o755)
		_ = a.app.Env.OpenFileManager(a.store.UserMibDir(), false)
	}
}

// ------------------------------------------------------------ settings ----

func (a *App) GetSettings() store.Settings {
	a.mu.Lock()
	defer a.mu.Unlock()
	return a.settings
}

func (a *App) save() error {
	if a.store == nil {
		return nil
	}
	a.mu.Lock()
	s := a.settings
	a.mu.Unlock()
	return a.store.Save(s)
}

func newID() string {
	b := make([]byte, 6)
	_, _ = rand.Read(b)
	return hex.EncodeToString(b)
}

// SaveAgent inserts or updates an agent profile and returns it.
func (a *App) SaveAgent(ag snmpc.Agent) (snmpc.Agent, error) {
	if strings.TrimSpace(ag.Host) == "" {
		return ag, fmt.Errorf("host is required")
	}
	if ag.Name == "" {
		ag.Name = ag.Host
	}
	if ag.ID == "" {
		ag.ID = newID()
	}
	a.mu.Lock()
	found := false
	for i := range a.settings.Agents {
		if a.settings.Agents[i].ID == ag.ID {
			a.settings.Agents[i] = ag
			found = true
		}
	}
	if !found {
		a.settings.Agents = append(a.settings.Agents, ag)
	}
	a.mu.Unlock()
	return ag, a.save()
}

func (a *App) DeleteAgent(id string) error {
	a.mu.Lock()
	out := a.settings.Agents[:0]
	for _, ag := range a.settings.Agents {
		if ag.ID != id {
			out = append(out, ag)
		}
	}
	a.settings.Agents = out
	if a.settings.ActiveAgentID == id {
		a.settings.ActiveAgentID = ""
		if len(out) > 0 {
			a.settings.ActiveAgentID = out[0].ID
		}
	}
	a.mu.Unlock()
	if a.store != nil {
		a.store.ForgetAgent(id)
	}
	return a.save()
}

func (a *App) SetActiveAgent(id string) error {
	a.mu.Lock()
	a.settings.ActiveAgentID = id
	a.mu.Unlock()
	return a.save()
}

func (a *App) SetTheme(theme string) error {
	a.mu.Lock()
	a.settings.Theme = theme
	a.mu.Unlock()
	return a.save()
}

func (a *App) SetBookmarks(b []store.Bookmark) error {
	a.mu.Lock()
	a.settings.Bookmarks = b
	a.mu.Unlock()
	return a.save()
}

func (a *App) agent(id string) (snmpc.Agent, error) {
	a.mu.Lock()
	defer a.mu.Unlock()
	for _, ag := range a.settings.Agents {
		if ag.ID == id {
			return ag, nil
		}
	}
	return snmpc.Agent{}, fmt.Errorf("no agent selected")
}

// ---------------------------------------------------------------- SNMP ----

// Row is a varbind plus everything the MIBs say about it.
type Row struct {
	Oid         string   `json:"oid"`
	Type        string   `json:"type"`
	Value       string   `json:"value"`
	Hex         string   `json:"hex,omitempty"`
	Name        string   `json:"name,omitempty"`
	Module      string   `json:"module,omitempty"`
	Kind        string   `json:"kind,omitempty"`
	NodeOid     string   `json:"nodeOid,omitempty"`
	Instance    string   `json:"instance,omitempty"`
	IndexValues []string `json:"indexValues,omitempty"`
	Syntax      string   `json:"syntax,omitempty"`
	Display     string   `json:"display,omitempty"`
	Units       string   `json:"units,omitempty"`
}

func (a *App) rows(vbs []snmpc.VarBind) []Row {
	out := make([]Row, len(vbs))
	a.repo.AnnotateMany(len(vbs),
		func(i int) (string, mib.ValueKind, any) {
			return vbs[i].Oid, mib.ValueKind(vbs[i].Kind), vbs[i].Native
		},
		func(i int, an mib.Annotation) {
			vb := vbs[i]
			out[i] = Row{
				Oid: vb.Oid, Type: vb.Type, Value: vb.Value, Hex: vb.Hex,
				Name: an.Name, Module: an.Module, Kind: an.Kind, NodeOid: an.NodeOid,
				Instance: an.Instance, IndexValues: an.IndexValues, Syntax: an.Syntax,
				Display: an.Display, Units: an.Units,
			}
		})
	return out
}

// OpResult is the outcome of a one-shot request.
type OpResult struct {
	Rows []Row `json:"rows"`
	Ms   int64 `json:"ms"`
}

func (a *App) oneShot(agentID string, fn func(context.Context, snmpc.Agent) ([]snmpc.VarBind, error)) (OpResult, error) {
	ag, err := a.agent(agentID)
	if err != nil {
		return OpResult{}, err
	}
	start := time.Now()
	vbs, err := fn(a.ctx, ag)
	res := OpResult{Rows: a.rows(vbs), Ms: time.Since(start).Milliseconds()}
	return res, err
}

func (a *App) resolveAll(oids []string) ([]string, error) {
	out := make([]string, 0, len(oids))
	for _, o := range oids {
		r := a.repo.Lookup(o)
		if r == "" {
			return nil, fmt.Errorf("unknown object %q", o)
		}
		out = append(out, r)
	}
	return out, nil
}

func (a *App) Get(agentID string, oids []string) (OpResult, error) {
	oids, err := a.resolveAll(oids)
	if err != nil {
		return OpResult{}, err
	}
	return a.oneShot(agentID, func(ctx context.Context, ag snmpc.Agent) ([]snmpc.VarBind, error) {
		return snmpc.Get(ctx, ag, oids)
	})
}

func (a *App) GetNext(agentID string, oids []string) (OpResult, error) {
	oids, err := a.resolveAll(oids)
	if err != nil {
		return OpResult{}, err
	}
	return a.oneShot(agentID, func(ctx context.Context, ag snmpc.Agent) ([]snmpc.VarBind, error) {
		return snmpc.GetNext(ctx, ag, oids)
	})
}

func (a *App) GetBulk(agentID string, oids []string, nonRepeaters int, maxRepetitions int) (OpResult, error) {
	oids, err := a.resolveAll(oids)
	if err != nil {
		return OpResult{}, err
	}
	return a.oneShot(agentID, func(ctx context.Context, ag snmpc.Agent) ([]snmpc.VarBind, error) {
		return snmpc.GetBulk(ctx, ag, oids, uint8(nonRepeaters), uint32(maxRepetitions))
	})
}

func (a *App) Set(agentID, oid, typ, value string) (OpResult, error) {
	r := a.repo.Lookup(oid)
	if r == "" {
		return OpResult{}, fmt.Errorf("unknown object %q", oid)
	}
	return a.oneShot(agentID, func(ctx context.Context, ag snmpc.Agent) ([]snmpc.VarBind, error) {
		return snmpc.Set(ctx, ag, r, typ, value)
	})
}

// --- long-running operations: walks and tables, cancellable by id ---------

type OpDone struct {
	ID    string `json:"id"`
	Count int    `json:"count"`
	Ms    int64  `json:"ms"`
	Error string `json:"error,omitempty"`
}

type WalkBatch struct {
	ID   string `json:"id"`
	Rows []Row  `json:"rows"`
}

func (a *App) startOp() (string, context.Context) {
	id := newID()
	ctx, cancel := context.WithCancel(a.ctx)
	a.mu.Lock()
	a.ops[id] = cancel
	a.mu.Unlock()
	return id, ctx
}

func (a *App) endOp(id string) {
	a.mu.Lock()
	if c, ok := a.ops[id]; ok {
		c()
		delete(a.ops, id)
	}
	a.mu.Unlock()
}

// CancelOp stops a running walk or table fetch.
func (a *App) CancelOp(id string) { a.endOp(id) }

// StartWalk walks the subtree at root, streaming "walk:rows" events and a
// final "walk:done". Returns the operation id.
func (a *App) StartWalk(agentID, root string) (string, error) {
	ag, err := a.agent(agentID)
	if err != nil {
		return "", err
	}
	oid := a.repo.Lookup(root)
	if oid == "" {
		return "", fmt.Errorf("unknown object %q", root)
	}
	id, ctx := a.startOp()
	go func() {
		defer a.endOp(id)
		start := time.Now()
		n, err := snmpc.Walk(ctx, ag, oid, func(b []snmpc.VarBind) {
			a.emit("walk:rows", WalkBatch{ID: id, Rows: a.rows(b)})
		})
		done := OpDone{ID: id, Count: n, Ms: time.Since(start).Milliseconds()}
		if err != nil {
			done.Error = err.Error()
		}
		a.emit("walk:done", done)
	}()
	return id, nil
}

// Table is a conceptual table, pivoted into rows by index.
type Table struct {
	Oid     string            `json:"oid"`
	Name    string            `json:"name"`
	Module  string            `json:"module"`
	Columns []mib.NodeSummary `json:"columns"`
	Index   []mib.NodeSummary `json:"index"`
	Rows    []TableRow        `json:"rows"`
}

type Cell struct {
	Value   string `json:"value"`
	Display string `json:"display,omitempty"`
	Type    string `json:"type"`
	Hex     string `json:"hex,omitempty"`
}

type TableRow struct {
	Instance    string          `json:"instance"`
	IndexValues []string        `json:"indexValues"`
	Cells       map[string]Cell `json:"cells"`
}

type TableDone struct {
	OpDone
	Table *Table `json:"table,omitempty"`
}

// StartTable fetches a whole table (or row/column's table), emitting
// "table:progress" and finally "table:done".
func (a *App) StartTable(agentID, oid string) (string, error) {
	ag, err := a.agent(agentID)
	if err != nil {
		return "", err
	}
	det, err := a.repo.Detail(a.repo.Lookup(oid))
	if err != nil {
		return "", err
	}
	if det.TableOid == "" {
		return "", fmt.Errorf("%s is not part of a table", det.Name)
	}
	if det.Kind != "table" {
		if det, err = a.repo.Detail(det.TableOid); err != nil {
			return "", err
		}
	}
	tbl := &Table{Oid: det.Oid, Name: det.Name, Module: det.Module, Columns: det.Columns, Index: det.Index}
	colByOid := map[string]string{}
	for _, c := range det.Columns {
		colByOid[c.Oid] = c.Name
	}
	entryOid := det.Oid + ".1"

	id, ctx := a.startOp()
	go func() {
		defer a.endOp(id)
		start := time.Now()
		byInst := map[string]*TableRow{}
		var order []string
		n, err := snmpc.Walk(ctx, ag, entryOid, func(b []snmpc.VarBind) {
			for _, r := range a.rows(b) {
				col, ok := colByOid[r.NodeOid]
				if !ok {
					continue
				}
				row := byInst[r.Instance]
				if row == nil {
					row = &TableRow{Instance: r.Instance, IndexValues: r.IndexValues, Cells: map[string]Cell{}}
					byInst[r.Instance] = row
					order = append(order, r.Instance)
				}
				row.Cells[col] = Cell{Value: r.Value, Display: r.Display, Type: r.Type, Hex: r.Hex}
			}
			a.emit("table:progress", map[string]any{"id": id, "count": len(order)})
		})
		for _, inst := range order {
			tbl.Rows = append(tbl.Rows, *byInst[inst])
		}
		done := TableDone{OpDone: OpDone{ID: id, Count: n, Ms: time.Since(start).Milliseconds()}, Table: tbl}
		if err != nil {
			done.Error = err.Error()
		}
		a.emit("table:done", done)
	}()
	return id, nil
}

// --------------------------------------------------------------- traps ----

type TrapEvent struct {
	snmpc.Trap
	Name        string `json:"name"`
	Module      string `json:"module"`
	Description string `json:"description,omitempty"`
	Rows        []Row  `json:"rows"`
}

func (a *App) annotateTrap(t snmpc.Trap) TrapEvent {
	ev := TrapEvent{Trap: t, Rows: a.rows(t.VarBinds)}
	an := a.repo.Annotate(t.TrapOid, mib.KindOther, nil)
	ev.Name, ev.Module = an.Name, an.Module
	if an.Instance != "" {
		ev.Name += an.Instance
	}
	if d, err := a.repo.Detail(t.TrapOid); err == nil {
		ev.Description = d.Description
	}
	ev.VarBinds = nil
	return ev
}

func (a *App) StartTraps(cfg snmpc.TrapConfig) error {
	if strings.TrimSpace(cfg.Address) == "" {
		cfg.Address = "0.0.0.0:1162"
	}
	if err := a.traps.Start(cfg); err != nil {
		return err
	}
	a.mu.Lock()
	a.settings.Trap = cfg
	a.mu.Unlock()
	return a.save()
}

func (a *App) StopTraps() { a.traps.Stop() }

// --------------------------------------------------------------- files ----

// SaveTextFile shows a save dialog and writes content (CSV/JSON exports).
func (a *App) SaveTextFile(defaultName, content string) (string, error) {
	path, err := a.app.Dialog.SaveFile().SetFilename(defaultName).SetMessage("Export").PromptForSingleSelection()
	if err != nil || path == "" {
		return "", err
	}
	return path, os.WriteFile(path, []byte(content), 0o644)
}
