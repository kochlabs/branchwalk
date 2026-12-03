export namespace main {
	
	export class Row {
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
	
	    static createFrom(source: any = {}) {
	        return new Row(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.oid = source["oid"];
	        this.type = source["type"];
	        this.value = source["value"];
	        this.hex = source["hex"];
	        this.name = source["name"];
	        this.module = source["module"];
	        this.kind = source["kind"];
	        this.nodeOid = source["nodeOid"];
	        this.instance = source["instance"];
	        this.indexValues = source["indexValues"];
	        this.syntax = source["syntax"];
	        this.display = source["display"];
	        this.units = source["units"];
	    }
	}
	export class OpResult {
	    rows: Row[];
	    ms: number;
	
	    static createFrom(source: any = {}) {
	        return new OpResult(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.rows = this.convertValues(source["rows"], Row);
	        this.ms = source["ms"];
	    }
	
		convertValues(a: any, classs: any, asMap: boolean = false): any {
		    if (!a) {
		        return a;
		    }
		    if (a.slice && a.map) {
		        return (a as any[]).map(elem => this.convertValues(elem, classs));
		    } else if ("object" === typeof a) {
		        if (asMap) {
		            for (const key of Object.keys(a)) {
		                a[key] = new classs(a[key]);
		            }
		            return a;
		        }
		        return new classs(a);
		    }
		    return a;
		}
	}
	
	export class Status {
	    loading: boolean;
	    stats: mib.LoadStats;
	    userMibDir: string;
	    configDir: string;
	    trapRunning: boolean;
	    trapAddress: string;
	
	    static createFrom(source: any = {}) {
	        return new Status(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.loading = source["loading"];
	        this.stats = this.convertValues(source["stats"], mib.LoadStats);
	        this.userMibDir = source["userMibDir"];
	        this.configDir = source["configDir"];
	        this.trapRunning = source["trapRunning"];
	        this.trapAddress = source["trapAddress"];
	    }
	
		convertValues(a: any, classs: any, asMap: boolean = false): any {
		    if (!a) {
		        return a;
		    }
		    if (a.slice && a.map) {
		        return (a as any[]).map(elem => this.convertValues(elem, classs));
		    } else if ("object" === typeof a) {
		        if (asMap) {
		            for (const key of Object.keys(a)) {
		                a[key] = new classs(a[key]);
		            }
		            return a;
		        }
		        return new classs(a);
		    }
		    return a;
		}
	}

}

export namespace mib {
	
	export class LoadStats {
	    modules: number;
	    loaded: number;
	    failed: number;
	    nodes: number;
	    durationMs: number;
	
	    static createFrom(source: any = {}) {
	        return new LoadStats(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.modules = source["modules"];
	        this.loaded = source["loaded"];
	        this.failed = source["failed"];
	        this.nodes = source["nodes"];
	        this.durationMs = source["durationMs"];
	    }
	}
	export class ModuleInfo {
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
	
	    static createFrom(source: any = {}) {
	        return new ModuleInfo(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.name = source["name"];
	        this.path = source["path"];
	        this.bundled = source["bundled"];
	        this.loaded = source["loaded"];
	        this.error = source["error"];
	        this.shadowed = source["shadowed"];
	        this.organization = source["organization"];
	        this.description = source["description"];
	        this.lastUpdated = source["lastUpdated"];
	        this.nodeCount = source["nodeCount"];
	    }
	}
	export class NamedNumber {
	    name: string;
	    value: number;
	
	    static createFrom(source: any = {}) {
	        return new NamedNumber(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.name = source["name"];
	        this.value = source["value"];
	    }
	}
	export class NodeSummary {
	    oid: string;
	    name: string;
	    module: string;
	    kind: string;
	    access?: string;
	    status?: string;
	    syntax?: string;
	    hasChildren: boolean;
	
	    static createFrom(source: any = {}) {
	        return new NodeSummary(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.oid = source["oid"];
	        this.name = source["name"];
	        this.module = source["module"];
	        this.kind = source["kind"];
	        this.access = source["access"];
	        this.status = source["status"];
	        this.syntax = source["syntax"];
	        this.hasChildren = source["hasChildren"];
	    }
	}
	export class Range {
	    min: number;
	    max: number;
	
	    static createFrom(source: any = {}) {
	        return new Range(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.min = source["min"];
	        this.max = source["max"];
	    }
	}
	export class TypeInfo {
	    name: string;
	    module?: string;
	    baseType: string;
	    displayHint?: string;
	    description?: string;
	    enums?: NamedNumber[];
	    ranges?: Range[];
	    chain?: string[];
	
	    static createFrom(source: any = {}) {
	        return new TypeInfo(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.name = source["name"];
	        this.module = source["module"];
	        this.baseType = source["baseType"];
	        this.displayHint = source["displayHint"];
	        this.description = source["description"];
	        this.enums = this.convertValues(source["enums"], NamedNumber);
	        this.ranges = this.convertValues(source["ranges"], Range);
	        this.chain = source["chain"];
	    }
	
		convertValues(a: any, classs: any, asMap: boolean = false): any {
		    if (!a) {
		        return a;
		    }
		    if (a.slice && a.map) {
		        return (a as any[]).map(elem => this.convertValues(elem, classs));
		    } else if ("object" === typeof a) {
		        if (asMap) {
		            for (const key of Object.keys(a)) {
		                a[key] = new classs(a[key]);
		            }
		            return a;
		        }
		        return new classs(a);
		    }
		    return a;
		}
	}
	export class NodeDetail {
	    oid: string;
	    name: string;
	    module: string;
	    kind: string;
	    access?: string;
	    status?: string;
	    syntax?: string;
	    hasChildren: boolean;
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
	
	    static createFrom(source: any = {}) {
	        return new NodeDetail(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.oid = source["oid"];
	        this.name = source["name"];
	        this.module = source["module"];
	        this.kind = source["kind"];
	        this.access = source["access"];
	        this.status = source["status"];
	        this.syntax = source["syntax"];
	        this.hasChildren = source["hasChildren"];
	        this.description = source["description"];
	        this.reference = source["reference"];
	        this.units = source["units"];
	        this.type = this.convertValues(source["type"], TypeInfo);
	        this.index = this.convertValues(source["index"], NodeSummary);
	        this.augments = this.convertValues(source["augments"], NodeSummary);
	        this.implied = source["implied"];
	        this.columns = this.convertValues(source["columns"], NodeSummary);
	        this.objects = this.convertValues(source["objects"], NodeSummary);
	        this.path = this.convertValues(source["path"], NodeSummary);
	        this.modulePath = source["modulePath"];
	        this.tableOid = source["tableOid"];
	    }
	
		convertValues(a: any, classs: any, asMap: boolean = false): any {
		    if (!a) {
		        return a;
		    }
		    if (a.slice && a.map) {
		        return (a as any[]).map(elem => this.convertValues(elem, classs));
		    } else if ("object" === typeof a) {
		        if (asMap) {
		            for (const key of Object.keys(a)) {
		                a[key] = new classs(a[key]);
		            }
		            return a;
		        }
		        return new classs(a);
		    }
		    return a;
		}
	}
	
	
	export class SearchHit {
	    oid: string;
	    name: string;
	    module: string;
	    kind: string;
	    access?: string;
	    status?: string;
	    syntax?: string;
	    hasChildren: boolean;
	    matched?: number[];
	    snippet?: string;
	
	    static createFrom(source: any = {}) {
	        return new SearchHit(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.oid = source["oid"];
	        this.name = source["name"];
	        this.module = source["module"];
	        this.kind = source["kind"];
	        this.access = source["access"];
	        this.status = source["status"];
	        this.syntax = source["syntax"];
	        this.hasChildren = source["hasChildren"];
	        this.matched = source["matched"];
	        this.snippet = source["snippet"];
	    }
	}

}

export namespace snmpc {
	
	export class Agent {
	    id: string;
	    name: string;
	    host: string;
	    port: number;
	    version: string;
	    community?: string;
	    writeCommunity?: string;
	    timeoutMs: number;
	    retries: number;
	    maxRepetitions: number;
	    user?: string;
	    secLevel?: string;
	    authProto?: string;
	    authPass?: string;
	    privProto?: string;
	    privPass?: string;
	    contextName?: string;
	    contextEngineId?: string;
	
	    static createFrom(source: any = {}) {
	        return new Agent(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.id = source["id"];
	        this.name = source["name"];
	        this.host = source["host"];
	        this.port = source["port"];
	        this.version = source["version"];
	        this.community = source["community"];
	        this.writeCommunity = source["writeCommunity"];
	        this.timeoutMs = source["timeoutMs"];
	        this.retries = source["retries"];
	        this.maxRepetitions = source["maxRepetitions"];
	        this.user = source["user"];
	        this.secLevel = source["secLevel"];
	        this.authProto = source["authProto"];
	        this.authPass = source["authPass"];
	        this.privProto = source["privProto"];
	        this.privPass = source["privPass"];
	        this.contextName = source["contextName"];
	        this.contextEngineId = source["contextEngineId"];
	    }
	}
	export class TrapConfig {
	    address: string;
	    user?: string;
	    secLevel?: string;
	    authProto?: string;
	    authPass?: string;
	    privProto?: string;
	    privPass?: string;
	
	    static createFrom(source: any = {}) {
	        return new TrapConfig(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.address = source["address"];
	        this.user = source["user"];
	        this.secLevel = source["secLevel"];
	        this.authProto = source["authProto"];
	        this.authPass = source["authPass"];
	        this.privProto = source["privProto"];
	        this.privPass = source["privPass"];
	    }
	}

}

export namespace store {
	
	export class Bookmark {
	    oid: string;
	    label: string;
	
	    static createFrom(source: any = {}) {
	        return new Bookmark(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.oid = source["oid"];
	        this.label = source["label"];
	    }
	}
	export class Settings {
	    agents: snmpc.Agent[];
	    activeAgentId: string;
	    mibDirs: string[];
	    trap: snmpc.TrapConfig;
	    bookmarks: Bookmark[];
	    theme: string;
	    secretsInFile: boolean;
	
	    static createFrom(source: any = {}) {
	        return new Settings(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.agents = this.convertValues(source["agents"], snmpc.Agent);
	        this.activeAgentId = source["activeAgentId"];
	        this.mibDirs = source["mibDirs"];
	        this.trap = this.convertValues(source["trap"], snmpc.TrapConfig);
	        this.bookmarks = this.convertValues(source["bookmarks"], Bookmark);
	        this.theme = source["theme"];
	        this.secretsInFile = source["secretsInFile"];
	    }
	
		convertValues(a: any, classs: any, asMap: boolean = false): any {
		    if (!a) {
		        return a;
		    }
		    if (a.slice && a.map) {
		        return (a as any[]).map(elem => this.convertValues(elem, classs));
		    } else if ("object" === typeof a) {
		        if (asMap) {
		            for (const key of Object.keys(a)) {
		                a[key] = new classs(a[key]);
		            }
		            return a;
		        }
		        return new classs(a);
		    }
		    return a;
		}
	}

}

