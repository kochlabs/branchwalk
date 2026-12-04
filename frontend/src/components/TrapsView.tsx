import { useMemo, useRef, useState } from 'react';
import { AgGridReact } from 'ag-grid-react';
import type { CellStyle, ColDef, GridApi } from 'ag-grid-community';
import {
  ActionIcon, Badge, Button, CloseButton, Group, ScrollArea, Stack, Table, Text, TextInput, Tooltip,
} from '@mantine/core';
import { notifications } from '@mantine/notifications';
import { IconAntennaBars5, IconDownload, IconFilter, IconPlayerStop, IconTrash } from '@tabler/icons-react';
import { Group as PanelGroup, Panel, Separator } from 'react-resizable-panels';
import { api, errMsg } from '../api';
import { useApp } from '../store';
import type { TrapEvent } from '../types';
import { csvName, gridHit, monoStyle, useGridTheme } from './grid';
import { showMenu } from '../contextMenu';
import { trapMenu } from '../menus';

export function TrapsView() {
  const traps = useApp((s) => s.traps);
  const status = useApp((s) => s.status);
  const settings = useApp((s) => s.settings);
  const theme = useGridTheme();
  const apiRef = useRef<GridApi<TrapEvent> | null>(null);
  const [addr, setAddr] = useState(settings?.trap?.address || '0.0.0.0:1162');
  const [filter, setFilter] = useState('');
  const [sel, setSel] = useState<TrapEvent | null>(null);
  const running = !!status?.trapRunning;

  const start = async () => {
    try {
      await api.startTraps({ ...(settings?.trap ?? { address: addr }), address: addr });
      notifications.show({ color: 'teal', message: `Listening for traps on ${addr}` });
    } catch (e) {
      notifications.show({ color: 'red', title: 'Could not start trap receiver', message: errMsg(e) });
    }
    useApp.getState().refreshStatus();
  };
  const stop = async () => {
    await api.stopTraps();
    useApp.getState().refreshStatus();
  };

  const cols = useMemo<ColDef<TrapEvent>[]>(() => [
    { headerName: 'Time', field: 'time', width: 110, sort: 'desc', valueFormatter: (p) => new Date(p.value).toLocaleTimeString() },
    { headerName: 'Source', field: 'source', width: 130, cellStyle: monoStyle },
    {
      headerName: 'Notification', colId: 'name', flex: 2, minWidth: 180,
      valueGetter: (p) => (p.data?.name ? `${p.data.module}::${p.data.name}` : p.data?.trapOid),
      cellStyle: { fontWeight: 500 } as CellStyle,
    },
    { headerName: 'Ver', field: 'version', width: 70 },
    { headerName: 'From', colId: 'auth', width: 110, valueGetter: (p) => p.data?.community ?? p.data?.user },
    {
      headerName: 'Varbinds', colId: 'vbs', flex: 3, minWidth: 200,
      valueGetter: (p) => (p.data?.rows ?? []).map((r) => `${r.name ?? r.oid}${r.instance ?? ''}=${r.display || r.value}`).join('  '),
      cellStyle: { color: 'var(--mantine-color-dimmed)' } as CellStyle,
    },
  ], []);

  const exportCsv = async () => {
    const csv = apiRef.current?.getDataAsCsv();
    if (!csv) return;
    try {
      const p = await api.saveTextFile(csvName('traps'), csv);
      if (p) notifications.show({ color: 'teal', message: `Saved ${p}` });
    } catch (e) {
      notifications.show({ color: 'red', title: 'Export failed', message: errMsg(e) });
    }
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', height: '100%' }}>
      <Group gap="xs" px="sm" py={6} wrap="nowrap" style={{ borderBottom: '1px solid var(--mantine-color-default-border)' }}>
        <TextInput size="xs" w={170} ff="monospace" value={addr} disabled={running}
          onChange={(e) => setAddr(e.currentTarget.value)} aria-label="Listen address" />
        {running ? (
          <Button size="compact-sm" color="red" variant="light" leftSection={<IconPlayerStop size={14} />} onClick={stop}>Stop</Button>
        ) : (
          <Button size="compact-sm" leftSection={<IconAntennaBars5 size={14} />} onClick={start}>Listen</Button>
        )}
        {running
          ? <Badge color="teal" variant="dot" tt="none" style={{ flex: 'none' }}>listening</Badge>
          : <Text size="xs" c="dimmed" truncate>Port 162 needs admin rights; 1162 works unprivileged.</Text>}
        <div style={{ flex: 1 }} />
        <Text size="sm" style={{ whiteSpace: 'nowrap' }}>{traps.length.toLocaleString()} received</Text>
        <TextInput size="xs" w={180} placeholder="Filter traps" value={filter}
          leftSection={<IconFilter size={13} />}
          rightSection={filter ? <CloseButton size="xs" onClick={() => setFilter('')} /> : null}
          onChange={(e) => setFilter(e.currentTarget.value)} />
        <Tooltip label="Export CSV"><ActionIcon variant="subtle" color="gray" onClick={exportCsv}><IconDownload size={16} /></ActionIcon></Tooltip>
        <Tooltip label="Clear"><ActionIcon variant="subtle" color="gray" onClick={() => { useApp.getState().clearTraps(); setSel(null); }}><IconTrash size={16} /></ActionIcon></Tooltip>
      </Group>
      <PanelGroup orientation="horizontal" style={{ flex: 1, minHeight: 0 }}>
        <Panel defaultSize="62%" minSize="30%">
          <div style={{ height: '100%' }} onContextMenu={(e) => {
            const hit = gridHit(apiRef.current, e.target);
            if (hit?.kind !== 'cell' || !hit.node.data) return;
            const t = hit.node.data;
            hit.node.setSelected(true);
            setSel(t);
            showMenu(trapMenu(t, () => { useApp.getState().clearTraps(); setSel(null); }), e);
          }}>
            <AgGridReact<TrapEvent>
              theme={theme}
              rowData={traps}
              columnDefs={cols}
              getRowId={(p) => String(p.data.id)}
              defaultColDef={{ sortable: true, resizable: true, filter: true, suppressHeaderMenuButton: true }}
              quickFilterText={filter}
              rowSelection={{ mode: 'singleRow', checkboxes: false, enableClickSelection: true }}
              onRowClicked={(e) => setSel(e.data ?? null)}
              onGridReady={(e) => { apiRef.current = e.api; }}
              overlayNoRowsTemplate={running ? 'Waiting for notifications…' : 'Start the listener to receive traps and informs'}
            />
          </div>
        </Panel>
        <Separator className="resize-handle-v" />
        <Panel minSize="20%">
          {sel ? <TrapDetail t={sel} /> : <Text size="sm" c="dimmed" p="md">Select a notification to see its varbinds.</Text>}
        </Panel>
      </PanelGroup>
    </div>
  );
}

