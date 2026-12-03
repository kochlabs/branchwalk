import { ActionIcon, Badge, Button, CloseButton, Group, Loader, Switch, Text, TextInput, Tooltip } from '@mantine/core';
import { IconDownload, IconFilter, IconPlayerStop, IconRefresh } from '@tabler/icons-react';
import { useApp, type ResultTab } from '../store';

interface Props {
  tab: ResultTab;
  filter: string;
  setFilter: (s: string) => void;
  raw?: boolean;
  setRaw?: (b: boolean) => void;
  onExport: () => void;
}

export function ResultToolbar({ tab, filter, setFilter, raw, setRaw, onExport }: Props) {
  const { cancel } = useApp.getState();
  const count = tab.kind === 'table' ? (tab.table?.rows?.length ?? tab.progress ?? 0) : tab.rows.length;
  const unit = tab.kind === 'table' ? 'rows' : 'varbinds';

  const rerun = () => {
    const s = useApp.getState();
    if (tab.op === 'Walk') s.runWalk(tab.target, tab.title.replace(/^Walk /, ''));
    else if (tab.op === 'Table') s.runTable(tab.target, tab.title);
    else if (tab.op === 'Get' || tab.op === 'GetNext') s.runGet(tab.target.split(', '), tab.op);
    else return;
    s.closeTab(tab.id);
  };

  return (
    <Group gap="xs" px="sm" py={6} wrap="nowrap" style={{ borderBottom: '1px solid var(--mantine-color-default-border)' }}>
      {tab.state === 'running' ? <Loader size={14} /> : null}
      <Text size="sm" fw={500}>{count.toLocaleString()} {unit}</Text>
      {tab.ms !== undefined && <Text size="xs" c="dimmed">in {tab.ms < 1000 ? `${tab.ms} ms` : `${(tab.ms / 1000).toFixed(1)} s`}</Text>}
      <Badge size="xs" variant="light" color="gray">{tab.agentName}</Badge>
      {tab.state === 'cancelled' && <Badge size="xs" color="yellow" variant="light">stopped</Badge>}
      {tab.state === 'error' && <Badge size="xs" color="red" variant="light">error</Badge>}
      <div style={{ flex: 1 }} />
      {tab.state === 'running' && tab.opId && (
        <Button size="compact-xs" color="red" variant="light" leftSection={<IconPlayerStop size={12} />} onClick={() => cancel(tab.id)}>
          Stop
        </Button>
      )}
      <TextInput
        size="xs" w={200} placeholder="Filter results" value={filter}
        leftSection={<IconFilter size={13} />}
        rightSection={filter ? <CloseButton size="xs" onClick={() => setFilter('')} /> : null}
        onChange={(e) => setFilter(e.currentTarget.value)}
      />
      {setRaw && (
        <Tooltip label="Show raw values instead of MIB-formatted ones">
          <Switch size="xs" label="Raw" checked={!!raw} onChange={(e) => setRaw(e.currentTarget.checked)} />
        </Tooltip>
      )}
      {['Walk', 'Table', 'Get', 'GetNext'].includes(tab.op) && tab.state !== 'running' && (
        <Tooltip label="Run again">
          <ActionIcon variant="subtle" color="gray" onClick={rerun}><IconRefresh size={16} /></ActionIcon>
        </Tooltip>
      )}
      <Tooltip label="Export CSV">
        <ActionIcon variant="subtle" color="gray" onClick={onExport}><IconDownload size={16} /></ActionIcon>
      </Tooltip>
    </Group>
  );
}
