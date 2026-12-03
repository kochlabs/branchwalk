# MIB Browser

A cross-platform SNMP MIB browser: Go backend, React UI, shipped as one native binary per OS via [Wails](https://wails.io).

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

Requires Go 1.23+, Node 20+, and the Wails CLI (`go install github.com/wailsapp/wails/v2/cmd/wails@latest`).

```bash
wails dev      # hot-reload; also serves the UI at http://localhost:34115 with live Go bindings
wails build    # build/bin/
go test ./internal/...
```

SNMP integration tests run against a real agent when `SNMP_TEST_AGENT=host:port` is set (expects community `public` and a v3 user `tester` / SHA `authpass123` / AES `privpass123`).

## Layout

- `internal/mib` – gosmi wrapper: indexing, loading, diagnostics, tree, search, value formatting, INDEX decoding
- `internal/snmpc` – gosnmp wrapper: sessions, ops, walks, sets, trap receiver
- `internal/store` – settings JSON + keychain secrets
- `app.go` – Wails bindings and events
- `frontend/` – React + Mantine + AG Grid UI
