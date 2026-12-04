// What each right-click menu contains. Every menu is built for the thing
// that was clicked, so items that don't apply are left out instead of greyed.
import { canRerun, isBookmarked, rerunTab, toggleBookmark } from './actions';
import { copy, type MenuEntry } from './contextMenu';
import { useApp, type ResultTab } from './store';
import type { Cell, NodeSummary, Row, TableRow, TrapEvent } from './types';
import { isWritable } from './components/KindIcon';

const INERT = new Set(['notification', 'compliance', 'capabilities', 'group']);

const parentOid = (oid: string) => oid.slice(0, oid.lastIndexOf('.'));

/**
 * A MIB object: tree rows, search hits, the details header and object lists.
 * `hints` shows keyboard shortcuts; only true where the clicked object is the
 * selection, since that is what the shortcuts act on. `inTree` drops
 * "Show in Tree" and adds Expand/Collapse.
 */
export function nodeMenu(n: NodeSummary, opts: { hints?: boolean; inTree?: boolean } = {}): MenuEntry[] {
  const s = useApp.getState();
  const hint = (a: string) => (opts.hints ? a : undefined);
  const isScalar = n.kind === 'scalar';
  const tabular = n.kind === 'table' || n.kind === 'row' || n.kind === 'column';
  const inert = INERT.has(n.kind);
  const expanded = !!s.expanded[n.oid];
  return [
    { label: 'Get', run: () => s.runGet([`${n.oid}.0`]), accel: hint('CmdOrCtrl+G'), hidden: !isScalar },
    { label: 'Get Next', run: () => s.runGet([n.oid], 'GetNext'), hidden: inert },
    { label: 'Walk', run: () => s.runWalk(n.oid, n.name), accel: hint('CmdOrCtrl+Shift+W'), hidden: inert },
    {
      label: 'Table View', accel: hint('CmdOrCtrl+T'), hidden: !tabular,
      run: () => s.runTable(n.kind === 'column' ? parentOid(n.oid) : n.oid, n.name),
    },
    { label: 'Set…', run: () => s.openSet(`${n.oid}.0`), accel: hint('CmdOrCtrl+E'), hidden: !(isScalar && isWritable(n.access)) },
    '-',
    {
      label: 'Copy', items: [
        { label: 'Name', run: () => copy(n.name) },
        { label: 'OID', run: () => copy(n.oid) },
        { label: `${n.module}::${n.name}`, run: () => copy(`${n.module}::${n.name}`) },
      ],
    },
    '-',
    { label: isBookmarked(n.oid) ? 'Remove Bookmark' : 'Add Bookmark', run: () => toggleBookmark(n), accel: hint('CmdOrCtrl+D') },
    { label: 'Show in Tree', run: () => s.reveal(n.oid), hidden: opts.inTree },
    { label: expanded ? 'Collapse' : 'Expand', run: () => s.toggle(n.oid), hidden: !opts.inTree || !n.hasChildren },
  ];
}

/** A varbind in Get/Walk results. */
export function rowMenu(r: Row): MenuEntry[] {
  const s = useApp.getState();
  const shown = r.display || r.value;
  const name = r.name ? `${r.name}${r.instance ?? ''}` : r.oid;
  const settable = r.kind === 'scalar' || r.kind === 'column';
  return [
    { label: 'Get Again', run: () => s.runGet([r.oid]) },
    { label: 'Get Next', run: () => s.runGet([r.oid], 'GetNext') },
    { label: `Walk ${r.name ?? 'from Here'}`, run: () => s.runWalk(r.nodeOid ?? r.oid, r.name) },
    { label: 'Set…', run: () => s.openSet(r.oid), hidden: !settable },
    '-',
    {
      label: 'Copy', items: [
        { label: 'Value', run: () => copy(shown) },
        { label: 'Raw Value', run: () => copy(r.value), hidden: shown === r.value },
        { label: 'Hex', run: () => copy(r.hex ?? ''), hidden: !r.hex },
        { label: 'OID', run: () => copy(r.oid) },
        { label: 'Name', run: () => copy(name), hidden: !r.name },
        { label: 'Whole Line', run: () => copy(`${name} = ${r.type}: ${shown}`) },
      ],
    },
    '-',
    { label: 'Show in Tree', run: () => r.nodeOid && s.reveal(r.nodeOid), hidden: !r.nodeOid },
  ];
}

