import {
  IconBell, IconCircleCheck, IconFolder, IconFolderOpen, IconLayoutColumns, IconLayoutRows,
  IconListDetails, IconSquareRoundedLetterS, IconStack2, IconTable,
} from '@tabler/icons-react';
import type { NodeKind } from '../types';

export const kindColor: Record<NodeKind, string> = {
  node: 'var(--mantine-color-dimmed)',
  scalar: 'var(--mantine-color-blue-5)',
  table: 'var(--mantine-color-grape-5)',
  row: 'var(--mantine-color-grape-4)',
  column: 'var(--mantine-color-cyan-5)',
  notification: 'var(--mantine-color-orange-5)',
  group: 'var(--mantine-color-gray-5)',
  compliance: 'var(--mantine-color-teal-5)',
  capabilities: 'var(--mantine-color-teal-5)',
};

export const kindLabel: Record<NodeKind, string> = {
  node: 'Node',
  scalar: 'Scalar',
  table: 'Table',
  row: 'Row',
  column: 'Column',
  notification: 'Notification',
  group: 'Group',
  compliance: 'Compliance',
  capabilities: 'Capabilities',
};

export function KindIcon({ kind, open, size = 16 }: { kind: NodeKind; open?: boolean; size?: number }) {
  const p = { size, stroke: 1.7, color: kindColor[kind] ?? kindColor.node, style: { flex: 'none' } };
  switch (kind) {
    case 'scalar': return <IconSquareRoundedLetterS {...p} />;
    case 'table': return <IconTable {...p} />;
    case 'row': return <IconLayoutRows {...p} />;
    case 'column': return <IconLayoutColumns {...p} />;
    case 'notification': return <IconBell {...p} />;
    case 'group': return <IconStack2 {...p} />;
    case 'compliance':
    case 'capabilities': return <IconCircleCheck {...p} />;
    default: return open ? <IconFolderOpen {...p} /> : <IconFolder {...p} />;
  }
}

export function AccessBadge({ access }: { access?: string }) {
  if (!access || access === 'not-accessible') return null;
  const map: Record<string, [string, string]> = {
    'read-only': ['RO', 'var(--mantine-color-dimmed)'],
    'read-write': ['RW', 'var(--mantine-color-yellow-6)'],
    'read-create': ['RC', 'var(--mantine-color-yellow-6)'],
    'write-only': ['WO', 'var(--mantine-color-yellow-6)'],
    'accessible-for-notify': ['N', 'var(--mantine-color-orange-6)'],
  };
  const [label, color] = map[access] ?? [access, 'var(--mantine-color-dimmed)'];
  return (
    <span style={{ fontSize: 10, fontWeight: 600, color, letterSpacing: 0.3, flex: 'none' }} title={access}>
      {label}
    </span>
  );
}

export function isWritable(access?: string) {
  return access === 'read-write' || access === 'read-create' || access === 'write-only';
}
