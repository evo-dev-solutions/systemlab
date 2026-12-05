// Architecture model: what the user draws. Pure data, serialisable, validated on import.

export type NodeKind = 'client' | 'ratelimit' | 'lb' | 'service' | 'cache' | 'db' | 'queue';

export const NODE_KINDS: readonly NodeKind[] = ['client', 'ratelimit', 'lb', 'service', 'cache', 'queue', 'db'];

export type ParamValue = number | string | boolean;

export interface NodeSpec {
  id: string;
  kind: NodeKind;
  label: string;
  x: number;
  y: number;
  params: Record<string, ParamValue>;
}

export interface EdgeSpec {
  id: string;
  from: string;
  to: string;
  /** One-way network latency in milliseconds. */
  latency: number;
}

export type TrafficPattern = 'steady' | 'ramp' | 'spike' | 'wave';

export interface TrafficSpec {
  /** Peak requests per second, shared by all clients. */
  rps: number;
  pattern: TrafficPattern;
  /** Share of reads (0..1); the rest are writes. */
  readRatio: number;
}

export interface Architecture {
  version: 1;
  name: string;
  nodes: NodeSpec[];
  edges: EdgeSpec[];
  traffic: TrafficSpec;
}

export interface ParamDef {
  key: string;
  type: 'int' | 'float' | 'bool' | 'enum';
  min?: number;
  max?: number;
  step?: number;
  options?: readonly string[];
  default: ParamValue;
}

/** Tunable parameters per component, with their defaults and bounds. */
export const PARAMS: Readonly<Record<NodeKind, readonly ParamDef[]>> = {
  client: [],
  ratelimit: [
    { key: 'rate', type: 'int', min: 1, max: 100000, step: 50, default: 500 },
    { key: 'burst', type: 'int', min: 1, max: 100000, step: 50, default: 100 },
  ],
  lb: [
    { key: 'algorithm', type: 'enum', options: ['round-robin', 'least-conn'], default: 'least-conn' },
    { key: 'overheadMs', type: 'float', min: 0, max: 50, step: 0.1, default: 0.3 },
  ],
  service: [
    { key: 'instances', type: 'int', min: 1, max: 50, step: 1, default: 1 },
    { key: 'concurrency', type: 'int', min: 1, max: 512, step: 1, default: 16 },
    { key: 'serviceMs', type: 'float', min: 0.1, max: 5000, step: 1, default: 12 },
    { key: 'maxQueue', type: 'int', min: 0, max: 100000, step: 10, default: 200 },
    { key: 'timeoutMs', type: 'int', min: 10, max: 60000, step: 100, default: 2000 },
    { key: 'autoscale', type: 'bool', default: false },
    { key: 'maxInstances', type: 'int', min: 1, max: 50, step: 1, default: 8 },
    { key: 'memPerReqKb', type: 'int', min: 1, max: 100000, step: 64, default: 256 },
  ],
  cache: [
    { key: 'hitRatio', type: 'float', min: 0, max: 1, step: 0.05, default: 0.8 },
    { key: 'latencyMs', type: 'float', min: 0.1, max: 100, step: 0.1, default: 1 },
  ],
  queue: [
    { key: 'capacity', type: 'int', min: 1, max: 1000000, step: 100, default: 10000 },
    { key: 'consumers', type: 'int', min: 1, max: 1000, step: 1, default: 8 },
    { key: 'ackMs', type: 'float', min: 0.1, max: 100, step: 0.1, default: 2 },
  ],
  db: [
    { key: 'replicas', type: 'int', min: 0, max: 10, step: 1, default: 0 },
    { key: 'poolSize', type: 'int', min: 1, max: 1000, step: 1, default: 20 },
    { key: 'readMs', type: 'float', min: 0.1, max: 5000, step: 0.5, default: 4 },
    { key: 'writeMs', type: 'float', min: 0.1, max: 5000, step: 0.5, default: 10 },
    { key: 'failoverS', type: 'int', min: 1, max: 600, step: 1, default: 8 },
  ],
};

export const DEFAULT_TRAFFIC: TrafficSpec = { rps: 400, pattern: 'steady', readRatio: 0.9 };

export function defaultParams(kind: NodeKind): Record<string, ParamValue> {
  return Object.fromEntries(PARAMS[kind].map((p) => [p.key, p.default]));
}

export function num(params: Record<string, ParamValue>, key: string, kind: NodeKind): number {
  const v = params[key];
  if (typeof v === 'number' && Number.isFinite(v)) return v;
  const def = PARAMS[kind].find((p) => p.key === key)?.default;
  return typeof def === 'number' ? def : 0;
}

export function clampParam(def: ParamDef, v: unknown): ParamValue {
  switch (def.type) {
    case 'bool':
      return typeof v === 'boolean' ? v : Boolean(def.default);
    case 'enum':
      return typeof v === 'string' && def.options?.includes(v) ? v : (def.default as string);
    default: {
      let n = typeof v === 'number' ? v : Number(v);
      if (!Number.isFinite(n)) n = def.default as number;
      if (def.type === 'int') n = Math.round(n);
      return Math.min(def.max ?? Infinity, Math.max(def.min ?? -Infinity, n));
    }
  }
}

