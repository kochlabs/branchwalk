import { useEffect, useState, type ReactNode } from 'react';
import {
  ActionIcon, Anchor, Badge, Box, Breadcrumbs, Button, Code, CopyButton, Divider, Group, Kbd, Menu,
  ScrollArea, Stack, Table, Text, TextInput, Title, Tooltip,
} from '@mantine/core';
import { useHotkeys } from '@mantine/hooks';
import {
  IconArrowRight, IconCheck, IconChevronDown, IconCopy, IconPencil, IconPlayerPlay, IconStar,
  IconStarFilled, IconTable, IconTopologyStar3,
} from '@tabler/icons-react';
import { api, errMsg } from '../api';
import { useApp } from '../store';
import { toggleBookmark as toggleBm } from '../actions';
import { showMenu } from '../contextMenu';
import { nodeMenu } from '../menus';
import type { Bookmark, NodeDetail, NodeSummary } from '../types';
import { isWritable, KindIcon, kindColor, kindLabel } from './KindIcon';

const NO_BOOKMARKS: Bookmark[] = [];

export function NodeDetails() {
  const selected = useApp((s) => s.selected);
  const [d, setD] = useState<NodeDetail | null>(null);
  const [err, setErr] = useState<string | null>(null);

  useEffect(() => {
    if (!selected) { setD(null); return; }
    let live = true;
    api.detail(selected).then((x) => { if (live) { setD(x); setErr(null); } }, (e) => live && setErr(errMsg(e)));
    return () => { live = false; };
  }, [selected]);

  if (err) return <Text c="red" p="md">{err}</Text>;
  if (!d) return <Empty />;
  return <Detail d={d} />;
}

function Empty() {
  return (
    <Stack align="center" justify="center" h="100%" gap="xs" c="dimmed">
      <IconTopologyStar3 size={48} stroke={1} />
      <Text size="sm">Pick an object in the tree, or press <Kbd>⌘K</Kbd> to jump to one.</Text>
      <Text size="xs">Drop MIB files anywhere in the window to import them.</Text>
    </Stack>
  );
}

