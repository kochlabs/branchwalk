package main

import (
	"context"

	"github.com/wailsapp/wails/v3/pkg/application"
)

// MenuItem is one entry of a context menu the UI asks us to show.
// The UI decides what is in a menu at the moment of the right-click; Go
// only turns it into a native menu and reports which item was picked.
type MenuItem struct {
	ID        string     `json:"id,omitempty"`
	Label     string     `json:"label,omitempty"`
	Accel     string     `json:"accel,omitempty"` // e.g. "CmdOrCtrl+Shift+G", shown as a hint
	Disabled  bool       `json:"disabled,omitempty"`
	Checked   bool       `json:"checked,omitempty"`
	Separator bool       `json:"separator,omitempty"`
	Items     []MenuItem `json:"items,omitempty"` // submenu
}

// MenuPick is emitted as "contextmenu:pick" when the user chooses an item.
type MenuPick struct {
	Menu string `json:"menu"`
	ID   string `json:"id"`
}

const dynamicMenu = "dynamic"

// ShowContextMenu shows a native context menu at (x, y) in the calling
// window. menuID ties the pick back to the request that opened it.
func (a *App) ShowContextMenu(ctx context.Context, menuID string, x, y int, items []MenuItem) {
	win, _ := ctx.Value(application.WindowKey).(application.Window)
	if win == nil {
		win = a.app.Window.Current()
	}
	if win == nil || len(items) == 0 {
		return
	}
	m := a.app.ContextMenu.New()
	a.buildMenu(m.Menu, menuID, items)
	a.app.ContextMenu.Add(dynamicMenu, m)
	win.OpenContextMenu(&application.ContextMenuData{Id: dynamicMenu, X: x, Y: y})
}

func (a *App) buildMenu(m *application.Menu, menuID string, items []MenuItem) {
	for _, it := range items {
		switch {
		case it.Separator:
			m.AddSeparator()
		case len(it.Items) > 0:
			sub := m.AddSubmenu(it.Label)
			a.buildMenu(sub, menuID, it.Items)
		default:
			var mi *application.MenuItem
			if it.Checked {
				mi = m.AddCheckbox(it.Label, true)
			} else {
				mi = m.Add(it.Label)
			}
			if it.Accel != "" {
				mi.SetAccelerator(it.Accel)
			}
			mi.SetEnabled(!it.Disabled)
			id := it.ID
			mi.OnClick(func(*application.Context) {
				a.emit("contextmenu:pick", MenuPick{Menu: menuID, ID: id})
			})
		}
	}
}
