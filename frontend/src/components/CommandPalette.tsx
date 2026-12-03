import { useEffect, useRef, useState } from 'react';
import { createSpotlight, Spotlight, type SpotlightActionData } from '@mantine/spotlight';
import { useMantineColorScheme } from '@mantine/core';
import {
  IconArrowRight, IconFileImport, IconPlayerPlay, IconSearch, IconServer, IconStack2, IconStarFilled,
  IconSunMoon, IconTable,
} from '@tabler/icons-react';
import { api } from '../api';
import { defaultAction } from '../actions';
import { useApp } from '../store';
import type { SearchHit } from '../types';
import { KindIcon } from './KindIcon';

const [paletteStore, palette] = createSpotlight();
export { palette };

function selectFirst() {
  const { listId } = paletteStore.getState();
  const list = listId ? document.getElementById(listId) : null;
  if (!list) return;
  list.querySelector('[data-selected]')?.removeAttribute('data-selected');
  list.querySelector('[data-action]')?.setAttribute('data-selected', 'true');
  paletteStore.updateState((st) => ({ ...st, selected: 0 }));
}

export function CommandPalette() {
  const [query, setQuery] = useState('');
  const [hits, setHits] = useState<SearchHit[]>([]);
  const settings = useApp((s) => s.settings);
  const { toggleColorScheme } = useMantineColorScheme();
  // Shift+Enter (or shift-click) on an object also runs its default action.
  const runIt = useRef(false);

  useEffect(() => {
    const q = query.trim();
    if (!q) { setHits([]); return; }
    let live = true;
    const t = setTimeout(() => api.search(q, 40).then((h) => live && setHits(h)), 60);
    return () => { live = false; clearTimeout(t); };
  }, [query]);

  // Mantine marks the selected item on the DOM node; when results arrive
  // above it the mark goes stale, so re-select the first item.
  useEffect(() => {
    const id = requestAnimationFrame(selectFirst);
    return () => cancelAnimationFrame(id);
  }, [hits]);

  const s = useApp.getState();
  const q = query.trim();
  const lq = q.toLowerCase();

  const commands: SpotlightActionData[] = [
    { id: 'agents', label: 'Manage agents…', leftSection: <IconServer size={18} />, onClick: () => s.openAgents(true) },
    { id: 'mibs', label: 'MIB modules…', description: 'Loaded modules, errors, search path', leftSection: <IconStack2 size={18} />, onClick: () => s.openMibs(true) },
    { id: 'import', label: 'Import MIB files…', leftSection: <IconFileImport size={18} />, onClick: () => api.importMibFiles() },
    { id: 'theme', label: 'Toggle light / dark', leftSection: <IconSunMoon size={18} />, onClick: () => toggleColorScheme() },
    ...(settings?.agents ?? []).map((a) => ({
      id: `agent:${a.id}`, label: `Use agent ${a.name}`, description: `${a.host}:${a.port} · v${a.version}`,
      leftSection: <IconServer size={18} />, onClick: () => s.setActiveAgent(a.id),
    })),
    ...(settings?.bookmarks ?? []).map((b) => ({
      id: `bm:${b.oid}`, label: b.label, description: `Bookmark · ${b.oid}`,
      leftSection: <IconStarFilled size={18} color="var(--mantine-color-yellow-5)" />, onClick: () => s.reveal(b.oid),
    })),
  ].filter((c) => !lq || c.label!.toLowerCase().includes(lq) || c.description?.toLowerCase().includes(lq));

  const quick: SpotlightActionData[] = q ? [
    { id: 'q:get', label: `Get ${q}`, leftSection: <IconPlayerPlay size={18} />, onClick: () => s.runGet([q]) },
    { id: 'q:walk', label: `Walk ${q}`, leftSection: <IconArrowRight size={18} />, onClick: () => s.runWalk(q) },
    { id: 'q:table', label: `Table view ${q}`, leftSection: <IconTable size={18} />, onClick: () => s.runTable(q) },
  ] : [];

  const objects: SpotlightActionData[] = hits.map((h) => ({
    id: `n:${h.oid}:${h.name}`,
    label: h.name,
    description: `${h.module} · ${h.oid}${h.snippet ? ` — ${h.snippet}` : ''}`,
    leftSection: <KindIcon kind={h.kind} size={18} />,
    onClick: (e) => {
      s.reveal(h.oid);
      if (runIt.current || e.shiftKey) defaultAction(h);
      runIt.current = false;
    },
  }));

  const actions = [
    ...(objects.length ? [{ group: 'Objects', actions: objects.slice(0, 12) }] : []),
    ...(quick.length ? [{ group: 'Run on agent', actions: quick }] : []),
    ...(commands.length ? [{ group: 'Commands', actions: commands }] : []),
  ];

  return (
    <Spotlight
      store={paletteStore}
      actions={actions}
      query={query}
      onQueryChange={setQuery}
      filter={(_, a) => a}
      nothingFound="Nothing found"
      shortcut={['mod + K', 'mod + P']}
      scrollable
      maxHeight={520}
      size={640}
      searchProps={{
        leftSection: <IconSearch size={18} />,
        placeholder: 'Jump to object, OID, or command… (⇧↵ runs the default action)',
        onKeyDown: (e) => { if (e.key === 'Enter') runIt.current = e.shiftKey; },
      }}
    />
  );
}
