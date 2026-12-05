// Discrete-event simulation of an architecture. Deterministic for a given seed.
// Every number it produces is SIMULATED from the model's parameters, never measured on real infrastructure.
import { num, trafficFactor, type Architecture, type EdgeSpec, type NodeKind, type NodeSpec } from './model';

export type ErrorCode = '429' | '502' | '503' | '504';

export interface Req {
  id: number;
  read: boolean;
  start: number;
}

type Reply = (ok: boolean, code?: ErrorCode) => void;

interface Ev {
  t: number;
  seq: number;
  fn: () => void;
}

/** Min-heap keyed by (time, insertion order) so simultaneous events stay in FIFO order. */
class EventQueue {
  private h: Ev[] = [];
  get size(): number {
    return this.h.length;
  }
  peek(): Ev | undefined {
    return this.h[0];
  }
  push(e: Ev): void {
    const h = this.h;
    h.push(e);
    let i = h.length - 1;
    while (i > 0) {
      const p = (i - 1) >> 1;
      if (!less(h[i]!, h[p]!)) break;
      [h[i], h[p]] = [h[p]!, h[i]!];
      i = p;
    }
  }
  pop(): Ev | undefined {
    const h = this.h;
    const top = h[0];
    const last = h.pop();
    if (h.length && last) {
      h[0] = last;
      let i = 0;
      for (;;) {
        const l = 2 * i + 1;
        const r = l + 1;
        let m = i;
        if (l < h.length && less(h[l]!, h[m]!)) m = l;
        if (r < h.length && less(h[r]!, h[m]!)) m = r;
        if (m === i) break;
        [h[i], h[m]] = [h[m]!, h[i]!];
        i = m;
      }
    }
    return top;
  }
}
const less = (a: Ev, b: Ev): boolean => a.t < b.t || (a.t === b.t && a.seq < b.seq);

/** mulberry32: tiny, fast, good enough for a simulation. */
export function rng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export interface NodeStats {
  id: string;
  kind: NodeKind;
  down: boolean;
  /** Busy share of capacity in the last window (0..1). */
  load: number;
  queue: number;
  handled: number;
  errors: number;
  memMb?: number;
  instances?: number;
  hitRate?: number;
  primaryUp?: boolean;
  replicas?: number;
  lag?: number;
  tokens?: number;
}

export interface Particle {
  edge: string;
  t0: number;
  dur: number;
  kind: 'read' | 'write' | 'error';
  back: boolean;
}

export interface Window {
  t: number;
  rps: number;
  offered: number;
  ok: number;
  errors: Record<ErrorCode, number>;
  p50: number;
  p95: number;
  p99: number;
}

export interface SimEvent {
  t: number;
  key: string;
  vars: Record<string, string | number>;
}

export interface Snapshot {
  t: number;
  window: Window;
  nodes: NodeStats[];
  particles: Particle[];
  events: SimEvent[];
}

const WINDOW_MS = 1000;
const MAX_PARTICLES_PER_S = 240;

abstract class SimNode {
  down = false;
  handled = 0;
  errors = 0;
  out: EdgeSpec[] = [];
  constructor(
    readonly spec: NodeSpec,
    readonly sim: Simulation,
  ) {}
  get id(): string {
    return this.spec.id;
  }
  p(key: string): number {
    return num(this.spec.params, key, this.spec.kind);
  }
  abstract handle(req: Req, reply: Reply): void;
  /** Busy ms accumulated since the last window, for load computation. */
  busyAcc = 0;
  lastChange = 0;
  busyNow = 0;
  setBusy(n: number): void {
    const t = this.sim.now;
    this.busyAcc += this.busyNow * (t - this.lastChange);
    this.lastChange = t;
    this.busyNow = n;
  }
  capacity(): number {
    return 1;
  }
  takeLoad(): number {
    this.setBusy(this.busyNow);
    const cap = Math.max(1, this.capacity());
    const v = this.busyAcc / (WINDOW_MS * cap);
    this.busyAcc = 0;
    return Math.min(1, v);
  }
  stats(load: number): NodeStats {
    return { id: this.id, kind: this.spec.kind, down: this.down, load, queue: 0, handled: this.handled, errors: this.errors };
  }
  fail(reply: Reply, code: ErrorCode): void {
    this.errors++;
    reply(false, code);
  }
}

