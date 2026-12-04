package store

import (
	"os"
	"path/filepath"
	"testing"
)

func TestMigrateDir(t *testing.T) {
	base := t.TempDir()
	legacy, dir := filepath.Join(base, legacyAppDir), filepath.Join(base, appDir)
	if err := os.MkdirAll(filepath.Join(legacy, "mibs"), 0o755); err != nil {
		t.Fatal(err)
	}
	if err := os.WriteFile(filepath.Join(legacy, "settings.json"), []byte(`{"theme":"dark"}`), 0o600); err != nil {
		t.Fatal(err)
	}

	migrateDir(legacy, dir)

	if b, err := os.ReadFile(filepath.Join(dir, "settings.json")); err != nil || string(b) != `{"theme":"dark"}` {
		t.Fatalf("settings not moved: %q %v", b, err)
	}
	if _, err := os.Stat(filepath.Join(dir, "mibs")); err != nil {
		t.Fatalf("mibs folder not moved: %v", err)
	}
	if _, err := os.Stat(legacy); !os.IsNotExist(err) {
		t.Fatalf("legacy folder still there: %v", err)
	}
}

func TestMigrateDirKeepsExisting(t *testing.T) {
	base := t.TempDir()
	legacy, dir := filepath.Join(base, legacyAppDir), filepath.Join(base, appDir)
	for _, d := range []string{legacy, dir} {
		if err := os.MkdirAll(d, 0o755); err != nil {
			t.Fatal(err)
		}
	}
	if err := os.WriteFile(filepath.Join(dir, "settings.json"), []byte("new"), 0o600); err != nil {
		t.Fatal(err)
	}

	migrateDir(legacy, dir)

	if b, _ := os.ReadFile(filepath.Join(dir, "settings.json")); string(b) != "new" {
		t.Fatalf("existing settings overwritten: %q", b)
	}
	if _, err := os.Stat(legacy); err != nil {
		t.Fatalf("legacy folder should be left alone: %v", err)
	}
}
