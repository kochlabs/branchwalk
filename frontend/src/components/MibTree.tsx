import { useEffect, useMemo, useRef, useState, type KeyboardEvent } from 'react';
import { useVirtualizer } from '@tanstack/react-virtual';
import { ActionIcon, Box, CloseButton, Group, Kbd, Loader, Text, TextInput, Tooltip } from '@mantine/core';
import { useDebouncedValue, useHotkeys } from '@mantine/hooks';
import { IconChevronRight, IconSearch, IconFoldUp } from '@tabler/icons-react';
import { useApp } from '../store';
import { api } from '../api';
import { defaultAction } from '../actions';
import { showMenu } from '../contextMenu';
import { nodeMenu } from '../menus';
import type { NodeSummary, SearchHit } from '../types';
import { AccessBadge, KindIcon } from './KindIcon';
import classes from './MibTree.module.css';

interface FlatRow {
  node: NodeSummary;
  depth: number;
}

const ROW_H = 26;

export function MibTree() {
  const [query, setQuery] = useState('');
  const [debounced] = useDebouncedValue(query, 120);
  const inputRef = useRef<HTMLInputElement>(null);
  useHotkeys([['mod+F', () => inputRef.current?.focus()]]);

  return (
    <div className={classes.root}>
      <Box p="xs" pb={6}>
        <TextInput
          ref={inputRef}
          size="sm"
          placeholder="Filter by name, OID or description"
          leftSection={<IconSearch size={15} />}
          rightSection={query ? <CloseButton size="sm" onClick={() => setQuery('')} /> : <Kbd size="xs">⌘F</Kbd>}
          rightSectionWidth={query ? undefined : 44}
          value={query}
          onChange={(e) => setQuery(e.currentTarget.value)}
          onKeyDown={(e) => {
            if (e.key === 'Escape') setQuery('');
            if (e.key === 'ArrowDown') {
              e.preventDefault();
              (document.querySelector(`.${classes.list}`) as HTMLElement | null)?.focus();
            }
          }}
          spellCheck={false}
          autoCorrect="off"
          autoCapitalize="off"
        />
      </Box>
      {debounced.trim() ? <SearchResults query={debounced.trim()} onPick={() => {}} /> : <Tree />}
    </div>
  );
}