function TrapDetail({ t }: { t: TrapEvent }) {
  const reveal = useApp.getState().reveal;
  return (
    <ScrollArea h="100%">
      <Stack gap="xs" p="md">
        <Group gap="xs">
          <Text fw={600} style={{ cursor: 'pointer' }} onClick={() => reveal(t.trapOid)}>{t.name || t.trapOid}</Text>
          {t.inform && <Badge size="xs" variant="light">inform</Badge>}
        </Group>
        <Text size="xs" c="dimmed" ff="monospace">{t.trapOid}</Text>
        <Text size="xs" c="dimmed">
          {new Date(t.time).toLocaleString()} · {t.source} · {t.version}
          {t.uptime ? ` · uptime ${t.uptime}` : ''}
        </Text>
        {t.description && <Text size="sm" lineClamp={5} style={{ whiteSpace: 'pre-wrap' }}>{t.description.trim()}</Text>}
        <Table fz="xs" verticalSpacing={3} withRowBorders>
          <Table.Tbody>
            {(t.rows ?? []).map((r) => (
              <Table.Tr key={r.oid}>
                <Table.Td style={{ cursor: r.nodeOid ? 'pointer' : undefined }} onClick={() => r.nodeOid && reveal(r.nodeOid)}>
                  <Text size="xs" fw={500} span>{r.name ?? r.oid}</Text>
                  <Text size="xs" c="dimmed" ff="monospace" span>{r.instance}</Text>
                </Table.Td>
                <Table.Td>{r.display || r.value}</Table.Td>
                <Table.Td c="dimmed">{r.type}</Table.Td>
              </Table.Tr>
            ))}
          </Table.Tbody>
        </Table>
      </Stack>
    </ScrollArea>
  );
}
