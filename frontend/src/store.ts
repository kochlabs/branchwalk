import { create } from 'zustand';
import { notifications } from '@mantine/notifications';
import { api, errMsg, on } from './api';
import type {
  Agent, NodeSummary, OpDone, Row, Settings, Status, Table, TrapEvent,
} from './types';

export type TabKind = 'rows' | 'table';

export interface ResultTab {
  id: string;
  kind: TabKind;
  op: string; // Get, GetNext, Walk, Table, Set, Bulk
  title: string;
  target: string;
  agentName: string;
  state: 'running' | 'done' | 'error' | 'cancelled';
  // rows is mutated in place while a walk streams; `version` signals change.
  rows: Row[];
  version: number;
  table?: Table;
  progress?: number;
  error?: string;
  ms?: number;
  opId?: string;
  startedAt: number;
}

export const TRAPS_TAB = 'traps';
const MAX_TABS = 12;
const MAX_TRAPS = 5000;

interface State {
  status: Status | null;
  settings: Settings | null;
  loadProgress: { done: number; total: number } | null;

  children: Record<string, NodeSummary[]>;
  expanded: Record<string, boolean>;
  selected: string | null;
  revealSeq: number; // bumps when the tree should scroll to `selected`

  tabs: ResultTab[];
  activeTab: string;
  traps: TrapEvent[];
  trapsUnseen: number;

  agentModal: boolean;
  mibModal: boolean;
  setModal: { oid: string } | null;
}

interface Actions {
  init: () => Promise<void>;
  refreshStatus: () => Promise<void>;
  refreshSettings: () => Promise<void>;
  activeAgent: () => Agent | undefined;
  setActiveAgent: (id: string) => Promise<void>;

  loadChildren: (oid: string) => Promise<NodeSummary[]>;
  toggle: (oid: string, open?: boolean) => Promise<void>;
  select: (oid: string | null) => void;
  reveal: (oidOrName: string) => Promise<boolean>;

  runGet: (oids: string[], op?: 'Get' | 'GetNext') => Promise<void>;
  runBulk: (oids: string[], nonRep: number, maxRep: number) => Promise<void>;
  runWalk: (oid: string, label?: string) => Promise<void>;
  runTable: (oid: string, label?: string) => Promise<void>;
  runSet: (oid: string, type: string, value: string) => Promise<boolean>;
  cancel: (tabId: string) => void;
  closeTab: (tabId: string) => void;
  setActiveTab: (id: string) => void;
  clearTraps: () => void;

  openAgents: (open: boolean) => void;
  openMibs: (open: boolean) => void;
  openSet: (oid: string | null) => void;
}

let seq = 0;
const newTabId = () => `t${++seq}`;

