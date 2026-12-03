import { useMemo } from 'react';
import { useComputedColorScheme } from '@mantine/core';
import {
  type CellStyle,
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
