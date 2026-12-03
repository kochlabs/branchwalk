import { useEffect, useMemo, useState } from 'react';
import { AgGridReact } from 'ag-grid-react';
import type { CellStyle, ColDef, ICellRendererParams } from 'ag-grid-community';
import {
  ActionIcon, Badge, Button, Group, Modal, SegmentedControl, Stack, Text, TextInput, Tooltip,
} from '@mantine/core';
import { IconAlertTriangle, IconCheck, IconFileImport, IconFolderOpen, IconFolderPlus, IconRefresh, IconSearch, IconX } from '@tabler/icons-react';
import { notifications } from '@mantine/notifications';
import { api, errMsg } from '../api';
import { useApp } from '../store';
import type { ModuleInfo } from '../types';
import { useGridTheme } from './grid';

function StatusCell({ data }: ICellRendererParams<ModuleInfo>) {
  if (!data) return null;
  return data.loaded
    ? <IconCheck size={14} color="var(--mantine-color-teal-6)" style={{ verticalAlign: 'middle' }} />
    : <IconAlertTriangle size={14} color="var(--mantine-color-red-6)" style={{ verticalAlign: 'middle' }} />;
}

export function MibManager() {
  const opened = useApp((s) => s.mibModal);
  const status = useApp((s) => s.status);
  const settings = useApp((s) => s.settings);
  const theme = useGridTheme();
  const [mods, setMods] = useState<ModuleInfo[]>([]);
  const [filter, setFilter] = useState('');
  const [show, setShow] = useState<'all' | 'errors' | 'user'>('all');

  useEffect(() => {
    if (opened && !status?.loading) api.modules().then(setMods);
  }, [opened, status?.loading, status?.stats.modules]);

  const rows = useMemo(() => mods.filter((m) =>
    show === 'errors' ? !m.loaded : show === 'user' ? !m.bundled : true), [mods, show]);

  const cols = useMemo<ColDef<ModuleInfo>[]>(() => [
    { headerName: '', colId: 'ok', width: 44, cellRenderer: StatusCell, sortable: false, valueGetter: (p) => p.data?.loaded },
    { headerName: 'Module', field: 'name', width: 230, cellStyle: { fontWeight: 500 } as CellStyle },
    { headerName: 'Objects', field: 'nodeCount', width: 90, type: 'numericColumn' },
    { headerName: 'Updated', field: 'lastUpdated', width: 110 },
    {
      headerName: 'Problem / Organization', colId: 'info', flex: 1, minWidth: 220,
      valueGetter: (p) => p.data?.error || p.data?.organization?.split('\n')[0],
      cellStyle: (p) => (p.data?.error ? { color: 'var(--mantine-color-red-6)' } : { color: 'var(--mantine-color-dimmed)' }),
      tooltipValueGetter: (p) => p.data?.error || p.data?.description,
    },
    {
      headerName: 'File', colId: 'path', flex: 1, minWidth: 200,
      valueGetter: (p) => (p.data?.bundled ? 'bundled' : p.data?.path),
      tooltipValueGetter: (p) => (p.data?.shadowed ? `Also defined in ${p.data.shadowed} (ignored)` : p.data?.path),
      cellStyle: { fontFamily: 'var(--mantine-font-family-monospace)', fontSize: 11 } as CellStyle,
    },
  ], []);

  const wrap = (fn: () => Promise<unknown>) => async () => {
    try { await fn(); await useApp.getState().refreshSettings(); } catch (e) {
      notifications.show({ color: 'red', message: errMsg(e) });
    }
  };

  const failed = mods.filter((m) => !m.loaded).length;
  return (
    <Modal opened={opened} onClose={() => useApp.getState().openMibs(false)} title="MIB modules" size="90%"
      styles={{ body: { height: '75vh', display: 'flex', flexDirection: 'column', gap: 12 } }}>
      <Group justify="space-between">
        <Group gap="xs">
          <Badge size="lg" variant="light">{status?.stats.loaded ?? 0} loaded</Badge>
          {failed > 0 && <Badge size="lg" variant="light" color="red">{failed} failed</Badge>}
          <Badge size="lg" variant="light" color="gray">{(status?.stats.nodes ?? 0).toLocaleString()} objects</Badge>
          {status?.stats.durationMs !== undefined && <Text size="xs" c="dimmed">loaded in {status.stats.durationMs} ms</Text>}
        </Group>
        <Group gap="xs">
          <Button size="xs" variant="light" leftSection={<IconFileImport size={14} />} onClick={wrap(async () => {
            const m = await api.importMibFiles();
            if (m.length) notifications.show({ color: 'teal', title: 'Imported', message: m.join(', ') });
          })}>Import files…</Button>
          <Button size="xs" variant="light" leftSection={<IconFolderPlus size={14} />} onClick={wrap(api.addMibDir)}>Add folder…</Button>
          <Button size="xs" variant="default" leftSection={<IconRefresh size={14} />} loading={status?.loading} onClick={() => api.reloadMibs()}>Reload</Button>
        </Group>
      </Group>

      <Stack gap={4}>
        <Text size="xs" fw={700} tt="uppercase" c="dimmed">Search path (first match wins)</Text>
        <Group gap={6}>
          <Badge variant="outline" color="gray" tt="none" rightSection={
            <Tooltip label="Open folder"><ActionIcon size="xs" variant="transparent" onClick={() => api.openUserMibDir()}><IconFolderOpen size={12} /></ActionIcon></Tooltip>
          }>{status?.userMibDir} (imports)</Badge>
          {(settings?.mibDirs ?? []).map((d) => (
            <Badge key={d} variant="outline" tt="none" rightSection={
              <ActionIcon size="xs" variant="transparent" color="red" onClick={wrap(() => api.removeMibDir(d))}><IconX size={12} /></ActionIcon>
            }>{d}</Badge>
          ))}
          <Badge variant="outline" color="gray" tt="none">bundled standard MIBs</Badge>
        </Group>
        <Text size="xs" c="dimmed">Files are matched by the module name inside them, not by file name. Tip: drop MIB files onto the window to import them.</Text>
      </Stack>

      <Group gap="xs">
        <TextInput size="xs" placeholder="Filter modules" leftSection={<IconSearch size={13} />} w={260}
          value={filter} onChange={(e) => setFilter(e.currentTarget.value)} />
        <SegmentedControl size="xs" value={show} onChange={(v) => setShow(v as typeof show)}
          data={[{ label: 'All', value: 'all' }, { label: `Problems (${failed})`, value: 'errors' }, { label: 'Mine', value: 'user' }]} />
      </Group>
      <div style={{ flex: 1, minHeight: 0 }}>
        <AgGridReact<ModuleInfo>
          theme={theme}
          rowData={rows}
          columnDefs={cols}
          quickFilterText={filter}
          defaultColDef={{ sortable: true, resizable: true, suppressHeaderMenuButton: true }}
          tooltipShowDelay={300}
          enableCellTextSelection
        />
      </div>
    </Modal>
  );
}
