# Branchwalk

**SNMP MIB Explorer**

Browse MIBs, walk agents, read tables and catch traps. Cross-platform: Go backend, React UI, shipped as one native binary per OS via [Wails](https://wails.io).

## What it does

- **MIB tree** loaded with [gosmi](https://github.com/sleepinggenius2/gosmi), a pure-Go port of libsmi. Standard IETF/net-snmp MIBs are bundled, so it works out of the box.
- **Module resolution by name, not file name.** Every file in your MIB folders is indexed by the `FOO-MIB DEFINITIONS ::= BEGIN` it contains, so `IMPORTS` resolve even when vendors ship `rfc2863.txt` or `cisco_v2/whatever.my`.
- **Load diagnostics**: per-module syntax errors (with line numbers), missing imports, or imports that failed to load; shadowed duplicates are flagged.
- **Fuzzy search** across names, numeric OID prefixes and descriptions (filter box or ⌘K).
- **SNMP v1/v2c/v3** via [gosnmp](https://github.com/gosnmp/gosnmp): Get, GetNext, GetBulk, streaming Walk (cancellable), typed Set, and Table view that pivots rows by decoded INDEX values.
- **MIB-aware values**: enums as `up(1)`, DISPLAY-HINTs (MAC addresses, etc.), TimeTicks, units, OID values resolved to `MODULE::name.instance`.
- **Trap/inform receiver** (v1/v2c, optional v3 user), with traps named from the MIBs.
- Agent secrets live in the OS keychain (macOS Keychain / Windows Credential Manager / Secret Service) via go-keyring.
- Import MIBs by dropping files on the window.
- Native right-click menus everywhere: tree, search hits, details, result rows, table cells and headers, result tabs and traps. Each menu only lists what applies to what you clicked.

## Keyboard

| Key | Action |
| --- | --- |
| ⌘K / ⌘P | Jump to object, OID or command (⇧↵ also runs the default action) |
| ⌘F | Focus tree filter |
| ↑ ↓ ← → | Navigate / expand / collapse tree |
| ↵ / double-click | Default action: Get scalar, Table view for tables, Walk otherwise |
| ⌘G / ⌘⇧G | Get / GetNext target |
| ⌘⇧W | Walk subtree |
| ⌘T | Table view |
| ⌘E | Set (writable objects) |
| ⌘D | Bookmark |

## Develop

Requires Go 1.26+, Node 20+, and the Wails v3 CLI (`go install github.com/wailsapp/wails/v3/cmd/wails3@v3.1.0`; `wails3 doctor` checks the rest).

```bash
wails3 dev                      # hot reload (frontend via Vite on :9245, Go rebuilds on save)
wails3 build                    # bin/branchwalk
wails3 package                  # bin/branchwalk.app (macOS), installers elsewhere
wails3 generate bindings -ts -i # regenerate frontend/bindings after changing App's methods
go test ./internal/...
```

App name, version and bundle id live in `build/config.yml`; after editing it run `wails3 task common:update:build-assets`. The app icon is `build/appicon.png` (`wails3 task common:generate:icons`).

Releases are built, signed and published by CI when a `v*` tag is pushed.

SNMP integration tests run against a real agent when `SNMP_TEST_AGENT=host:port` is set (expects community `public` and a v3 user `tester` / SHA `authpass123` / AES `privpass123`).

## Layout

- `internal/mib` – gosmi wrapper: indexing, loading, diagnostics, tree, search, value formatting, INDEX decoding
- `internal/snmpc` – gosnmp wrapper: sessions, ops, walks, sets, trap receiver
- `internal/store` – settings JSON + keychain secrets
- `app.go` – the Wails service: methods callable from the UI, and events
- `main.go` – application and window setup
- `frontend/` – React + Mantine + AG Grid UI
- `third_party/gosmi` – a patched copy of gosmi v0.4.4 that keeps vendor SMIv1 MIBs' enums and types; see its [PATCHES.md](third_party/gosmi/PATCHES.md) for what was fixed and how to update or drop it
