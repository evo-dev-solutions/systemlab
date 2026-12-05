// Guided scenarios: each starts from an architecture and sets a measurable goal.
import { defaultParams, type Architecture, type NodeKind, type ParamValue, type TrafficSpec } from './model';

export interface Goal {
  /** p95 latency ceiling in ms. */
  p95?: number;
  /** Maximum error rate (0..1). */
  errorRate?: number;
  /** Minimum successful requests per second. */
  minRps?: number;
}

export interface Scenario {
  id: string;
  arch: Architecture;
  goal: Goal;
  /** Optional scripted failure (node id, seconds after start) for the resilience lessons. */
  failure?: { node: string; at: number };
  /** Reference fix, shown on request ("Show a solution"). */
  solve: (a: Architecture) => Architecture;
}

const edit = (a: Architecture, f: (a: Architecture) => void): Architecture => {
  const c = cloneArch(a);
  f(c);
  return c;
};
const setP = (a: Architecture, id: string, params: Record<string, ParamValue>): void => {
  const n = a.nodes.find((x) => x.id === id);
  if (n) Object.assign(n.params, params);
};

type N = [id: string, kind: NodeKind, x: number, y: number, label: string, params?: Record<string, ParamValue>];

function build(name: string, nodes: N[], edges: [string, string, number?][], traffic: TrafficSpec): Architecture {
  return {
    version: 1,
    name,
    nodes: nodes.map(([id, kind, x, y, label, params]) => ({
      id,
      kind,
      x,
      y,
      label,
      params: { ...defaultParams(kind), ...params },
    })),
    edges: edges.map(([from, to, latency]) => ({ id: `${from}->${to}`, from, to, latency: latency ?? 1 })),
    traffic,
  };
}

const users = (x = 80, y = 260): N => ['users', 'client', x, y, 'Users'];

export const SCENARIOS: readonly Scenario[] = [
  {
    id: 'single',
    goal: { p95: 150, errorRate: 0.01 },
    arch: build(
      'One server',
      [
        users(),
        ['api', 'service', 340, 260, 'API', { instances: 1, concurrency: 16, serviceMs: 20 }],
        ['db', 'db', 600, 260, 'Postgres'],
      ],
      [
        ['users', 'api', 20],
        ['api', 'db'],
      ],
      { rps: 900, pattern: 'steady', readRatio: 0.9 },
    ),
    solve: (a) => edit(a, (c) => setP(c, 'api', { instances: 3 })),
  },
  {
    id: 'scale',
    goal: { p95: 150, errorRate: 0.01, minRps: 850 },
    failure: { node: 'api2', at: 15 },
    arch: build(
      'Horizontal scaling',
      [
        users(),
        ['lb', 'lb', 290, 260, 'Load balancer'],
        ['api1', 'service', 500, 140, 'API 1', { serviceMs: 20 }],
        ['api2', 'service', 500, 260, 'API 2', { serviceMs: 20 }],
        ['api3', 'service', 500, 380, 'API 3', { serviceMs: 20 }],
        ['db', 'db', 740, 260, 'Postgres', { poolSize: 40 }],
      ],
      [
        ['users', 'lb', 20],
        ['lb', 'api1'],
        ['lb', 'api2'],
        ['lb', 'api3'],
        ['api1', 'db'],
        ['api2', 'db'],
        ['api3', 'db'],
      ],
      { rps: 900, pattern: 'steady', readRatio: 0.9 },
    ),
    solve: (a) => edit(a, (c) => ['api1', 'api2', 'api3'].forEach((id) => setP(c, id, { instances: 2 }))),
  },
  {
    id: 'cache',
    goal: { p95: 120, errorRate: 0.01 },
    arch: build(
      'Cache in front of the database',
      [
        users(),
        ['api', 'service', 300, 260, 'API', { instances: 3, serviceMs: 8 }],
        ['redis', 'cache', 520, 260, 'Redis', { hitRatio: 0.0 }],
        ['db', 'db', 740, 260, 'Postgres', { readMs: 25, poolSize: 20 }],
      ],
      [
        ['users', 'api', 20],
        ['api', 'redis'],
        ['redis', 'db'],
      ],
      { rps: 1200, pattern: 'steady', readRatio: 0.95 },
    ),
    solve: (a) => edit(a, (c) => setP(c, 'redis', { hitRatio: 0.8 })),
  },
  {
    id: 'replicas',
    goal: { errorRate: 0.02 },
    failure: { node: 'db', at: 15 },
    arch: build(
      'Database failover',
      [
        users(),
        ['api', 'service', 320, 260, 'API', { instances: 3, serviceMs: 10 }],
        ['db', 'db', 600, 260, 'Postgres', { replicas: 0, failoverS: 6 }],
      ],
      [
        ['users', 'api', 20],
        ['api', 'db'],
      ],
      { rps: 600, pattern: 'steady', readRatio: 0.9 },
    ),
    solve: (a) => edit(a, (c) => setP(c, 'db', { replicas: 2 })),
  },
  {
    id: 'ratelimit',
    goal: { p95: 200 },
    arch: build(
      'Rate limiting a spike',
      [
        users(),
        ['limiter', 'ratelimit', 280, 260, 'Rate limiter', { rate: 5000, burst: 500 }],
        ['api', 'service', 490, 260, 'API', { instances: 2, serviceMs: 25, maxQueue: 2000, timeoutMs: 10000 }],
        ['db', 'db', 720, 260, 'Postgres'],
      ],
      [
        ['users', 'limiter', 20],
        ['limiter', 'api'],
        ['api', 'db'],
      ],
      { rps: 2400, pattern: 'spike', readRatio: 0.9 },
    ),
    solve: (a) => edit(a, (c) => setP(c, 'limiter', { rate: 900, burst: 200 })),
  },
  {
    id: 'queue',
    goal: { p95: 80, errorRate: 0.01 },
    arch: build(
      'Absorbing writes with a queue',
      [
        users(),
        ['api', 'service', 300, 260, 'API', { instances: 2, serviceMs: 5 }],
        ['worker', 'service', 560, 260, 'Worker', { instances: 2, concurrency: 8, serviceMs: 15 }],
        ['db', 'db', 770, 260, 'Postgres', { writeMs: 20 }],
      ],
      [
        ['users', 'api', 20],
        ['api', 'worker'],
        ['worker', 'db'],
      ],
      { rps: 1200, pattern: 'spike', readRatio: 0 },
    ),
    solve: (a) =>
      edit(a, (c) => {
        c.nodes.push({
          id: 'kafka',
          kind: 'queue',
          label: 'Kafka',
          x: 430,
          y: 380,
          params: { ...defaultParams('queue'), consumers: 16 },
        });
        c.edges = c.edges.filter((e) => e.id !== 'api->worker');
        c.edges.push(
          { id: 'api->kafka', from: 'api', to: 'kafka', latency: 1 },
          { id: 'kafka->worker', from: 'kafka', to: 'worker', latency: 1 },
        );
      }),
  },
];

export function scenario(id: string): Scenario | undefined {
  return SCENARIOS.find((s) => s.id === id);
}

export function cloneArch(a: Architecture): Architecture {
  return JSON.parse(JSON.stringify(a)) as Architecture;
}

export function goalMet(goal: Goal, m: { p95: number; errorRate: number; rps: number }): boolean {
  return (
    (goal.p95 === undefined || m.p95 <= goal.p95) &&
    (goal.errorRate === undefined || m.errorRate <= goal.errorRate) &&
    (goal.minRps === undefined || m.rps >= goal.minRps)
  );
}
