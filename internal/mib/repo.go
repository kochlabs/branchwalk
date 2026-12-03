// Package mib wraps gosmi (a pure-Go port of libsmi) and exposes a
// thread-safe, UI-friendly view of every loaded MIB module.
package mib

import (
	"bytes"
	"embed"
	"fmt"
	"io/fs"
	"os"
	"path/filepath"
	"regexp"
	"sort"
	"strings"
	"sync"
	"time"

	"github.com/sleepinggenius2/gosmi"
	"github.com/sleepinggenius2/gosmi/parser"
	"github.com/sleepinggenius2/gosmi/smi"
	"github.com/sleepinggenius2/gosmi/types"
)

//go:embed bundled/*.txt
var bundledFS embed.FS

const bundledPrefix = "bundled:"

// Max size of a file we'll consider a MIB. Keeps us from slurping archives.
const maxMIBSize = 8 << 20

var moduleHeader = regexp.MustCompile(`(?m)^[ \t]*([A-Za-z][A-Za-z0-9-]*)\s+(?:PIB-)?DEFINITIONS\s*(?:IMPLICIT\s+TAGS\s*)?::=\s*BEGIN`)

var skipExt = map[string]bool{
	".zip": true, ".gz": true, ".tgz": true, ".tar": true, ".7z": true, ".rar": true,
	".pdf": true, ".png": true, ".jpg": true, ".gif": true, ".exe": true, ".dll": true,
	".so": true, ".dylib": true, ".html": true, ".htm": true, ".xml": true, ".json": true,
	".md": true, ".doc": true, ".docx": true,
}

type moduleFile struct {
	Name    string
	Path    string
	Bundled bool
}

// ModuleInfo describes one MIB module known to the repository.
type ModuleInfo struct {
	Name         string `json:"name"`
	Path         string `json:"path"`
	Bundled      bool   `json:"bundled"`
	Loaded       bool   `json:"loaded"`
	Error        string `json:"error,omitempty"`
	Shadowed     string `json:"shadowed,omitempty"` // another file defining the same module, ignored
	Organization string `json:"organization,omitempty"`
	Description  string `json:"description,omitempty"`
	LastUpdated  string `json:"lastUpdated,omitempty"`
	NodeCount    int    `json:"nodeCount"`
}

// LoadStats summarises the last (re)load.
type LoadStats struct {
	Modules    int   `json:"modules"`
	Loaded     int   `json:"loaded"`
	Failed     int   `json:"failed"`
	Nodes      int   `json:"nodes"`
	DurationMs int64 `json:"durationMs"`
}

// Progress is reported while loading.
type Progress struct {
	Done   int    `json:"done"`
	Total  int    `json:"total"`
	Module string `json:"module"`
}

// Repo is the process-wide MIB repository. gosmi keeps global state, so
// every access goes through mu.
type Repo struct {
	mu         sync.RWMutex
	modules    map[string]*ModuleInfo
	files      map[string]moduleFile
	index      []searchEntry
	byName     map[string][]string // lower-case name -> oids
	stats      LoadStats
	OnProgress func(Progress)
}

func NewRepo() *Repo {
	return &Repo{modules: map[string]*ModuleInfo{}, files: map[string]moduleFile{}}
}

// Load (re)initialises gosmi and loads every module found in dirs (searched
// recursively, in priority order) plus the bundled standard MIBs.
func (r *Repo) Load(dirs []string) LoadStats {
	r.mu.Lock()
	defer r.mu.Unlock()
	start := time.Now()

	gosmi.Exit()
	gosmi.Init()

	r.modules = map[string]*ModuleInfo{}
	r.files = map[string]moduleFile{}
	for _, d := range dirs {
		r.scanDir(d)
	}
	r.scanBundled()

	gosmi.SetFS(gosmi.NamedFS("mib-index", newIndexFS(r.files, bundledFS)))

	names := make([]string, 0, len(r.files))
	for n := range r.files {
		names = append(names, n)
	}
	sort.Strings(names)

	for i, name := range names {
		if r.OnProgress != nil && (i%10 == 0 || i == len(names)-1) {
			r.OnProgress(Progress{Done: i + 1, Total: len(names), Module: name})
		}
		if !smi.IsLoaded(name) {
			smi.LoadModule(name)
		}
	}

	r.stats = LoadStats{Modules: len(names)}
	for _, name := range names {
		mi := r.modules[name]
		if m := smi.GetModule(name); m != nil {
			mi.Loaded = true
			mi.Organization = strings.TrimSpace(m.Organization)
			mi.Description = strings.TrimSpace(m.Description)
			if rev := smi.GetFirstRevision(m); rev != nil {
				mi.LastUpdated = rev.Date.Format("2006-01-02")
			}
			r.stats.Loaded++
		} else {
			mi.Error = r.diagnose(name)
			r.stats.Failed++
		}
	}

	r.buildIndex()
	r.stats.Nodes = len(r.index)
	r.stats.DurationMs = time.Since(start).Milliseconds()
	return r.stats
}

func (r *Repo) Stats() LoadStats {
	r.mu.RLock()
	defer r.mu.RUnlock()
	return r.stats
}

