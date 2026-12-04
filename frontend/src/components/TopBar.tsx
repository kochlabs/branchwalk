import { ActionIcon, Badge, Group, Kbd, Select, Tooltip, UnstyledButton, useMantineColorScheme } from '@mantine/core';
import { palette } from './CommandPalette';
import { IconBell, IconMoon, IconSearch, IconServerCog, IconStack2, IconSun } from '@tabler/icons-react';
import { api } from '../api';
import { TRAPS_TAB, useApp } from '../store';

const noDrag = { '--wails-draggable': 'no-drag' } as React.CSSProperties;
const isMac = navigator.userAgent.includes('Mac');

export function TopBar() {
  const settings = useApp((s) => s.settings);
  const status = useApp((s) => s.status);
  const { colorScheme, setColorScheme } = useMantineColorScheme();
  const agents = settings?.agents ?? [];
  const active = useApp((s) => s.activeAgent());

  const cycleTheme = () => {
    const next = colorScheme === 'dark' ? 'light' : 'dark';
    setColorScheme(next);
    api.setTheme(next);
  };

  return (
    <Group
      // 51px: centres the toolbar on the macOS window buttons (their centre is ~25.5px down).
      h={51} gap="sm" wrap="nowrap"
      style={{
        '--wails-draggable': 'drag',
        paddingLeft: isMac ? 84 : 12,
        paddingRight: 12,
        borderBottom: '1px solid var(--mantine-color-default-border)',
        background: 'light-dark(var(--mantine-color-gray-0), var(--mantine-color-dark-8))',
      } as React.CSSProperties}
    >
      {/* No app name here: macOS shows none in a unified toolbar, and Windows/Linux have it in the native title bar. */}
      <UnstyledButton onClick={() => palette.open()} style={{
        ...noDrag, flex: 1, maxWidth: 520, marginInline: 'auto', height: 30, borderRadius: 8, padding: '0 10px',
        border: '1px solid var(--mantine-color-default-border)', background: 'var(--mantine-color-body)',
        display: 'flex', alignItems: 'center', gap: 8, color: 'var(--mantine-color-dimmed)', fontSize: 13,
      }}>
        <IconSearch size={15} />
        <span style={{ flex: 1 }}>Jump to object, OID or command</span>
        <Kbd size="xs">⌘K</Kbd>
      </UnstyledButton>

      <Group gap={6} wrap="nowrap" style={noDrag}>
        <Select
          size="xs" w={220} placeholder="No agent"
          data={agents.map((a) => ({ value: a.id, label: `${a.name} — ${a.host}` }))}
          value={active?.id ?? null}
          onChange={(v) => v && useApp.getState().setActiveAgent(v)}
          allowDeselect={false}
          leftSection={<Badge size="xs" variant="light" px={4}>{active ? `v${active.version}` : '—'}</Badge>}
          leftSectionWidth={42}
          comboboxProps={{ width: 300, position: 'bottom-end' }}
        />
        <Tooltip label="Agents">
          <ActionIcon variant="default" size="md" onClick={() => useApp.getState().openAgents(true)}><IconServerCog size={16} /></ActionIcon>
        </Tooltip>
        <Tooltip label={status?.trapRunning ? `Trap receiver on ${status.trapAddress}` : 'Trap receiver off'}>
          <ActionIcon variant="default" size="md" onClick={() => useApp.getState().setActiveTab(TRAPS_TAB)}>
            <IconBell size={16} color={status?.trapRunning ? 'var(--mantine-color-teal-5)' : undefined} />
          </ActionIcon>
        </Tooltip>
        <Tooltip label="MIB modules">
          <ActionIcon variant="default" size="md" onClick={() => useApp.getState().openMibs(true)}><IconStack2 size={16} /></ActionIcon>
        </Tooltip>
        <Tooltip label="Toggle theme">
          <ActionIcon variant="default" size="md" onClick={cycleTheme}>
            {colorScheme === 'dark' ? <IconSun size={16} /> : <IconMoon size={16} />}
          </ActionIcon>
        </Tooltip>
      </Group>
    </Group>
  );
}

export function StatusBar() {
  const status = useApp((s) => s.status);
  const progress = useApp((s) => s.loadProgress);
  const active = useApp((s) => s.activeAgent());
  const st = status?.stats;
  return (
    <Group h={24} px="sm" gap="md" wrap="nowrap" style={{
      borderTop: '1px solid var(--mantine-color-default-border)', fontSize: 11.5, color: 'var(--mantine-color-dimmed)',
      background: 'light-dark(var(--mantine-color-gray-0), var(--mantine-color-dark-8))',
    }}>
      <UnstyledButton fz="inherit" c="inherit" onClick={() => useApp.getState().openMibs(true)}>
        {status?.loading
          ? `Loading MIBs… ${progress ? `${progress.done}/${progress.total}` : ''}`
          : st ? <>
            {st.loaded} modules · {st.nodes.toLocaleString()} objects
            {st.failed > 0 && <span style={{ color: 'var(--mantine-color-red-6)' }}> · {st.failed} failed</span>}
          </> : null}
      </UnstyledButton>
      <div style={{ flex: 1 }} />
      {active && <span>{active.name} · {active.host}:{active.port} · SNMP{active.version === '3' ? `v3 ${active.user ?? ''} ${active.secLevel ?? ''}` : `v${active.version}`}</span>}
      {status?.trapRunning && <span style={{ color: 'var(--mantine-color-teal-6)' }}>● traps {status.trapAddress}</span>}
    </Group>
  );
}