class ClientNode extends SimNode {
  private rr = 0;
  handle(req: Req, reply: Reply): void {
    if (!this.out.length) return reply(false, '502');
    const e = this.out[this.rr++ % this.out.length]!;
    this.handled++;
    this.sim.forward(e, req, reply);
  }
}

class RateLimiterNode extends SimNode {
  private tokens = 0;
  private last = 0;
  private started = false;
  handle(req: Req, reply: Reply): void {
    if (this.down || !this.out[0]) return this.fail(reply, '502');
    const rate = this.p('rate');
    const burst = this.p('burst');
    const t = this.sim.now;
    if (!this.started) {
      this.tokens = burst;
      this.started = true;
    } else this.tokens = Math.min(burst, this.tokens + ((t - this.last) / 1000) * rate);
    this.last = t;
    if (this.tokens < 1) return this.fail(reply, '429');
    this.tokens -= 1;
    this.handled++;
    this.sim.forward(this.out[0], req, reply);
  }
  override stats(load: number): NodeStats {
    return { ...super.stats(load), tokens: Math.floor(this.tokens) };
  }
}

class LoadBalancerNode extends SimNode {
  private rr = 0;
  private inflight = new Map<string, number>();
  handle(req: Req, reply: Reply): void {
    if (this.down) return this.fail(reply, '502');
    const healthy = this.out.filter((e) => !this.sim.node(e.to)?.down);
    if (!healthy.length) return this.fail(reply, '502');
    let e: EdgeSpec;
    if (this.spec.params.algorithm === 'round-robin') e = healthy[this.rr++ % healthy.length]!;
    else {
      e = healthy[0]!;
      let best = Infinity;
      // Least connections, ties broken by rotating start so equal targets share load.
      const start = this.rr++ % healthy.length;
      for (let i = 0; i < healthy.length; i++) {
        const c = healthy[(start + i) % healthy.length]!;
        const n = this.inflight.get(c.id) ?? 0;
        if (n < best) {
          best = n;
          e = c;
        }
      }
    }
    this.handled++;
    this.inflight.set(e.id, (this.inflight.get(e.id) ?? 0) + 1);
    this.sim.after(this.p('overheadMs'), () =>
      this.sim.forward(e, req, (ok, code) => {
        this.inflight.set(e.id, (this.inflight.get(e.id) ?? 1) - 1);
        reply(ok, code);
      }),
    );
  }
}

