import { useMemo, useRef, useState } from 'react';
import { AgGridReact } from 'ag-grid-react';
import type { ColDef, GridApi } from 'ag-grid-community';
import { Group, Loader, Text } from '@mantine/core';
import { notifications } from '@mantine/notifications';
import { api, errMsg } from '../api';
import { useApp, type ResultTab } from '../store';
import type { TableRow } from '../types';
import { csvName, monoStyle, useGridTheme } from './grid';
import { ResultToolbar } from './ResultToolbar';

export function TableView({ tab }: { tab: ResultTab }) {
  const theme = useGridTheme();
  const apiRef = useRef<GridApi<TableRow> | null>(null);
  const [filter, setFilter] = useState('');
  const [raw, setRaw] = useState(false);
  const t = tab.table;

  const columnDefs = useMemo<ColDef<TableRow>[]>(() => {
    if (!t) return [];
    const idx = t.index ?? [];
    const rows = t.rows ?? [];
    // Split the instance into one column per INDEX object when we can.
    const split = idx.length > 0 && rows.every((r) => (r.indexValues?.length ?? 0) === idx.length);
    const indexCols: ColDef<TableRow>[] = split
      ? idx.map((ix, i) => ({
        headerName: ix.name, colId: `idx:${ix.name}`, pinned: 'left' as const,
        headerTooltip: `INDEX ${ix.module}::${ix.name}`,
        valueGetter: (p) => p.data?.indexValues?.[i],
        comparator: numericAware,
        cellStyle: { ...monoStyle, color: 'var(--mantine-color-grape-5)' },
      }))
      : [{
        headerName: 'Index', colId: 'instance', pinned: 'left' as const,
        valueGetter: (p) => p.data?.instance.replace(/^\./, ''),
        comparator: numericAware,
        cellStyle: { ...monoStyle, color: 'var(--mantine-color-grape-5)' },
      }];
    const present = new Set<string>();
    rows.forEach((r) => Object.keys(r.cells).forEach((k) => present.add(k)));
    const valueCols: ColDef<TableRow>[] = (t.columns ?? [])
      .filter((c) => present.has(c.name) && !(split && idx.some((ix) => ix.name === c.name && ix.oid === c.oid)))
      .map((c) => ({
        headerName: c.name,
        colId: c.name,
        headerTooltip: `${c.syntax ?? ''} ${c.access ?? ''}`.trim(),
        valueGetter: (p) => {
          const cell = p.data?.cells[c.name];
          if (!cell) return undefined;
          return raw ? cell.value : cell.display || cell.value;
        },
        comparator: numericAware,
        tooltipValueGetter: (p) => {
          const cell = p.data?.cells[c.name];
          return cell && cell.display && cell.display !== cell.value ? `${cell.value} (${cell.type})` : cell?.type;
        },
      }));
    return [...indexCols, ...valueCols];
  }, [t, raw]);

  const exportCsv = async () => {
    const csv = apiRef.current?.getDataAsCsv();
    if (!csv) return;
    try {
      const p = await api.saveTextFile(csvName(t?.name ?? 'table'), csv);
      if (p) notifications.show({ color: 'teal', message: `Saved ${p}` });
    } catch (e) {
      notifications.show({ color: 'red', title: 'Export failed', message: errMsg(e) });
    }
  };

  if (!t) {
    return (
      <div style={{ display: 'flex', flexDirection: 'column', height: '100%' }}>
        <ResultToolbar tab={tab} filter={filter} setFilter={setFilter} onExport={() => {}} />
        {tab.error
          ? <Text c="red" p="md">{tab.error}</Text>
          : <Group p="md" gap="xs"><Loader size="xs" /><Text size="sm" c="dimmed">Fetching {tab.title}… {tab.progress ? `${tab.progress} rows` : ''}</Text></Group>}
      </div>
    );
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', height: '100%' }}>
      <ResultToolbar tab={tab} filter={filter} setFilter={setFilter} raw={raw} setRaw={setRaw} onExport={exportCsv} />
      {tab.error && <Text c="red" size="sm" px="sm" py={4}>{tab.error}</Text>}
      <div style={{ flex: 1, minHeight: 0 }}>
        <AgGridReact<TableRow>
          theme={theme}
          rowData={t.rows ?? []}
          columnDefs={columnDefs}
          defaultColDef={{ sortable: true, resizable: true, filter: true, minWidth: 80, suppressHeaderMenuButton: true }}
          autoSizeStrategy={{ type: 'fitCellContents' }}
          quickFilterText={filter}
          enableCellTextSelection
          ensureDomOrder
          tooltipShowDelay={400}
          onGridReady={(e) => { apiRef.current = e.api; }}
          onColumnHeaderClicked={(e) => {
            const col = t.columns?.find((c) => c.name === ('getColId' in e.column ? e.column.getColId() : ''));
            if (col) useApp.getState().reveal(col.oid);
          }}
          overlayNoRowsTemplate="Table is empty on this agent"
        />
      </div>
    </div>
  );
}

const collator = new Intl.Collator(undefined, { numeric: true, sensitivity: 'base' });
function numericAware(a: unknown, b: unknown) {
  if (a == null) return b == null ? 0 : -1;
  if (b == null) return 1;
  const na = Number(a);
  const nb = Number(b);
  if (!Number.isNaN(na) && !Number.isNaN(nb)) return na - nb;
  return collator.compare(String(a), String(b));
}