// Modules lists every known module, loaded or not.
func (r *Repo) Modules() []ModuleInfo {
	r.mu.RLock()
	defer r.mu.RUnlock()
	out := make([]ModuleInfo, 0, len(r.modules))
	for _, m := range r.modules {
		out = append(out, *m)
	}
	sort.Slice(out, func(i, j int) bool { return out[i].Name < out[j].Name })
	return out
}

func (r *Repo) addModule(name, path string, bundled bool) {
	if existing, ok := r.modules[name]; ok {
		if existing.Shadowed == "" {
			existing.Shadowed = path
		}
		return
	}
	r.files[name] = moduleFile{Name: name, Path: path, Bundled: bundled}
	r.modules[name] = &ModuleInfo{Name: name, Path: path, Bundled: bundled}
}

func (r *Repo) scanDir(root string) {
	_ = filepath.WalkDir(root, func(path string, d fs.DirEntry, err error) error {
		if err != nil {
			return nil
		}
		if d.IsDir() {
			if path != root && strings.HasPrefix(d.Name(), ".") {
				return filepath.SkipDir
			}
			return nil
		}
		if strings.HasPrefix(d.Name(), ".") || skipExt[strings.ToLower(filepath.Ext(path))] {
			return nil
		}
		if info, err := d.Info(); err != nil || info.Size() > maxMIBSize {
			return nil
		}
		data, err := os.ReadFile(path)
		if err != nil || bytes.IndexByte(data, 0) >= 0 { // binary
			return nil
		}
		for _, name := range moduleNames(data) {
			r.addModule(name, path, false)
		}
		return nil
	})
}

func (r *Repo) scanBundled() {
	entries, _ := bundledFS.ReadDir("bundled")
	for _, e := range entries {
		p := "bundled/" + e.Name()
		data, err := bundledFS.ReadFile(p)
		if err != nil {
			continue
		}
		for _, name := range moduleNames(data) {
			r.addModule(name, bundledPrefix+p, true)
		}
	}
}

func moduleNames(data []byte) []string {
	var out []string
	for _, m := range moduleHeader.FindAllSubmatch(data, -1) {
		out = append(out, string(m[1]))
	}
	return out
}

// diagnose explains why a module failed to load: either a syntax error
// (from gosmi's parser, with line numbers) or a missing/broken import.
func (r *Repo) diagnose(name string) string {
	mf, ok := r.files[name]
	if !ok {
		return "file not found"
	}
	var data []byte
	var err error
	if mf.Bundled {
		data, err = bundledFS.ReadFile(strings.TrimPrefix(mf.Path, bundledPrefix))
	} else {
		data, err = os.ReadFile(mf.Path)
	}
	if err != nil {
		return err.Error()
	}
	mod, err := parser.Parse(bytes.NewReader(data))
	if err != nil {
		return "syntax error: " + err.Error()
	}
	var missing, broken []string
	for _, imp := range mod.Body.Imports {
		dep := string(imp.Module)
		if smi.IsLoaded(dep) {
			continue
		}
		if _, known := r.files[dep]; known {
			broken = append(broken, dep)
		} else {
			missing = append(missing, dep)
		}
	}
	var parts []string
	if len(missing) > 0 {
		parts = append(parts, "missing imports: "+strings.Join(missing, ", "))
	}
	if len(broken) > 0 {
		parts = append(parts, "imports failed to load: "+strings.Join(broken, ", "))
	}
	if len(parts) == 0 {
		return "failed to build module (semantic error)"
	}
	return strings.Join(parts, "; ")
}

// AddFiles copies MIB files into dir (the user's MIB folder) and returns the
// module names found in them.
func AddFiles(dir string, paths []string) ([]string, error) {
	if err := os.MkdirAll(dir, 0o755); err != nil {
		return nil, err
	}
	var found []string
	for _, p := range paths {
		data, err := os.ReadFile(p)
		if err != nil {
			return found, err
		}
		names := moduleNames(data)
		if len(names) == 0 {
			return found, fmt.Errorf("%s: no MIB module definition found", filepath.Base(p))
		}
		dst := filepath.Join(dir, names[0]+".mib")
		if err := os.WriteFile(dst, data, 0o644); err != nil {
			return found, err
		}
		found = append(found, names...)
	}
	return found, nil
}

// helpers -------------------------------------------------------------------

func kebab(s string) string {
	var b strings.Builder
	for i, c := range s {
		if c >= 'A' && c <= 'Z' {
			if i > 0 {
				b.WriteByte('-')
			}
			b.WriteRune(c + ('a' - 'A'))
		} else {
			b.WriteRune(c)
		}
	}
	return b.String()
}

func kindString(k types.NodeKind) string {
	switch k {
	case types.NodeNode:
		return "node"
	case types.NodeScalar:
		return "scalar"
	case types.NodeTable:
		return "table"
	case types.NodeRow:
		return "row"
	case types.NodeColumn:
		return "column"
	case types.NodeNotification:
		return "notification"
	case types.NodeGroup:
		return "group"
	case types.NodeCompliance:
		return "compliance"
	case types.NodeCapabilities:
		return "capabilities"
	}
	return "node"
}

func accessString(a types.Access) string {
	if a == types.AccessUnknown {
		return ""
	}
	return kebab(strings.TrimPrefix(a.String(), "Access"))
}

func statusString(s types.Status) string {
	if s == types.StatusUnknown {
		return ""
	}
	return strings.ToLower(strings.TrimPrefix(s.String(), "Status"))
}