class ServiceNode extends SimNode {
  private busy = 0;
  private waiting: { req: Req; reply: Reply; at: number }[] = [];
  instances: number;
  private pendingScale = 0;
  private lastScaleCheck = 0;
  constructor(spec: NodeSpec, sim: Simulation) {
    super(spec, sim);
    this.instances = Math.max(1, Math.round(this.p('instances')));
  }
  override capacity(): number {
    return this.instances * Math.max(1, Math.round(this.p('concurrency')));
  }
  handle(req: Req, reply: Reply): void {
    if (this.down) return this.fail(reply, '502');
    if (this.busy < this.capacity()) return this.start(req, reply);
    if (this.waiting.length < this.p('maxQueue') * this.instances) {
      this.waiting.push({ req, reply, at: this.sim.now });
      return;
    }
    this.fail(reply, '503');
  }
  private start(req: Req, reply: Reply): void {
    this.busy++;
    this.setBusy(this.busy);
    const cpu = this.sim.exp(this.p('serviceMs'));
    this.sim.after(cpu, () => this.callDownstream(0, req, (ok, code) => this.finish(req, reply, ok, code)));
  }
  private callDownstream(i: number, req: Req, done: Reply): void {
    const e = this.out[i];
    if (!e) return done(true);
    this.sim.forward(e, req, (ok, code) => (ok ? this.callDownstream(i + 1, req, done) : done(false, code)));
  }
  private finish(req: Req, reply: Reply, ok: boolean, code?: ErrorCode): void {
    this.busy--;
    this.setBusy(this.busy);
    this.handled++;
    if (ok && this.sim.now - req.start > this.p('timeoutMs')) this.fail(reply, '504');
    else if (!ok) this.fail(reply, code ?? '502');
    else reply(true);
    this.drain();
  }
  private drain(): void {
    while (this.busy < this.capacity() && this.waiting.length) {
      const w = this.waiting.shift()!;
      if (this.down) this.fail(w.reply, '502');
      else if (this.sim.now - w.req.start > this.p('timeoutMs')) this.fail(w.reply, '504');
      else this.start(w.req, w.reply);
    }
  }
  setDown(down: boolean): void {
    this.down = down;
    if (down) {
      const w = this.waiting.splice(0);
      for (const x of w) this.fail(x.reply, '502');
    }
  }
  /** Called once per window: simple threshold autoscaler with a spin-up delay. */
  autoscale(load: number): void {
    if (!this.spec.params.autoscale || this.down) return;
    const t = this.sim.now;
    if (t - this.lastScaleCheck < 5000) return;
    this.lastScaleCheck = t;
    const min = Math.max(1, Math.round(this.p('instances')));
    const max = Math.max(min, Math.round(this.p('maxInstances')));
    if (load > 0.75 && this.instances + this.pendingScale < max) {
      this.pendingScale++;
      this.sim.log('ev.scaleUpStart', { node: this.spec.label });
      this.sim.after(10000, () => {
        this.pendingScale--;
        if (this.instances < max) {
          this.instances++;
          this.sim.log('ev.scaleUp', { node: this.spec.label, n: this.instances });
          this.drain();
        }
      });
    } else if (load < 0.3 && this.instances > min && !this.pendingScale) {
      this.instances--;
      this.sim.log('ev.scaleDown', { node: this.spec.label, n: this.instances });
    }
  }
  override stats(load: number): NodeStats {
    const mem = this.instances * 128 + ((this.busy + this.waiting.length) * this.p('memPerReqKb')) / 1024;
    return { ...super.stats(load), queue: this.waiting.length, memMb: Math.round(mem), instances: this.instances };
  }
}

class CacheNode extends SimNode {
  private hits = 0;
  private lookups = 0;
  handle(req: Req, reply: Reply): void {
    const next = this.out[0];
    // A dead cache is bypassed: everything falls through to the next tier.
    if (this.down) return next ? this.sim.forward(next, req, reply) : this.fail(reply, '502');
    this.handled++;
    if (req.read) {
      this.lookups++;
      if (this.sim.random() < this.p('hitRatio')) {
        this.hits++;
        return this.sim.after(this.p('latencyMs'), () => reply(true));
      }
    }
    if (!next) return this.sim.after(this.p('latencyMs'), () => reply(true));
    this.sim.after(this.p('latencyMs'), () => this.sim.forward(next, req, reply));
  }
  override stats(load: number): NodeStats {
    const s = { ...super.stats(load), hitRate: this.lookups ? this.hits / this.lookups : 0 };
    this.hits = 0;
    this.lookups = 0;
    return s;
  }
}

