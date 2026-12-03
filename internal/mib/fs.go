package mib

import (
	"io/fs"
	"os"
	"sort"
	"strings"
	"time"
)

// indexFS is a virtual, flat filesystem handed to gosmi. It exposes every
// known MIB module as "<ModuleName>.mib", regardless of the real file name
// or directory. That way gosmi resolves IMPORTS by module name, which is the
// thing most MIB tools get wrong ("IF-MIB" living in "rfc2863.txt", etc).
type indexFS struct {
	files   map[string]moduleFile // virtual file name -> source
	bundled fs.FS
}

func newIndexFS(modules map[string]moduleFile, bundled fs.FS) *indexFS {
	files := make(map[string]moduleFile, len(modules))
	for name, mf := range modules {
		files[name+".mib"] = mf
	}
	return &indexFS{files: files, bundled: bundled}
}

func (x *indexFS) Open(name string) (fs.File, error) {
	mf, ok := x.files[name]
	if !ok {
		return nil, &fs.PathError{Op: "open", Path: name, Err: fs.ErrNotExist}
	}
	if mf.Bundled {
		return x.bundled.Open(strings.TrimPrefix(mf.Path, bundledPrefix))
	}
	return os.Open(mf.Path)
}

func (x *indexFS) ReadDir(name string) ([]fs.DirEntry, error) {
	if name != "." {
		return nil, &fs.PathError{Op: "readdir", Path: name, Err: fs.ErrNotExist}
	}
	entries := make([]fs.DirEntry, 0, len(x.files))
	for n := range x.files {
		entries = append(entries, virtEntry(n))
	}
	sort.Slice(entries, func(i, j int) bool { return entries[i].Name() < entries[j].Name() })
	return entries, nil
}

type virtEntry string

func (e virtEntry) Name() string               { return string(e) }
func (e virtEntry) IsDir() bool                { return false }
func (e virtEntry) Type() fs.FileMode          { return 0 }
func (e virtEntry) Info() (fs.FileInfo, error) { return virtInfo(e), nil }

type virtInfo string

func (i virtInfo) Name() string       { return string(i) }
func (i virtInfo) Size() int64        { return 0 }
func (i virtInfo) Mode() fs.FileMode  { return 0o444 }
func (i virtInfo) ModTime() time.Time { return time.Time{} }
func (i virtInfo) IsDir() bool        { return false }
func (i virtInfo) Sys() any           { return nil }
