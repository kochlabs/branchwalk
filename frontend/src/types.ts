// Mirrors the JSON produced by the Go backend (app.go, internal/*).

export type NodeKind =
  | 'node' | 'scalar' | 'table' | 'row' | 'column'
  | 'notification' | 'group' | 'compliance' | 'capabilities';

export interface NodeSummary {
  oid: string;
  name: string;
  module: string;
  kind: NodeKind;
  access?: string;
  status?: string;
  syntax?: string;
  hasChildren: boolean;
}

export interface TypeInfo {
  name: string;
  module?: string;
  baseType: string;
  displayHint?: string;
  description?: string;
  enums?: { name: string; value: number }[];
  ranges?: { min: number; max: number }[];
  chain?: string[];
}

export interface NodeDetail extends NodeSummary {
  description?: string;
  reference?: string;
  units?: string;
  type?: TypeInfo;
  index?: NodeSummary[];
  augments?: NodeSummary;
  implied?: boolean;
  columns?: NodeSummary[];
  objects?: NodeSummary[];
  path: NodeSummary[];
  modulePath?: string;
  tableOid?: string;
}

export interface SearchHit extends NodeSummary {
  matched?: number[];
  snippet?: string;
}

export interface ModuleInfo {
  name: string;
  path: string;
  bundled: boolean;
  loaded: boolean;
  error?: string;
  shadowed?: string;
  organization?: string;
  description?: string;
  lastUpdated?: string;
  nodeCount: number;
}

export interface LoadStats {
  modules: number;
  loaded: number;
  failed: number;
  nodes: number;
  durationMs: number;
}

export interface Status {
  loading: boolean;
  stats: LoadStats;
  userMibDir: string;
  configDir: string;
  trapRunning: boolean;
  trapAddress: string;
}

export type SnmpVersion = '1' | '2c' | '3';

export interface Agent {
  id: string;
  name: string;
  host: string;
  port: number;
  version: SnmpVersion;
  community?: string;
  writeCommunity?: string;
  timeoutMs: number;
  retries: number;
  maxRepetitions: number;
  user?: string;
  secLevel?: 'noAuthNoPriv' | 'authNoPriv' | 'authPriv';
  authProto?: string;
  authPass?: string;
  privProto?: string;
  privPass?: string;
  contextName?: string;
  contextEngineId?: string;
}

export interface TrapConfig {
  address: string;
  user?: string;
  secLevel?: string;
  authProto?: string;
  authPass?: string;
  privProto?: string;
  privPass?: string;
}

export interface Bookmark {
  oid: string;
  label: string;
}

export interface Settings {
  agents: Agent[];
  activeAgentId: string;
  mibDirs: string[] | null;
  trap: TrapConfig;
  bookmarks: Bookmark[] | null;
  theme: 'auto' | 'light' | 'dark';
  secretsInFile: boolean;
}

export interface Row {
  oid: string;
  type: string;
  value: string;
  hex?: string;
  name?: string;
  module?: string;
  kind?: string;
  nodeOid?: string;
  instance?: string;
  indexValues?: string[];
  syntax?: string;
  display?: string;
  units?: string;
}

export interface OpResult {
  rows: Row[] | null;
  ms: number;
}

export interface OpDone {
  id: string;
  count: number;
  ms: number;
  error?: string;
}

export interface Cell {
  value: string;
  display?: string;
  type: string;
  hex?: string;
}

export interface TableRow {
  instance: string;
  indexValues: string[] | null;
  cells: Record<string, Cell>;
}

export interface Table {
  oid: string;
  name: string;
  module: string;
  columns: NodeSummary[] | null;
  index: NodeSummary[] | null;
  rows: TableRow[] | null;
}

export interface TrapEvent {
  id: number;
  time: string;
  source: string;
  version: string;
  community?: string;
  user?: string;
  inform: boolean;
  trapOid: string;
  uptime?: string;
  name: string;
  module: string;
  description?: string;
  rows: Row[] | null;
}
