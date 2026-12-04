import { useEffect, useMemo, useRef, useState } from 'react';
import { AgGridReact } from 'ag-grid-react';
import type { ColDef, GridApi, ICellRendererParams } from 'ag-grid-community';
import { Text } from '@mantine/core';
import { notifications } from '@mantine/notifications';
import { api, errMsg } from '../api';
import { useApp, type ResultTab } from '../store';
import type { Row } from '../types';
import { csvName, gridHit, monoStyle, useGridTheme } from './grid';
import { ResultToolbar } from './ResultToolbar';
import { showMenu } from '../contextMenu';
import { rowMenu } from '../menus';

const EXCEPTIONS = new Set(['NoSuchObject', 'NoSuchInstance', 'EndOfMibView', 'Null']);

function ObjectCell({ data }: ICellRendererParams<Row>) {
  if (!data) return null;
  if (!data.name) return <span style={monoStyle}>{data.oid}</span>;
  return (
    <span title={`${data.module}::${data.name}${data.instance ?? ''}`}>
      <span style={{ fontWeight: 500 }}>{data.name}</span>
      <span style={{ ...monoStyle, color: 'var(--mantine-color-dimmed)' }}>{data.instance}</span>
    </span>
  );
}

function ValueCell({ data, context }: ICellRendererParams<Row, unknown, { raw: boolean }>) {
  if (!data) return null;
  if (EXCEPTIONS.has(data.type)) {
    return <span style={{ color: 'var(--mantine-color-orange-6)', fontStyle: 'italic' }}>{data.type}</span>;
  }
  if (context?.raw || !data.display) return <span>{data.value}</span>;
  const showRaw = data.display !== data.value && data.type !== 'OctetString';
  return (
    <span title={data.value}>
      {data.display}
      {showRaw && <span style={{ color: 'var(--mantine-color-dimmed)', marginLeft: 8, fontSize: 11 }}>{data.value}</span>}
    </span>
  );
}

export function ResultsGrid({ tab }: { tab: ResultTab }) {
  const theme = useGridTheme();
  const apiRef = useRef<GridApi<Row> | null>(null);
  const shown = useRef(0);
  const [filter, setFilter] = useState('');
  const [raw, setRaw] = useState(false);

  const columnDefs = useMemo<ColDef<Row>[]>(() => [
    {
      headerName: 'Object', colId: 'object', flex: 2, minWidth: 180,
      valueGetter: (p) => (p.data?.name ? `${p.data.name}${p.data.instance ?? ''}` : p.data?.oid),
      cellRenderer: ObjectCell,
    },
    {
      headerName: 'Value', colId: 'value', flex: 3, minWidth: 200,
      valueGetter: (p) => (raw ? p.data?.value : p.data?.display || p.data?.value),
      cellRenderer: ValueCell,
    },
    { headerName: 'Type', field: 'type', width: 120 },
    { headerName: 'Syntax', field: 'syntax', width: 140 },
    { headerName: 'OID', field: 'oid', flex: 2, minWidth: 160, cellStyle: monoStyle },
    { headerName: 'Hex', field: 'hex', hide: true, flex: 2, cellStyle: monoStyle },
    { headerName: 'Module', field: 'module', hide: true, width: 160 },
  ], [raw]);

  // Stream new rows in without re-rendering the whole grid.
  useEffect(() => {
    const g = apiRef.current;
    if (!g) return;
    if (tab.rows.length > shown.current) {
      g.applyTransactionAsync({ add: tab.rows.slice(shown.current) });
      shown.current = tab.rows.length;
    }
  }, [tab.version, tab.rows]);

  const exportCsv = async () => {
    const csv = apiRef.current?.getDataAsCsv({ columnKeys: ['object', 'value', 'type', 'syntax', 'oid', 'hex'] });
    if (!csv) return;
    try {
      const p = await api.saveTextFile(csvName(tab.title), csv);
      if (p) notifications.show({ color: 'teal', message: `Saved ${p}` });
    } catch (e) {
      notifications.show({ color: 'red', title: 'Export failed', message: errMsg(e) });
    }
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', height: '100%' }}>
      <ResultToolbar tab={tab} filter={filter} setFilter={setFilter} raw={raw} setRaw={setRaw} onExport={exportCsv} />
      {tab.error && <Text c="red" size="sm" px="sm" py={4}>{tab.error}</Text>}
      <div style={{ flex: 1, minHeight: 0 }} onContextMenu={(e) => {
        const hit = gridHit(apiRef.current, e.target);
        if (hit?.kind === 'cell' && hit.node.data) showMenu(rowMenu(hit.node.data), e);
      }}>
        <AgGridReact<Row>
          theme={theme}
          columnDefs={columnDefs}
          defaultColDef={{ sortable: true, resizable: true, filter: true, suppressHeaderMenuButton: true }}
          context={{ raw }}
          quickFilterText={filter}
          enableCellTextSelection
          ensureDomOrder
          animateRows={false}
          suppressCellFocus={false}
          overlayNoRowsTemplate={tab.state === 'running' ? 'Waiting for agent…' : 'No results'}
          onGridReady={(e) => {
            apiRef.current = e.api;
            e.api.setGridOption('rowData', tab.rows.slice());
            shown.current = tab.rows.length;
          }}
          onRowClicked={(e) => {
            if (e.data?.nodeOid) useApp.getState().reveal(e.data.nodeOid);
          }}
        />
      </div>
    </div>
  );
}