export interface CellTarget {
  row: TableRow;
  column?: NodeSummary; // undefined for index columns
  cell?: Cell;
  shown?: string; // what the grid displays
  rowText: string; // the row as tab-separated displayed values
  hideColumn?: () => void;
}

/** A cell in a table view. */
export function cellMenu(t: CellTarget): MenuEntry[] {
  const s = useApp.getState();
  const c = t.column;
  const inst = t.row.instance.startsWith('.') ? t.row.instance : `.${t.row.instance}`;
  const cellOid = c ? `${c.oid}${inst}` : undefined;
  return [
    { label: 'Get This Cell', run: () => cellOid && s.runGet([cellOid]), hidden: !cellOid || !t.cell },
    { label: 'Set This Cell…', run: () => cellOid && s.openSet(cellOid), hidden: !cellOid || !isWritable(c?.access) },
    { label: `Walk ${c?.name ?? ''}`, run: () => c && s.runWalk(c.oid, c.name), hidden: !c },
    '-',
    {
      label: 'Copy', items: [
        { label: 'Value', run: () => copy(t.shown ?? ''), hidden: t.shown == null },
        { label: 'Raw Value', run: () => copy(t.cell?.value ?? ''), hidden: !t.cell || t.cell.value === t.shown },
        { label: 'Cell OID', run: () => cellOid && copy(cellOid), hidden: !cellOid },
        { label: 'Index', run: () => copy(t.row.instance.replace(/^\./, '')) },
        { label: 'Row', run: () => copy(t.rowText) },
      ],
    },
    '-',
    { label: `Show ${c?.name} in Tree`, run: () => c && s.reveal(c.oid), hidden: !c },
    { label: 'Hide Column', run: t.hideColumn, hidden: !t.hideColumn },
  ];
}

/** A column header in a table view. */
export function headerMenu(opts: {
  column?: NodeSummary; hide?: () => void; showAll?: () => void; autosize?: () => void; anyHidden: boolean;
}): MenuEntry[] {
  const s = useApp.getState();
  const c = opts.column;
  return [
    { label: `Walk ${c?.name}`, run: () => c && s.runWalk(c.oid, c.name), hidden: !c },
    { label: `Show ${c?.name} in Tree`, run: () => c && s.reveal(c.oid), hidden: !c },
    '-',
    { label: 'Hide Column', run: opts.hide, hidden: !opts.hide },
    { label: 'Show All Columns', run: opts.showAll, hidden: !opts.anyHidden },
    { label: 'Fit Columns to Content', run: opts.autosize },
  ];
}

/** A result tab. */
export function tabMenu(tab: ResultTab): MenuEntry[] {
  const s = useApp.getState();
  const others = s.tabs.filter((t) => t.id !== tab.id);
  return [
    { label: 'Run Again', run: () => rerunTab(tab), hidden: !canRerun(tab) || tab.state === 'running' },
    { label: 'Stop', run: () => s.cancel(tab.id), hidden: tab.state !== 'running' },
    { label: 'Copy Target', run: () => copy(tab.target) },
    '-',
    { label: 'Close', run: () => s.closeTab(tab.id) },
    { label: 'Close Other Tabs', run: () => others.forEach((t) => s.closeTab(t.id)), hidden: !others.length },
    { label: 'Close All Tabs', run: () => [...s.tabs].forEach((t) => s.closeTab(t.id)) },
  ];
}

/** A received trap or inform. */
export function trapMenu(t: TrapEvent, onClear: () => void): MenuEntry[] {
  const s = useApp.getState();
  const label = t.name ? `${t.module}::${t.name}` : t.trapOid;
  const text = [
    `${t.time}  ${t.source}  ${t.inform ? 'INFORM' : 'TRAP'} ${label}`,
    ...(t.rows ?? []).map((r) => `  ${r.name ? `${r.name}${r.instance ?? ''}` : r.oid} = ${r.type}: ${r.display || r.value}`),
  ].join('\n');
  return [
    { label: `Show ${t.name || 'Notification'} in Tree`, run: () => s.reveal(t.trapOid) },
    '-',
    {
      label: 'Copy', items: [
        { label: 'Trap as Text', run: () => copy(text) },
        { label: 'Notification OID', run: () => copy(t.trapOid) },
        { label: 'Source', run: () => copy(t.source) },
      ],
    },
    '-',
    { label: 'Clear All Traps', run: onClear },
  ];
}