function Detail({ d }: { d: NodeDetail }) {
  const { reveal, runGet, runWalk, runTable, openSet } = useApp.getState();
  const bookmarks = useApp((s) => s.settings?.bookmarks) ?? NO_BOOKMARKS;
  const isScalar = d.kind === 'scalar';
  const isTable = !!d.tableOid;
  const [target, setTarget] = useState(isScalar ? `${d.oid}.0` : d.oid);
  useEffect(() => setTarget(isScalar ? `${d.oid}.0` : d.oid), [d.oid, isScalar]);

  const writable = isWritable(d.access);
  const bookmarked = bookmarks.some((b) => b.oid === d.oid);
  const toggleBookmark = () => toggleBm(d);

  useHotkeys([
    ['mod+G', () => runGet([target])],
    ['mod+shift+G', () => runGet([target], 'GetNext')],
    ['mod+shift+W', () => runWalk(d.oid, d.name)],
    ['mod+T', () => isTable && runTable(d.tableOid!, d.name)],
    ['mod+E', () => writable && openSet(isScalar ? `${d.oid}.0` : target)],
    ['mod+D', () => toggleBookmark()],
  ]);

  return (
    <Stack gap={0} h="100%">
      <Box px="lg" pt="md" pb="sm" style={{ borderBottom: '1px solid var(--mantine-color-default-border)' }}>
        <Breadcrumbs separator="›" separatorMargin={4} mb={6} style={{ flexWrap: 'wrap', rowGap: 2 }}>
          {d.path.slice(0, -1).map((p) => (
            <Anchor key={p.oid} size="xs" c="dimmed" onClick={() => reveal(p.oid)}>{p.name}</Anchor>
          ))}
        </Breadcrumbs>
        <Group gap="xs" wrap="nowrap" align="center">
          <KindIcon kind={d.kind} size={24} />
          <Title order={3} fw={600} style={{ wordBreak: 'break-all' }}
            onContextMenu={(e) => showMenu(nodeMenu(d, { hints: true }), e)}>{d.name}</Title>
          <Tooltip label={bookmarked ? 'Remove bookmark (⌘D)' : 'Bookmark (⌘D)'}>
            <ActionIcon variant="subtle" color={bookmarked ? 'yellow' : 'gray'} onClick={toggleBookmark}>
              {bookmarked ? <IconStarFilled size={18} /> : <IconStar size={18} />}
            </ActionIcon>
          </Tooltip>
        </Group>
        <Group gap={6} mt={6}>
          <Copyable value={`${d.module}::${d.name}`} mono />
          <Copyable value={d.oid} mono />
        </Group>
        <Group gap={6} mt="sm">
          <Badge variant="light" color="gray" leftSection={<KindIcon kind={d.kind} size={12} />}
            styles={{ label: { color: kindColor[d.kind] } }}>{kindLabel[d.kind]}</Badge>
          {d.syntax && <Badge variant="light" color="blue">{d.syntax}</Badge>}
          {d.access && <Badge variant="light" color={writable ? 'yellow' : 'gray'}>{d.access}</Badge>}
          {d.status && d.status !== 'current' && (
            <Badge variant="light" color={d.status === 'mandatory' ? 'gray' : 'red'}>{d.status}</Badge>
          )}
          {d.units && <Badge variant="outline" color="gray">{d.units}</Badge>}
        </Group>

        <Group gap="xs" mt="md" wrap="nowrap">
          <TextInput
            size="xs" ff="monospace" style={{ flex: 1 }} value={target}
            onChange={(e) => setTarget(e.currentTarget.value)}
            onKeyDown={(e) => { if (e.key === 'Enter') runGet([target]); }}
            spellCheck={false}
            aria-label="Target OID"
          />
          <Button.Group>
            <Tooltip label="Get (⌘G)">
              <Button size="xs" leftSection={<IconPlayerPlay size={14} />} onClick={() => runGet([target])}>Get</Button>
            </Tooltip>
            <Menu position="bottom-end" withinPortal>
              <Menu.Target>
                <Button size="xs" px={6}><IconChevronDown size={14} /></Button>
              </Menu.Target>
              <Menu.Dropdown>
                <Menu.Item rightSection={<Text size="xs" c="dimmed">⌘⇧G</Text>} onClick={() => runGet([target], 'GetNext')}>Get Next</Menu.Item>
                <Menu.Item onClick={() => useApp.getState().runBulk([target], 0, 25)}>Get Bulk (25)</Menu.Item>
              </Menu.Dropdown>
            </Menu>
          </Button.Group>
          <Tooltip label="Walk subtree (⌘⇧W)">
            <Button size="xs" variant="light" leftSection={<IconArrowRight size={14} />} onClick={() => runWalk(d.oid, d.name)}>Walk</Button>
          </Tooltip>
          {isTable && (
            <Tooltip label="Table view (⌘T)">
              <Button size="xs" variant="light" color="grape" leftSection={<IconTable size={14} />}
                onClick={() => runTable(d.tableOid!, d.name)}>Table</Button>
            </Tooltip>
          )}
          {writable && (
            <Tooltip label="Set value (⌘E)">
              <Button size="xs" variant="light" color="yellow" leftSection={<IconPencil size={14} />}
                onClick={() => openSet(isScalar ? `${d.oid}.0` : target)}>Set</Button>
            </Tooltip>
          )}
        </Group>
      </Box>

      <ScrollArea style={{ flex: 1 }} type="auto">
        <Stack gap="lg" px="lg" py="md">
          {d.description && (
            <Section title="Description">
              <Text size="sm" style={{ whiteSpace: 'pre-wrap', lineHeight: 1.55 }}>{dedent(d.description)}</Text>
            </Section>
          )}

          {d.type && (
            <Section title="Syntax">
              <KV rows={[
                ['Type', <Group gap={4} key="t">
                  {(d.type.chain ?? [d.type.name]).map((c, i, arr) => (
                    <Text key={c} size="sm" span ff="monospace">{c}{i < arr.length - 1 ? ' →' : ''}</Text>
                  ))}
                </Group>],
                ['Base type', d.type.baseType],
                d.type.displayHint ? ['Display hint', <Code key="h">{d.type.displayHint}</Code>] : null,
                d.type.ranges?.length ? ['Range', d.type.ranges.map((r) => (r.min === r.max ? `${r.min}` : `${r.min}..${r.max}`)).join(' | ')] : null,
                d.units ? ['Units', d.units] : null,
                d.type.module && d.type.name !== d.type.baseType ? ['Defined in', d.type.module] : null,
              ]} />
              {d.type.description && d.type.description !== d.description && (
                <Text size="xs" c="dimmed" mt="xs" style={{ whiteSpace: 'pre-wrap' }} lineClamp={6}>{dedent(d.type.description)}</Text>
              )}
            </Section>
          )}

          {!!d.type?.enums?.length && (
            <Section title={`Values (${d.type.enums.length})`}>
              <Table withRowBorders={false} verticalSpacing={2} fz="sm" maw={420}>
                <Table.Tbody>
                  {d.type.enums.map((e) => (
                    <Table.Tr key={e.value}>
                      <Table.Td w={60} ff="monospace" c="dimmed" ta="right">{e.value}</Table.Td>
                      <Table.Td ff="monospace">{e.name}</Table.Td>
                    </Table.Tr>
                  ))}
                </Table.Tbody>
              </Table>
            </Section>
          )}

          {!!d.index?.length && (
            <Section title={d.augments ? `Index (augments ${d.augments.name})` : `Index${d.implied ? ' (IMPLIED last)' : ''}`}>
              <NodeList nodes={d.index} />
            </Section>
          )}

          {!!d.columns?.length && (
            <Section title={`Columns (${d.columns.length})`}>
              <NodeList nodes={d.columns} showSyntax />
            </Section>
          )}

          {!!d.objects?.length && (
            <Section title={d.kind === 'notification' ? 'Objects' : `Members (${d.objects.length})`}>
              <NodeList nodes={d.objects} showSyntax />
            </Section>
          )}

          {d.kind === 'node' && d.hasChildren && <Contents oid={d.oid} />}

          {d.reference && (
            <Section title="Reference">
              <Text size="sm" c="dimmed" style={{ whiteSpace: 'pre-wrap' }}>{dedent(d.reference)}</Text>
            </Section>
          )}

          <Divider />
          <Text size="xs" c="dimmed">
            Defined in <b>{d.module}</b>
            {d.modulePath && <> · <span style={{ fontFamily: 'var(--mantine-font-family-monospace)' }}>{d.modulePath.replace(/^bundled:bundled\//, 'bundled/')}</span></>}
          </Text>
        </Stack>
      </ScrollArea>
    </Stack>
  );
}

function Contents({ oid }: { oid: string }) {
  const kids = useApp((s) => s.children[oid]);
  useEffect(() => { useApp.getState().loadChildren(oid); }, [oid]);
  if (!kids?.length) return null;
  return (
    <Section title={`Contents (${kids.length})`}>
      <NodeList nodes={kids} showSyntax />
    </Section>
  );
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div>
      <Text size="xs" fw={700} tt="uppercase" c="dimmed" mb={6} style={{ letterSpacing: 0.6 }}>{title}</Text>
      {children}
    </div>
  );
}

function KV({ rows }: { rows: ([string, ReactNode] | null)[] }) {
  return (
    <Table withRowBorders={false} verticalSpacing={3} fz="sm" layout="fixed">
      <Table.Tbody>
        {rows.filter(Boolean).map((r) => (
          <Table.Tr key={r![0]}>
            <Table.Td w={120} c="dimmed" style={{ verticalAlign: 'top' }}>{r![0]}</Table.Td>
            <Table.Td>{r![1]}</Table.Td>
          </Table.Tr>
        ))}
      </Table.Tbody>
    </Table>
  );
}

function NodeList({ nodes, showSyntax }: { nodes: NodeSummary[]; showSyntax?: boolean }) {
  const reveal = useApp.getState().reveal;
  return (
    <Stack gap={2}>
      {nodes.map((n) => (
        <Group key={n.oid + n.name} gap={6} wrap="nowrap" style={{ cursor: 'pointer' }} onClick={() => reveal(n.oid)}
          onContextMenu={(e) => showMenu(nodeMenu(n), e)}>
          <KindIcon kind={n.kind} size={14} />
          <Anchor size="sm" ff="monospace" underline="hover">{n.name}</Anchor>
          <Text size="xs" c="dimmed" ff="monospace">.{n.oid.slice(n.oid.lastIndexOf('.') + 1)}</Text>
          {showSyntax && n.syntax && <Text size="xs" c="dimmed">{n.syntax}</Text>}
          {showSyntax && n.access && <Text size="xs" c="dimmed">· {n.access}</Text>}
        </Group>
      ))}
    </Stack>
  );
}

function Copyable({ value, mono }: { value: string; mono?: boolean }) {
  return (
    <CopyButton value={value} timeout={1200}>
      {({ copied, copy }) => (
        <Tooltip label={copied ? 'Copied' : 'Copy'} withArrow>
          <Group
            gap={4} wrap="nowrap" onClick={copy}
            style={{ cursor: 'pointer', padding: '1px 6px', borderRadius: 4, background: 'var(--mantine-color-default-hover)' }}
          >
            <Text size="xs" ff={mono ? 'monospace' : undefined}>{value}</Text>
            {copied ? <IconCheck size={12} color="var(--mantine-color-teal-6)" /> : <IconCopy size={12} color="var(--mantine-color-dimmed)" />}
          </Group>
        </Tooltip>
      )}
    </CopyButton>
  );
}

/** MIB descriptions are indented by however the author felt; normalise. */
function dedent(s: string) {
  const lines = s.replace(/\t/g, '    ').split('\n');
  const indents = lines.slice(1).filter((l) => l.trim()).map((l) => l.match(/^ */)![0].length);
  const min = indents.length ? Math.min(...indents) : 0;
  return [lines[0].trim(), ...lines.slice(1).map((l) => l.slice(min).trimEnd())].join('\n').trim();
}
