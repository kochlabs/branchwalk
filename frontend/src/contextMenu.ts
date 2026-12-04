// Native right-click menus. Components build the item list at the moment of
// the right-click (so it fits what was clicked); Go shows it as a real OS menu
// and reports the pick back, and the handler runs here.
import { Clipboard } from '@wailsio/runtime';
import { notifications } from '@mantine/notifications';
import { App } from '../bindings/github.com/kochlabs/branchwalk';
import { on } from './api';

export type MenuEntry =
  | '-'
  | {
    label: string;
    run?: () => unknown;
    /** Shortcut hint, Electron-style: "CmdOrCtrl+Shift+G". */
    accel?: string;
    disabled?: boolean;
    checked?: boolean;
    items?: MenuEntry[];
    /** Leave the entry out entirely when true. */
    hidden?: boolean;
  };

interface Spec {
  id?: string; label?: string; accel?: string; disabled?: boolean; checked?: boolean; separator?: boolean; items?: Spec[];
}

let seq = 0;
let pending: { id: string; handlers: Map<string, () => unknown> } | null = null;
// The right-click that is being handled. Recorded in the capture phase so it
// is known even to handlers whose own event carries no position (AG Grid headers).
let lastEvent: MouseEvent | null = null;

if (typeof window !== 'undefined') {
  window.addEventListener('contextmenu', (e) => { lastEvent = e; }, { capture: true });
  on<{ menu: string; id: string }>('contextmenu:pick', ({ menu, id }) => {
    if (!pending || pending.id !== menu) return;
    const run = pending.handlers.get(id);
    pending = null;
    run?.();
  });
}

/** Show a native context menu for the right-click currently being dispatched. */
export function showMenu(items: MenuEntry[], event?: MouseEvent | { nativeEvent: MouseEvent }) {
  const e = event ? ('nativeEvent' in event ? event.nativeEvent : event) : lastEvent;
  if (!e) return;
  e.preventDefault();
  e.stopPropagation(); // keep the WebView's own menu (and Wails's default handling) out of it

  const id = `m${++seq}`;
  const handlers = new Map<string, () => unknown>();
  let n = 0;
  const toSpec = (list: MenuEntry[]): Spec[] => {
    const out: Spec[] = [];
    for (const it of list) {
      if (it === '-') {
        if (out.length && !out[out.length - 1].separator) out.push({ separator: true });
        continue;
      }
      if (it.hidden) continue;
      if (it.items) {
        const sub = toSpec(it.items);
        if (sub.length) out.push({ label: it.label, items: sub });
        continue;
      }
      const key = `i${++n}`;
      if (it.run) handlers.set(key, it.run);
      out.push({ id: key, label: it.label, accel: it.accel, disabled: it.disabled || !it.run, checked: it.checked });
    }
    while (out.length && out[out.length - 1].separator) out.pop();
    return out;
  };
  const spec = toSpec(items);
  if (!spec.length) return;
  pending = { id, handlers };
  App.ShowContextMenu(id, Math.round(e.clientX), Math.round(e.clientY), spec as never);
}

/** Copy to the clipboard with a small confirmation. */
export async function copy(text: string, what = 'Copied') {
  try {
    await Clipboard.SetText(text);
    notifications.show({ message: `${what}: ${text.length > 80 ? `${text.slice(0, 80)}…` : text}`, autoClose: 1500 });
  } catch {
    notifications.show({ color: 'red', message: 'Could not write to the clipboard' });
  }
}