/** Connection rules: which component may call which. */
export function canConnect(from: NodeKind, to: NodeKind): boolean {
  if (to === 'client') return false;
  if (from === 'db') return false;
  if (from === to && from !== 'service') return false;
  return true;
}

export class ArchitectureError extends Error {}

/** Validates untrusted input (imports, shared links) and returns a clean architecture. */
export function parseArchitecture(raw: unknown): Architecture {
  if (!raw || typeof raw !== 'object') throw new ArchitectureError('not an object');
  const r = raw as Record<string, unknown>;
  if (r.version !== 1) throw new ArchitectureError('unsupported version');
  if (!Array.isArray(r.nodes) || !Array.isArray(r.edges)) throw new ArchitectureError('missing nodes or edges');
  if (r.nodes.length > 200 || r.edges.length > 600) throw new ArchitectureError('too large');
  const ids = new Set<string>();
  const nodes: NodeSpec[] = r.nodes.map((n: unknown) => {
    const o = (n ?? {}) as Record<string, unknown>;
    const kind = o.kind as NodeKind;
    if (!NODE_KINDS.includes(kind)) throw new ArchitectureError('unknown component');
    const id = String(o.id ?? '').slice(0, 40);
    if (!/^[\w-]+$/.test(id) || ids.has(id)) throw new ArchitectureError('bad node id');
    ids.add(id);
    const p = (o.params ?? {}) as Record<string, unknown>;
    return {
      id,
      kind,
      label: String(o.label ?? kind).slice(0, 40),
      x: Number.isFinite(o.x) ? Number(o.x) : 0,
      y: Number.isFinite(o.y) ? Number(o.y) : 0,
      params: Object.fromEntries(PARAMS[kind].map((d) => [d.key, clampParam(d, p[d.key] ?? d.default)])),
    };
  });
  const kindOf = new Map(nodes.map((n) => [n.id, n.kind]));
  const edgeIds = new Set<string>();
  const edges: EdgeSpec[] = [];
  for (const e of r.edges as unknown[]) {
    const o = (e ?? {}) as Record<string, unknown>;
    const from = String(o.from ?? '');
    const to = String(o.to ?? '');
    const fk = kindOf.get(from);
    const tk = kindOf.get(to);
    if (!fk || !tk || from === to || !canConnect(fk, tk)) throw new ArchitectureError('bad connection');
    const id = String(o.id ?? `${from}->${to}`).slice(0, 90);
    if (edgeIds.has(id)) throw new ArchitectureError('duplicate connection');
    edgeIds.add(id);
    const latency = Number(o.latency);
    edges.push({ id, from, to, latency: Number.isFinite(latency) ? Math.min(1000, Math.max(0, latency)) : 1 });
  }
  const t = (r.traffic ?? {}) as Record<string, unknown>;
  const pattern = ['steady', 'ramp', 'spike', 'wave'].includes(String(t.pattern)) ? (t.pattern as TrafficPattern) : 'steady';
  const rps = Number(t.rps);
  const readRatio = Number(t.readRatio);
  return {
    version: 1,
    name: String(r.name ?? 'Untitled').slice(0, 80),
    nodes,
    edges,
    traffic: {
      rps: Number.isFinite(rps) ? Math.min(20000, Math.max(1, Math.round(rps))) : DEFAULT_TRAFFIC.rps,
      pattern,
      readRatio: Number.isFinite(readRatio) ? Math.min(1, Math.max(0, readRatio)) : DEFAULT_TRAFFIC.readRatio,
    },
  };
}

/** Traffic multiplier (0..1) of the peak rate at simulated time t (ms). */
export function trafficFactor(pattern: TrafficPattern, tMs: number): number {
  const s = tMs / 1000;
  switch (pattern) {
    case 'steady':
      return 1;
    case 'ramp':
      return Math.min(1, 0.1 + (0.9 * s) / 60);
    case 'spike': {
      const phase = s % 40;
      return phase >= 20 && phase < 30 ? 1 : 0.3;
    }
    case 'wave':
      return 0.6 - 0.4 * Math.cos((2 * Math.PI * s) / 30);
  }
}

// Compact URL-safe encoding for shareable links (no compression API needed).
export function encodeArchitecture(a: Architecture): string {
  const bytes = new TextEncoder().encode(JSON.stringify(a));
  let bin = '';
  for (const b of bytes) bin += String.fromCharCode(b);
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

export function decodeArchitecture(s: string): Architecture {
  const b64 = s.replace(/-/g, '+').replace(/_/g, '/');
  const bin = atob(b64 + '='.repeat((4 - (b64.length % 4)) % 4));
  const bytes = Uint8Array.from(bin, (c) => c.charCodeAt(0));
  return parseArchitecture(JSON.parse(new TextDecoder().decode(bytes)));
}
