import { useApp } from './store';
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
