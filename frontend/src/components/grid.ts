import { useMemo } from 'react';
import { useComputedColorScheme } from '@mantine/core';
import {
  type CellStyle, type Column, type GridApi, type IRowNode,
  AllCommunityModule, colorSchemeDark, colorSchemeLight, ModuleRegistry, themeQuartz,
} from 'ag-grid-community';

ModuleRegistry.registerModules([AllCommunityModule]);

/** AG Grid theme that follows Mantine's light/dark scheme. */
export function useGridTheme() {
  const scheme = useComputedColorScheme('dark');
  return useMemo(
    () =>
      themeQuartz.withPart(scheme === 'dark' ? colorSchemeDark : colorSchemeLight).withParams({
        backgroundColor: 'var(--mantine-color-body)',
        headerBackgroundColor: scheme === 'dark' ? 'var(--mantine-color-dark-6)' : 'var(--mantine-color-gray-0)',
        accentColor: 'var(--mantine-color-blue-6)',
        fontFamily: 'var(--mantine-font-family)',
        fontSize: 12.5,
        headerFontSize: 12,
        headerFontWeight: 600,
        rowHeight: 28,
        headerHeight: 32,
        spacing: 5,
        wrapperBorder: false,
        wrapperBorderRadius: 0,
        borderColor: 'var(--mantine-color-default-border)',
        rowBorder: { color: 'var(--mantine-color-default-border)', style: 'solid', width: 1 },
        columnBorder: false,
        oddRowBackgroundColor: scheme === 'dark' ? 'rgba(255,255,255,0.015)' : 'rgba(0,0,0,0.015)',
      }),
    [scheme],
  );
}

export const monoStyle: CellStyle = { fontFamily: 'var(--mantine-font-family-monospace)', fontSize: 12 };

export function csvName(base: string) {
  const ts = new Date().toISOString().replace(/[:T]/g, '-').slice(0, 19);
  return `${base.replace(/[^\w.-]+/g, '_')}-${ts}.csv`;
}

export type GridHit<T> =
  | { kind: 'cell'; node: IRowNode<T>; column: Column; value: unknown }
  | { kind: 'header'; column: Column };

/**
 * Which grid cell or header a right-click landed on. Read from the DOM during
 * the click itself: AG Grid's own context menu events arrive too late to stop
 * the WebView's menu.
 */
export function gridHit<T>(api: GridApi<T> | null, target: EventTarget | null): GridHit<T> | null {
  if (!api || !(target instanceof Element)) return null;
  const header = target.closest('.ag-header-cell');
  if (header) {
    const column = api.getColumn(header.getAttribute('col-id') ?? '');
    return column ? { kind: 'header', column } : null;
  }
  const cell = target.closest('.ag-cell');
  const row = target.closest('.ag-row');
  if (!cell || !row) return null;
  const column = api.getColumn(cell.getAttribute('col-id') ?? '');
  const id = row.getAttribute('row-id');
  const index = row.getAttribute('row-index');
  const node = (id != null ? api.getRowNode(id) : undefined) ?? (index != null ? api.getDisplayedRowAtIndex(Number(index)) : undefined);
  if (!column || !node) return null;
  return { kind: 'cell', node, column, value: api.getCellValue({ rowNode: node, colKey: column }) };
}
