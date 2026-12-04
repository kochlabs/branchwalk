module github.com/kochlabs/branchwalk

go 1.26.0

require (
	github.com/gosnmp/gosnmp v1.47.0
	github.com/sahilm/fuzzy v0.1.3
	github.com/sleepinggenius2/gosmi v0.4.4
	github.com/wailsapp/wails/v3 v3.1.0
	github.com/zalando/go-keyring v0.2.8
)

require (
	github.com/alecthomas/participle v0.4.1 // indirect
	github.com/coder/websocket v1.8.14 // indirect
	github.com/danieljoos/wincred v1.2.3 // indirect
	github.com/ebitengine/purego v0.11.1 // indirect
	github.com/go-ole/go-ole v1.3.0 // indirect
	github.com/godbus/dbus/v5 v5.2.2 // indirect
	golang.org/x/sys v0.48.0 // indirect
	golang.org/x/term v0.46.0 // indirect
)

// Patched copy: keeps vendor SMIv1 type assignments (see third_party/gosmi/PATCHES.md).
replace github.com/sleepinggenius2/gosmi => ./third_party/gosmi