class QueueNode extends SimNode {
  private items: Req[] = [];
  private inflight = 0;
  private rr = 0;
  processed = 0;
  handle(req: Req, reply: Reply): void {
    if (this.down) return this.fail(reply, '502');
    if (this.items.length >= this.p('capacity')) return this.fail(reply, '503');
    this.items.push(req);
    this.handled++;
    // The producer gets its acknowledgement now; consumers work later, at their own pace.
    this.sim.after(this.p('ackMs'), () => reply(true));
    this.pump();
  }
  override capacity(): number {
    return Math.max(1, Math.round(this.p('consumers')));
  }
  private pump(): void {
    while (!this.down && this.inflight < this.capacity() && this.items.length && this.out.length) {
      const req = this.items.shift()!;
      const e = this.out[this.rr++ % this.out.length]!;
      this.inflight++;
      this.setBusy(this.inflight);
      // Background work keeps its own clock: its latency is not the client's.
      this.sim.forward(e, { ...req, start: this.sim.now }, (ok) => {
        this.inflight--;
        this.setBusy(this.inflight);
        if (ok) this.processed++;
        else {
          this.errors++;
          if (this.items.length < this.p('capacity')) this.items.push(req); // retry later
        }
        this.sim.after(ok ? 0 : 200, () => this.pump());
      });
    }
  }
  setDown(down: boolean): void {
    this.down = down;
    if (!down) this.pump();
  }
  override stats(load: number): NodeStats {
    return { ...super.stats(load), queue: this.items.length, lag: this.items.length };
  }
}

class DbNode extends SimNode {
  private busy: number[] = [];
  private waiting: { req: Req; reply: Reply; target: number }[][] = [];
  private primaryUp = true;
  private failingOver = false;
  replicas: number;
  private rr = 0;
  constructor(spec: NodeSpec, sim: Simulation) {
    super(spec, sim);
    this.replicas = Math.max(0, Math.round(this.p('replicas')));
    this.resize();
  }
  private resize(): void {
    const n = 1 + this.replicas;
    while (this.busy.length < n) {
      this.busy.push(0);
      this.waiting.push([]);
    }
  }
  override capacity(): number {
    return (1 + this.replicas) * Math.max(1, Math.round(this.p('poolSize')));
  }
  handle(req: Req, reply: Reply): void {
    if (this.down && this.replicas === 0) return this.fail(reply, '502');
    let target: number;
    if (req.read && this.replicas > 0) target = 1 + (this.rr++ % this.replicas);
    else if (this.primaryUp) target = 0;
    else return this.fail(reply, '502'); // writes wait for failover
    const pool = Math.max(1, Math.round(this.p('poolSize')));
    if ((this.busy[target] ?? 0) < pool) return this.run(req, reply, target);
    const q = this.waiting[target]!;
    if (q.length >= 1000) return this.fail(reply, '503');
    q.push({ req, reply, target });
  }
  private run(req: Req, reply: Reply, target: number): void {
    this.busy[target]!++;
    this.setBusy(this.busy.reduce((a, b) => a + b, 0));
    const ms = this.sim.exp(req.read ? this.p('readMs') : this.p('writeMs'));
    this.sim.after(ms, () => {
      this.busy[target]!--;
      this.setBusy(this.busy.reduce((a, b) => a + b, 0));
      this.handled++;
      if (target === 0 && !this.primaryUp) this.fail(reply, '502');
      else reply(true);
      const pool = Math.max(1, Math.round(this.p('poolSize')));
      const q = this.waiting[target]!;
      while ((this.busy[target] ?? 0) < pool && q.length) {
        const w = q.shift()!;
        if (target === 0 && !this.primaryUp) this.fail(w.reply, '502');
        else this.run(w.req, w.reply, target);
      }
    });
  }
  /** Failure injection hits the primary; with replicas, one is promoted after the failover delay. */
  setDown(down: boolean): void {
    this.down = down;
    if (!down) {
      this.primaryUp = true;
      return;
    }
    this.primaryUp = false;
    for (const w of this.waiting[0]!.splice(0)) this.fail(w.reply, '502');
    if (this.replicas > 0 && !this.failingOver) {
      this.failingOver = true;
      this.sim.log('ev.primaryDown', { node: this.spec.label, s: this.p('failoverS') });
      this.sim.after(this.p('failoverS') * 1000, () => {
        this.failingOver = false;
        if (!this.down) return;
        this.replicas--;
        // The promoted replica's pool becomes the primary pool.
        this.busy.splice(1, 1);
        const moved = this.waiting.splice(1, 1)[0] ?? [];
        this.waiting[0]!.push(...moved);
        this.primaryUp = true;
        this.down = false;
        this.sim.log('ev.promoted', { node: this.spec.label, n: this.replicas });
      });
    } else if (this.replicas === 0) this.sim.log('ev.dbDown', { node: this.spec.label });
  }
  override stats(load: number): NodeStats {
    return {
      ...super.stats(load),
      queue: this.waiting.reduce((a, q) => a + q.length, 0),
      primaryUp: this.primaryUp,
      replicas: this.replicas,
    };
  }
}

