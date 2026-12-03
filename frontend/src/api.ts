// Typed facade over the generated Wails bindings.
import * as App from '../wailsjs/go/main/App';
import { EventsOn } from '../wailsjs/runtime/runtime';
import type {
  Agent, ModuleInfo, NodeDetail, NodeSummary, OpResult, SearchHit, Settings, Status, TrapConfig, Bookmark,
} from './types';

const cast = <T,>(p: Promise<unknown>) => p as Promise<T>;

export const api = {
  status: () => cast<Status>(App.GetStatus()),
  settings: () => cast<Settings>(App.GetSettings()),
  children: (oid: string) => cast<NodeSummary[] | null>(App.Children(oid)).then((r) => r ?? []),
  detail: (oid: string) => cast<NodeDetail>(App.Detail(oid)),
  search: (q: string, limit = 200) => cast<SearchHit[] | null>(App.Search(q, limit)).then((r) => r ?? []),
  lookup: (q: string) => App.Lookup(q),
  modules: () => cast<ModuleInfo[] | null>(App.Modules()).then((r) => r ?? []),
  reloadMibs: () => App.ReloadMibs(),
  addMibDir: () => App.AddMibDir(),
  removeMibDir: (d: string) => App.RemoveMibDir(d),
  importMibFiles: () => cast<string[] | null>(App.ImportMibFiles()).then((r) => r ?? []),
  openUserMibDir: () => App.OpenUserMibDir(),

  saveAgent: (a: Agent) => cast<Agent>(App.SaveAgent(a as never)),
  deleteAgent: (id: string) => App.DeleteAgent(id),
  setActiveAgent: (id: string) => App.SetActiveAgent(id),
  setTheme: (t: string) => App.SetTheme(t),
  setBookmarks: (b: Bookmark[]) => App.SetBookmarks(b as never),

  get: (agent: string, oids: string[]) => cast<OpResult>(App.Get(agent, oids)),
  getNext: (agent: string, oids: string[]) => cast<OpResult>(App.GetNext(agent, oids)),
  getBulk: (agent: string, oids: string[], nonRep: number, maxRep: number) =>
    cast<OpResult>(App.GetBulk(agent, oids, nonRep, maxRep)),
  set: (agent: string, oid: string, type: string, value: string) => cast<OpResult>(App.Set(agent, oid, type, value)),
  startWalk: (agent: string, oid: string) => App.StartWalk(agent, oid),
  startTable: (agent: string, oid: string) => App.StartTable(agent, oid),
  cancelOp: (id: string) => App.CancelOp(id),

  startTraps: (cfg: TrapConfig) => App.StartTraps(cfg as never),
  stopTraps: () => App.StopTraps(),

  saveTextFile: (name: string, content: string) => App.SaveTextFile(name, content),
};

export function on<T>(event: string, cb: (data: T) => void): () => void {
  return EventsOn(event, cb as (...args: unknown[]) => void);
}

export function errMsg(e: unknown): string {
  if (typeof e === 'string') return e;
  if (e instanceof Error) return e.message;
  return String(e);
}
