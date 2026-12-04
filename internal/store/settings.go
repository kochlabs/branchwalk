// Package store persists settings as JSON in the user config dir, keeping
// agent secrets in the OS keychain (macOS Keychain, Windows Credential
// Manager, Secret Service on Linux) when one is available.
package store

import (
	"encoding/json"
	"errors"
	"os"
	"path/filepath"
	"sync"

	"github.com/zalando/go-keyring"

	"github.com/kochlabs/branchwalk/internal/snmpc"
)

const (
	appDir         = "branchwalk"
	keyringService = "branchwalk"

	// Names used before the app was called Branchwalk; read once and migrated.
	legacyAppDir         = "mib-browser"
	legacyKeyringService = "mib-browser"
)

type Bookmark struct {
	Oid   string `json:"oid"`
	Label string `json:"label"`
}

type Settings struct {
	Agents        []snmpc.Agent    `json:"agents"`
	ActiveAgentID string           `json:"activeAgentId"`
	MibDirs       []string         `json:"mibDirs"`
	Trap          snmpc.TrapConfig `json:"trap"`
	Bookmarks     []Bookmark       `json:"bookmarks"`
	Theme         string           `json:"theme"` // "auto" | "light" | "dark"
	// SecretsInFile is set when no OS keychain was available, so secrets
	// had to be written to the settings file (with 0600 permissions).
	SecretsInFile bool `json:"secretsInFile"`
}

type secrets struct {
	Community      string `json:"c,omitempty"`
	WriteCommunity string `json:"w,omitempty"`
	AuthPass       string `json:"a,omitempty"`
	PrivPass       string `json:"p,omitempty"`
}

type Store struct {
	mu   sync.Mutex
	dir  string
	path string
}

func New() (*Store, error) {
	base, err := os.UserConfigDir()
	if err != nil {
		return nil, err
	}
	dir := filepath.Join(base, appDir)
	migrateDir(filepath.Join(base, legacyAppDir), dir)
	if err := os.MkdirAll(dir, 0o755); err != nil {
		return nil, err
	}
	return &Store{dir: dir, path: filepath.Join(dir, "settings.json")}, nil
}

// Dir is the app's config directory.
func (s *Store) Dir() string { return s.dir }

// UserMibDir is where imported MIB files are copied.
func (s *Store) UserMibDir() string { return filepath.Join(s.dir, "mibs") }

func Defaults() Settings {
	return Settings{
		Agents: []snmpc.Agent{{
			ID: "local", Name: "localhost", Host: "127.0.0.1", Port: 161, Version: "2c",
			Community: "public", TimeoutMs: 3000, Retries: 1, MaxRepetitions: 25,
		}},
		ActiveAgentID: "local",
		Trap:          snmpc.TrapConfig{Address: "0.0.0.0:1162"},
		Theme:         "auto",
	}
}

func (s *Store) Load() (Settings, error) {
	s.mu.Lock()
	defer s.mu.Unlock()
	data, err := os.ReadFile(s.path)
	if errors.Is(err, os.ErrNotExist) {
		return Defaults(), nil
	}
	if err != nil {
		return Defaults(), err
	}
	st := Defaults()
	st.Agents = nil
	if err := json.Unmarshal(data, &st); err != nil {
		return Defaults(), err
	}
	if !st.SecretsInFile {
		for i := range st.Agents {
			if raw, err := getSecret("agent:" + st.Agents[i].ID); err == nil {
				var sec secrets
				if json.Unmarshal([]byte(raw), &sec) == nil {
					applySecrets(&st.Agents[i], sec)
				}
			}
		}
		if raw, err := getSecret("trap"); err == nil {
			var sec secrets
			if json.Unmarshal([]byte(raw), &sec) == nil {
				st.Trap.AuthPass, st.Trap.PrivPass = sec.AuthPass, sec.PrivPass
			}
		}
	}
	return st, nil
}

func (s *Store) Save(st Settings) error {
	s.mu.Lock()
	defer s.mu.Unlock()
	out := st
	out.Agents = make([]snmpc.Agent, len(st.Agents))
	copy(out.Agents, st.Agents)
	out.SecretsInFile = false

	keychainOK := true
	for i := range out.Agents {
		sec := extractSecrets(&out.Agents[i])
		b, _ := json.Marshal(sec)
		if err := keyring.Set(keyringService, "agent:"+out.Agents[i].ID, string(b)); err != nil {
			keychainOK = false
			break
		}
	}
	trapSec := secrets{AuthPass: st.Trap.AuthPass, PrivPass: st.Trap.PrivPass}
	if keychainOK {
		b, _ := json.Marshal(trapSec)
		if keyring.Set(keyringService, "trap", string(b)) != nil {
			keychainOK = false
		}
	}
	if keychainOK {
		out.Trap.AuthPass, out.Trap.PrivPass = "", ""
	} else {
		// No keychain: keep secrets in the file, restricted to the user.
		copy(out.Agents, st.Agents)
		out.Trap = st.Trap
		out.SecretsInFile = true
	}

	data, err := json.MarshalIndent(out, "", "  ")
	if err != nil {
		return err
	}
	tmp := s.path + ".tmp"
	if err := os.WriteFile(tmp, data, 0o600); err != nil {
		return err
	}
	return os.Rename(tmp, s.path)
}

// ForgetAgent removes an agent's secrets from the keychain.
func (s *Store) ForgetAgent(id string) {
	_ = keyring.Delete(keyringService, "agent:"+id)
}

func extractSecrets(a *snmpc.Agent) secrets {
	sec := secrets{Community: a.Community, WriteCommunity: a.WriteCommunity, AuthPass: a.AuthPass, PrivPass: a.PrivPass}
	a.Community, a.WriteCommunity, a.AuthPass, a.PrivPass = "", "", "", ""
	return sec
}

func applySecrets(a *snmpc.Agent, sec secrets) {
	a.Community, a.WriteCommunity, a.AuthPass, a.PrivPass = sec.Community, sec.WriteCommunity, sec.AuthPass, sec.PrivPass
}

// migrateDir moves the settings folder from its pre-Branchwalk name, so
// saved agents, bookmarks and imported MIBs carry over. It does nothing
// once the new folder exists.
func migrateDir(legacy, dir string) {
	if _, err := os.Stat(dir); err == nil {
		return
	}
	if fi, err := os.Stat(legacy); err == nil && fi.IsDir() {
		_ = os.Rename(legacy, dir)
	}
}

// getSecret reads a keychain entry, moving it over from the
// pre-Branchwalk keychain service the first time it is needed.
func getSecret(key string) (string, error) {
	raw, err := keyring.Get(keyringService, key)
	if err == nil {
		return raw, nil
	}
	old, lerr := keyring.Get(legacyKeyringService, key)
	if lerr != nil {
		return "", err
	}
	if keyring.Set(keyringService, key, old) == nil {
		_ = keyring.Delete(legacyKeyringService, key)
	}
	return old, nil
}