const CTORS: Record<NodeKind, new (spec: NodeSpec, sim: Simulation) => SimNode> = {
  client: ClientNode,
  ratelimit: RateLimiterNode,
  lb: LoadBalancerNode,
  service: ServiceNode,
  cache: CacheNode,
  queue: QueueNode,
  db: DbNode,
};

export class Simulation {
  now = 0;
  private q = new EventQueue();
  private seq = 0;
  private nodes = new Map<string, SimNode>();
  private clients: ClientNode[] = [];
  private nextId = 1;
  readonly random: () => number;
  private lat: number[] = [];
  private win: Omit<Window, 'p50' | 'p95' | 'p99' | 't'> = this.emptyWindow();
  private particles: Particle[] = [];
  private particleBudget = MAX_PARTICLES_PER_S;
  private eventsLog: SimEvent[] = [];
  private nextWindow = WINDOW_MS;
  private lastSnapshot: Snapshot;
  readonly history: Window[] = [];

  constructor(
    readonly arch: Architecture,
    seed = 42,
  ) {
    this.random = rng(seed);
    for (const n of arch.nodes) this.nodes.set(n.id, new CTORS[n.kind](n, this));
    for (const e of arch.edges) this.nodes.get(e.from)?.out.push(e);
    // Stable call order: left-to-right / top-to-bottom as drawn.
    for (const n of this.nodes.values()) {
      n.out.sort((a, b) => {
        const A = this.nodes.get(a.to)!.spec;
        const B = this.nodes.get(b.to)!.spec;
        return A.y - B.y || A.x - B.x;
      });
    }
    this.clients = [...this.nodes.values()].filter((n): n is ClientNode => n instanceof ClientNode);
    if (this.clients.length) this.scheduleArrival();
    this.lastSnapshot = {
      t: 0,
      window: { t: 0, ...this.emptyWindow(), p50: 0, p95: 0, p99: 0 },
      nodes: [],
      particles: [],
      events: [],
    };
  }

  private emptyWindow(): Omit<Window, 'p50' | 'p95' | 'p99' | 't'> {
    return { rps: 0, offered: 0, ok: 0, errors: { '429': 0, '502': 0, '503': 0, '504': 0 } };
  }

  node(id: string): SimNode | undefined {
    return this.nodes.get(id);
  }

  after(ms: number, fn: () => void): void {
    this.q.push({ t: this.now + Math.max(0, ms), seq: this.seq++, fn });
  }

  exp(mean: number): number {
    return -Math.log(1 - this.random()) * mean;
  }

  log(key: string, vars: Record<string, string | number>): void {
    this.eventsLog.push({ t: this.now, key, vars });
  }

  /** Sends a request over an edge and its response back, recording a sampled particle each way. */
  forward(e: EdgeSpec, req: Req, reply: Reply): void {
    const target = this.nodes.get(e.to);
    if (!target) return reply(false, '502');
    this.particle(e, req.read ? 'read' : 'write', false);
    this.after(e.latency, () =>
      target.handle(req, (ok, code) => {
        this.particle(e, ok ? (req.read ? 'read' : 'write') : 'error', true);
        this.after(e.latency, () => reply(ok, code));
      }),
    );
  }

  private particle(e: EdgeSpec, kind: Particle['kind'], back: boolean): void {
    if (this.particleBudget <= 0) return;
    // Thin out sampling under heavy load so the animation stays readable.
    const offered = Math.max(1, this.arch.traffic.rps);
    if (kind !== 'error' && this.random() > Math.min(1, 60 / offered)) return;
    this.particleBudget--;
    this.particles.push({ edge: e.id, t0: this.now, dur: Math.max(60, e.latency * 4 + 120), kind, back });
  }