export const useApp = create<State & Actions>((set, get) => {
  const addTab = (t: Omit<ResultTab, 'id' | 'version' | 'startedAt'>): ResultTab => {
    const tab: ResultTab = { ...t, id: newTabId(), version: 0, startedAt: Date.now() };
    set((s) => {
      let tabs = [...s.tabs, tab];
      // Drop the oldest finished tabs past the cap.
      while (tabs.length > MAX_TABS) {
        const i = tabs.findIndex((x) => x.state !== 'running');
        if (i < 0) break;
        tabs.splice(i, 1);
      }
      return { tabs, activeTab: tab.id };
    });
    return tab;
  };
  const patchTab = (id: string, patch: Partial<ResultTab>) =>
    set((s) => ({ tabs: s.tabs.map((t) => (t.id === id ? { ...t, ...patch } : t)) }));
  const tabByOp = (opId: string) => get().tabs.find((t) => t.opId === opId);

  const requireAgent = () => {
    const a = get().activeAgent();
    if (!a) {
      notifications.show({ color: 'yellow', title: 'No agent', message: 'Add an agent first.' });
      set({ agentModal: true });
    }
    return a;
  };

  let wired = false;
  const wire = () => {
    if (wired) return;
    wired = true;
    on<{ done: number; total: number }>('mibs:progress', (p) => set({ loadProgress: p }));
    on('mibs:loading', () => set((s) => ({ status: s.status ? { ...s.status, loading: true } : s.status })));
    on('mibs:loaded', async () => {
      set({ loadProgress: null, children: {}, expanded: {} });
      await get().refreshStatus();
      await get().loadChildren('');
      const sel = get().selected;
      // Keep the user's place across reloads.
      await get().toggle('1', true);
      if (sel) await get().reveal(sel);
    });
    on<string[]>('mibs:imported', (mods) =>
      notifications.show({ color: 'teal', title: 'MIBs imported', message: `${mods.join(', ')}. Reloading…` }));
    on<string>('mibs:import-error', (e) => notifications.show({ color: 'red', title: 'Import failed', message: e }));

    on<{ id: string; rows: Row[] }>('walk:rows', ({ id, rows }) => {
      const t = tabByOp(id);
      if (!t) return;
      t.rows.push(...rows);
      patchTab(t.id, { version: t.version + 1, progress: t.rows.length });
    });
    on<OpDone>('walk:done', (d) => {
      const t = tabByOp(d.id);
      if (!t) return;
      const cancelled = d.error?.includes('context canceled');
      patchTab(t.id, {
        state: cancelled ? 'cancelled' : d.error ? 'error' : 'done',
        error: cancelled ? undefined : d.error, ms: d.ms, version: t.version + 1,
      });
    });
    on<{ id: string; count: number }>('table:progress', ({ id, count }) => {
      const t = tabByOp(id);
      if (t) patchTab(t.id, { progress: count });
    });
    on<OpDone & { table?: Table }>('table:done', (d) => {
      const t = tabByOp(d.id);
      if (!t) return;
      const cancelled = d.error?.includes('context canceled');
      patchTab(t.id, {
        state: cancelled ? 'cancelled' : d.error ? 'error' : 'done',
        error: cancelled ? undefined : d.error, ms: d.ms, table: d.table, version: t.version + 1,
      });
    });
    on<TrapEvent>('trap', (ev) =>
      set((s) => ({
        traps: [ev, ...s.traps].slice(0, MAX_TRAPS),
        trapsUnseen: s.activeTab === TRAPS_TAB ? 0 : s.trapsUnseen + 1,
      })));
    on<string>('trap:error', (e) => {
      notifications.show({ color: 'red', title: 'Trap receiver stopped', message: e });
      get().refreshStatus();
    });
  };

  return {
    status: null,
    settings: null,
    loadProgress: null,
    children: {},
    expanded: {},
    selected: null,
    revealSeq: 0,
    tabs: [],
    activeTab: TRAPS_TAB,
    traps: [],
    trapsUnseen: 0,
    agentModal: false,
    mibModal: false,
    setModal: null,

    init: async () => {
      wire();
      await Promise.all([get().refreshStatus(), get().refreshSettings()]);
      if (!get().status?.loading) {
        await get().loadChildren('');
        await get().toggle('1', true);
      }
    },
    refreshStatus: async () => set({ status: await api.status() }),
    refreshSettings: async () => set({ settings: await api.settings() }),
    activeAgent: () => {
      const s = get().settings;
      return s?.agents?.find((a) => a.id === s.activeAgentId) ?? s?.agents?.[0];
    },
    setActiveAgent: async (id) => {
      await api.setActiveAgent(id);
      set((s) => ({ settings: s.settings ? { ...s.settings, activeAgentId: id } : s.settings }));
    },

    loadChildren: async (oid) => {
      const cached = get().children[oid];
      if (cached) return cached;
      const kids = await api.children(oid);
      set((s) => ({ children: { ...s.children, [oid]: kids } }));
      return kids;
    },
    toggle: async (oid, open) => {
      const isOpen = !!get().expanded[oid];
      const next = open ?? !isOpen;
      if (next) await get().loadChildren(oid);
      set((s) => ({ expanded: { ...s.expanded, [oid]: next } }));
    },
    select: (oid) => set({ selected: oid }),
    reveal: async (q) => {
      const oid = /^[\d.]+$/.test(q) ? q.replace(/^\./, '') : await api.lookup(q);
      if (!oid) return false;
      let detail;
      try {
        detail = await api.detail(oid);
      } catch {
        // Instance OID (e.g. ifDescr.3): reveal its object instead.
        const parts = oid.split('.');
        for (let n = parts.length - 1; n > 0 && !detail; n--) {
          try { detail = await api.detail(parts.slice(0, n).join('.')); } catch { /* keep trimming */ }
        }
      }
      if (!detail) return false;
      const ancestors = detail.path.slice(0, -1);
      await Promise.all(ancestors.map((p) => get().loadChildren(p.oid)));
      set((s) => {
        const expanded = { ...s.expanded };
        ancestors.forEach((p) => { expanded[p.oid] = true; });
        return { expanded, selected: detail!.oid, revealSeq: s.revealSeq + 1 };
      });
      return true;
    },

    runGet: async (oids, op = 'Get') => {
      const agent = requireAgent();
      if (!agent) return;
      const tab = addTab({
        kind: 'rows', op, title: `${op} ${oids.join(', ')}`, target: oids.join(', '),
        agentName: agent.name, state: 'running', rows: [],
      });
      try {
        const r = op === 'Get' ? await api.get(agent.id, oids) : await api.getNext(agent.id, oids);
        tab.rows.push(...(r.rows ?? []));
        patchTab(tab.id, { state: 'done', ms: r.ms, version: 1 });
      } catch (e) {
        patchTab(tab.id, { state: 'error', error: errMsg(e) });
      }
    },
    runBulk: async (oids, nonRep, maxRep) => {
      const agent = requireAgent();
      if (!agent) return;
      const tab = addTab({
        kind: 'rows', op: 'GetBulk', title: `GetBulk ${oids.join(', ')}`, target: oids.join(', '),
        agentName: agent.name, state: 'running', rows: [],
      });
      try {
        const r = await api.getBulk(agent.id, oids, nonRep, maxRep);
        tab.rows.push(...(r.rows ?? []));
        patchTab(tab.id, { state: 'done', ms: r.ms, version: 1 });
      } catch (e) {
        patchTab(tab.id, { state: 'error', error: errMsg(e) });
      }
    },
    runWalk: async (oid, label) => {
      const agent = requireAgent();
      if (!agent) return;
      const tab = addTab({
        kind: 'rows', op: 'Walk', title: `Walk ${label ?? oid}`, target: oid,
        agentName: agent.name, state: 'running', rows: [],
      });
      try {
        const opId = await api.startWalk(agent.id, oid);
        patchTab(tab.id, { opId });
      } catch (e) {
        patchTab(tab.id, { state: 'error', error: errMsg(e) });
      }
    },
    runTable: async (oid, label) => {
      const agent = requireAgent();
      if (!agent) return;
      const tab = addTab({
        kind: 'table', op: 'Table', title: label ?? oid, target: oid,
        agentName: agent.name, state: 'running', rows: [],
      });
      try {
        const opId = await api.startTable(agent.id, oid);
        patchTab(tab.id, { opId });
      } catch (e) {
        patchTab(tab.id, { state: 'error', error: errMsg(e) });
      }
    },
    runSet: async (oid, type, value) => {
      const agent = requireAgent();
      if (!agent) return false;
      try {
        const r = await api.set(agent.id, oid, type, value);
        const tab = addTab({
          kind: 'rows', op: 'Set', title: `Set ${oid}`, target: oid,
          agentName: agent.name, state: 'done', rows: r.rows ?? [], ms: r.ms,
        });
        patchTab(tab.id, { version: 1 });
        notifications.show({ color: 'teal', title: 'Set succeeded', message: `${oid} = ${value}` });
        return true;
      } catch (e) {
        notifications.show({ color: 'red', title: 'Set failed', message: errMsg(e) });
        return false;
      }
    },
    cancel: (tabId) => {
      const t = get().tabs.find((x) => x.id === tabId);
      if (t?.opId && t.state === 'running') api.cancelOp(t.opId);
    },
    closeTab: (tabId) => {
      get().cancel(tabId);
      set((s) => {
        const i = s.tabs.findIndex((t) => t.id === tabId);
        const tabs = s.tabs.filter((t) => t.id !== tabId);
        let activeTab = s.activeTab;
        if (activeTab === tabId) activeTab = tabs[Math.min(i, tabs.length - 1)]?.id ?? TRAPS_TAB;
        return { tabs, activeTab };
      });
    },
    setActiveTab: (id) => set((s) => ({ activeTab: id, trapsUnseen: id === TRAPS_TAB ? 0 : s.trapsUnseen })),
    clearTraps: () => set({ traps: [], trapsUnseen: 0 }),

    openAgents: (open) => set({ agentModal: open }),
    openMibs: (open) => set({ mibModal: open }),
    openSet: (oid) => set({ setModal: oid ? { oid } : null }),
  };
});
