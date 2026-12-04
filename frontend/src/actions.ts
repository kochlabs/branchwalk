import { api } from './api';
import { useApp, type ResultTab } from './store';
import type { NodeSummary } from './types';

/** What Enter / double-click does for a node: the obvious thing. */
export function defaultAction(n: Pick<NodeSummary, 'oid' | 'name' | 'kind'>) {
  const s = useApp.getState();
  switch (n.kind) {
    case 'scalar':
      return s.runGet([`${n.oid}.0`]);
    case 'table':
    case 'row':
      return s.runTable(n.oid, n.name);
    case 'column':
      return s.runWalk(n.oid, n.name);
    case 'notification':
    case 'compliance':
    case 'capabilities':
      return undefined;
    default:
      return s.runWalk(n.oid, n.name);
  }
}

export function defaultActionLabel(kind: string) {
  switch (kind) {
    case 'scalar': return 'Get';
    case 'table':
    case 'row': return 'Table view';
    case 'notification':
    case 'compliance':
    case 'capabilities': return '';
    default: return 'Walk';
  }
}

export function isBookmarked(oid: string) {
  return (useApp.getState().settings?.bookmarks ?? []).some((b) => b.oid === oid);
}

/** Add or remove a bookmark for a node. */
export async function toggleBookmark(n: Pick<NodeSummary, 'oid' | 'name' | 'module'>) {
  const bookmarks = useApp.getState().settings?.bookmarks ?? [];
  const next = bookmarks.some((b) => b.oid === n.oid)
    ? bookmarks.filter((b) => b.oid !== n.oid)
    : [...bookmarks, { oid: n.oid, label: `${n.module}::${n.name}` }];
  await api.setBookmarks(next);
  await useApp.getState().refreshSettings();
}

/** Run a result tab's operation again, replacing the tab. */
export function rerunTab(tab: ResultTab) {
  const s = useApp.getState();
  if (tab.op === 'Walk') s.runWalk(tab.target, tab.title.replace(/^Walk /, ''));
  else if (tab.op === 'Table') s.runTable(tab.target, tab.title);
  else if (tab.op === 'Get' || tab.op === 'GetNext') s.runGet(tab.target.split(', '), tab.op);
  else return;
  s.closeTab(tab.id);
}

export function canRerun(tab: ResultTab) {
  return ['Walk', 'Table', 'Get', 'GetNext'].includes(tab.op);
}