  private scheduleArrival(): void {
    const t = this.arch.traffic;
    const rate = Math.max(0.001, t.rps * trafficFactor(t.pattern, this.now)) / 1000;
    this.after(this.exp(1 / rate), () => {
      const client = this.clients[this.nextId % this.clients.length]!;
      const req: Req = { id: this.nextId++, read: this.random() < t.readRatio, start: this.now };
      this.win.offered++;
      client.handle(req, (ok, code) => {
        if (ok) {
          this.win.ok++;
          this.lat.push(this.now - req.start);
        } else this.win.errors[code ?? '502']++;
      });
      this.scheduleArrival();
    });
  }

  setDown(id: string, down: boolean): void {
    const n = this.nodes.get(id);
    if (!n || n.spec.kind === 'client') return;
    if (n instanceof ServiceNode || n instanceof QueueNode || n instanceof DbNode) n.setDown(down);
    else n.down = down;
    this.log(down ? 'ev.down' : 'ev.up', { node: n.spec.label });
  }

  private closeWindow(): void {
    const sorted = this.lat.sort((a, b) => a - b);
    const pct = (p: number): number => (sorted.length ? sorted[Math.min(sorted.length - 1, Math.floor(p * sorted.length))]! : 0);
    const w: Window = { t: this.now, ...this.win, rps: this.win.ok, p50: pct(0.5), p95: pct(0.95), p99: pct(0.99) };
    this.history.push(w);
    if (this.history.length > 600) this.history.shift();
    const nodes: NodeStats[] = [];
    for (const n of this.nodes.values()) {
      const load = n.takeLoad();
      if (n instanceof ServiceNode) n.autoscale(load);
      nodes.push(n.stats(load));
    }
    this.lastSnapshot = { t: this.now, window: w, nodes, particles: [], events: [] };
    this.lat = [];
    this.win = this.emptyWindow();
    this.particleBudget = MAX_PARTICLES_PER_S;
  }

  /** Runs every event up to simulated time `t` (ms). */
  advance(t: number): void {
    for (;;) {
      const next = this.q.peek();
      const boundary = this.nextWindow;
      if (next && next.t <= t && next.t < boundary) {
        this.q.pop();
        this.now = next.t;
        next.fn();
      } else if (boundary <= t) {
        this.now = boundary;
        this.closeWindow();
        this.nextWindow += WINDOW_MS;
      } else break;
    }
    this.now = t;
  }

  /** Latest closed window plus particles and events produced since the previous call. */
  snapshot(): Snapshot {
    const s = { ...this.lastSnapshot, t: this.now, particles: this.particles, events: this.eventsLog };
    this.particles = [];
    this.eventsLog = [];
    return s;
  }
}

/** Runs an architecture headless for `seconds` and returns its per-second history (used by Compare and tests). */
export function runHeadless(
  arch: Architecture,
  seconds: number,
  seed = 42,
  failures: { id: string; at: number }[] = [],
): Window[] {
  const sim = new Simulation(arch, seed);
  for (const f of failures) sim.after(f.at * 1000, () => sim.setDown(f.id, true));
  sim.advance(seconds * 1000);
  return sim.history.slice();
}

export function summarize(ws: Window[]): { rps: number; p95: number; errorRate: number } {
  if (!ws.length) return { rps: 0, p95: 0, errorRate: 0 };
  const ok = ws.reduce((a, w) => a + w.ok, 0);
  const err = ws.reduce((a, w) => a + Object.values(w.errors).reduce((x, y) => x + y, 0), 0);
  const p95s = ws.map((w) => w.p95).sort((a, b) => a - b);
  // p95 that holds for 90% of the seconds: robust to one noisy second, but a 10-second spike still shows.
  return {
    rps: ok / ws.length,
    p95: p95s[Math.min(p95s.length - 1, Math.floor(p95s.length * 0.9))] ?? 0,
    errorRate: ok + err ? err / (ok + err) : 0,
  };
}