function Tree() {
  const children = useApp((s) => s.children);
  const expanded = useApp((s) => s.expanded);
  const selected = useApp((s) => s.selected);
  const revealSeq = useApp((s) => s.revealSeq);
  const loading = useApp((s) => s.status?.loading);
  const { toggle, select } = useApp.getState();
  const parentRef = useRef<HTMLDivElement>(null);

  const rows = useMemo(() => {
    const out: FlatRow[] = [];
    const walk = (oid: string, depth: number) => {
      for (const n of children[oid] ?? []) {
        out.push({ node: n, depth });
        if (expanded[n.oid]) walk(n.oid, depth + 1);
      }
    };
    walk('', 0);
    return out;
  }, [children, expanded]);

  const virt = useVirtualizer({
    count: rows.length,
    getScrollElement: () => parentRef.current,
    estimateSize: () => ROW_H,
    overscan: 20,
  });

  const selIndex = rows.findIndex((r) => r.node.oid === selected);

  useEffect(() => {
    if (selIndex >= 0) virt.scrollToIndex(selIndex, { align: 'center' });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [revealSeq]);

  const move = (i: number) => {
    const r = rows[Math.max(0, Math.min(rows.length - 1, i))];
    if (!r) return;
    select(r.node.oid);
    virt.scrollToIndex(rows.indexOf(r), { align: 'auto' });
  };

  const onKey = (e: KeyboardEvent) => {
    const cur = rows[selIndex];
    switch (e.key) {
      case 'ArrowDown': e.preventDefault(); move(selIndex + 1); break;
      case 'ArrowUp': e.preventDefault(); move(selIndex - 1); break;
      case 'PageDown': e.preventDefault(); move(selIndex + 20); break;
      case 'PageUp': e.preventDefault(); move(selIndex - 20); break;
      case 'Home': e.preventDefault(); move(0); break;
      case 'End': e.preventDefault(); move(rows.length - 1); break;
      case 'ArrowRight':
        e.preventDefault();
        if (!cur) break;
        if (cur.node.hasChildren && !expanded[cur.node.oid]) toggle(cur.node.oid, true);
        else move(selIndex + 1);
        break;
      case 'ArrowLeft': {
        e.preventDefault();
        if (!cur) break;
        if (expanded[cur.node.oid]) { toggle(cur.node.oid, false); break; }
        for (let i = selIndex - 1; i >= 0; i--) {
          if (rows[i].depth < cur.depth) { move(i); break; }
        }
        break;
      }
      case 'Enter':
        if (cur) { e.preventDefault(); defaultAction(cur.node); }
        break;
      case ' ':
        if (cur?.node.hasChildren) { e.preventDefault(); toggle(cur.node.oid); }
        break;
    }
  };

  if (loading && rows.length === 0) {
    return <Group justify="center" p="xl"><Loader size="sm" /><Text size="sm" c="dimmed">Loading MIBs…</Text></Group>;
  }

  return (
    <div ref={parentRef} className={classes.list} tabIndex={0} onKeyDown={onKey}>
      <div style={{ height: virt.getTotalSize(), position: 'relative' }}>
        {virt.getVirtualItems().map((vi) => {
          const { node, depth } = rows[vi.index];
          const isOpen = !!expanded[node.oid];
          const sub = node.oid.slice(node.oid.lastIndexOf('.') + 1);
          return (
            <div
              key={node.oid}
              className={classes.row}
              data-selected={node.oid === selected || undefined}
              data-status={node.status === 'deprecated' || node.status === 'obsolete' ? node.status : undefined}
              style={{ transform: `translateY(${vi.start}px)`, height: ROW_H, paddingLeft: 6 + depth * 14 }}
              onClick={() => select(node.oid)}
              onDoubleClick={() => (node.hasChildren && node.kind === 'node' ? toggle(node.oid) : defaultAction(node))}
              onContextMenu={(e) => { select(node.oid); showMenu(nodeMenu(node, { hints: true, inTree: true }), e); }}
              title={`${node.module}::${node.name}  ${node.oid}`}
            >
              <span
                className={classes.chevron}
                data-open={isOpen || undefined}
                style={{ visibility: node.hasChildren ? 'visible' : 'hidden' }}
                onClick={(e) => { e.stopPropagation(); toggle(node.oid); }}
              >
                <IconChevronRight size={14} />
              </span>
              <KindIcon kind={node.kind} open={isOpen} />
              <span className={classes.name}>{node.name}</span>
              <span className={classes.sub}>({sub})</span>
              <span style={{ flex: 1 }} />
              <AccessBadge access={node.access} />
            </div>
          );
        })}
      </div>
    </div>
  );
}

export function CollapseAllButton() {
  return (
    <Tooltip label="Collapse all">
      <ActionIcon variant="subtle" color="gray" size="sm" onClick={() => useApp.setState({ expanded: { 1: true } })}>
        <IconFoldUp size={16} />
      </ActionIcon>
    </Tooltip>
  );
}

function SearchResults({ query, onPick }: { query: string; onPick: () => void }) {
  const [hits, setHits] = useState<SearchHit[] | null>(null);
  const [active, setActive] = useState(0);
  const parentRef = useRef<HTMLDivElement>(null);
  const { reveal } = useApp.getState();

  useEffect(() => {
    let live = true;
    api.search(query, 300).then((h) => { if (live) { setHits(h); setActive(0); } });
    return () => { live = false; };
  }, [query]);

  const virt = useVirtualizer({
    count: hits?.length ?? 0,
    getScrollElement: () => parentRef.current,
    estimateSize: (i) => (hits?.[i]?.snippet ? 52 : 38),
    overscan: 10,
  });

  const pick = (h: SearchHit) => { reveal(h.oid); onPick(); };

  const onKey = (e: KeyboardEvent) => {
    if (!hits?.length) return;
    if (e.key === 'ArrowDown') { e.preventDefault(); const i = Math.min(hits.length - 1, active + 1); setActive(i); reveal(hits[i].oid); virt.scrollToIndex(i); }
    if (e.key === 'ArrowUp') { e.preventDefault(); const i = Math.max(0, active - 1); setActive(i); reveal(hits[i].oid); virt.scrollToIndex(i); }
    if (e.key === 'Enter') { e.preventDefault(); defaultAction(hits[active]); }
  };

  if (!hits) return <Group justify="center" p="md"><Loader size="xs" /></Group>;
  if (!hits.length) return <Text size="sm" c="dimmed" ta="center" p="md">No objects match “{query}”.</Text>;

  return (
    <div ref={parentRef} className={classes.list} tabIndex={0} onKeyDown={onKey}>
      <div style={{ height: virt.getTotalSize(), position: 'relative' }}>
        {virt.getVirtualItems().map((vi) => {
          const h = hits[vi.index];
          return (
            <div
              key={`${h.oid}|${h.name}`}
              ref={virt.measureElement}
              data-index={vi.index}
              className={classes.hit}
              data-selected={vi.index === active || undefined}
              style={{ transform: `translateY(${vi.start}px)` }}
              onClick={() => { setActive(vi.index); pick(h); }}
              onDoubleClick={() => defaultAction(h)}
              onContextMenu={(e) => { setActive(vi.index); showMenu(nodeMenu(h), e); }}
            >
              <Group gap={6} wrap="nowrap">
                <KindIcon kind={h.kind} />
                <span className={classes.name}><Marked text={h.name} idx={h.matched} /></span>
                <span style={{ flex: 1 }} />
                <Text span size="xs" c="dimmed" truncate>{h.module}</Text>
              </Group>
              <Text size="xs" c="dimmed" ff="monospace" pl={22} truncate>{h.oid}</Text>
              {h.snippet && <Text size="xs" c="dimmed" pl={22} lineClamp={1} fs="italic">{h.snippet}</Text>}
            </div>
          );
        })}
      </div>
    </div>
  );
}

function Marked({ text, idx }: { text: string; idx?: number[] }) {
  if (!idx?.length) return <>{text}</>;
  const set = new Set(idx);
  return (
    <>
      {[...text].map((c, i) => (set.has(i) ? <mark key={i} className={classes.mark}>{c}</mark> : <span key={i}>{c}</span>))}
    </>
  );
}
