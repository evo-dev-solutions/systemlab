import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { runHeadless, Simulation, summarize } from '../../src/sim/engine';
import {
  decodeArchitecture,
  defaultParams,
  encodeArchitecture,
  parseArchitecture,
  trafficFactor,
  type Architecture,
} from '../../src/sim/model';
import { goalMet, SCENARIOS } from '../../src/sim/scenarios';

const tail = (arch: Architecture, s = 60, failure?: { node: string; at: number }, from = 40) =>
  summarize(runHeadless(arch, s, 7, failure ? [{ id: failure.node, at: failure.at }] : []).slice(from));

function chain(rps: number, svc: Record<string, number | boolean> = {}): Architecture {
  return parseArchitecture({
    version: 1,
    name: 't',
    nodes: [
      { id: 'c', kind: 'client', x: 0, y: 0 },
      { id: 's', kind: 'service', x: 1, y: 0, params: { ...defaultParams('service'), ...svc } },
    ],
    edges: [{ from: 'c', to: 's', latency: 1 }],
    traffic: { rps, pattern: 'steady', readRatio: 1 },
  });
}

describe('engine', () => {
  test('deterministic for a given seed', () => {
    const a = runHeadless(chain(300), 10, 1);
    const b = runHeadless(chain(300), 10, 1);
    assert.deepEqual(a, b);
    assert.notDeepEqual(a, runHeadless(chain(300), 10, 2));
  });

  test('throughput follows offered load below capacity', () => {
    const s = tail(chain(300), 30, undefined, 10);
    assert.ok(Math.abs(s.rps - 300) < 30, `rps ${s.rps}`);
    assert.equal(s.errorRate, 0);
    // M/M/c with 16 workers at ~23% load: p95 is close to 3x the 12 ms mean plus 2 ms of network.
    assert.ok(s.p95 > 20 && s.p95 < 60, `p95 ${s.p95}`);
  });

  test('saturation caps throughput near capacity and produces errors', () => {
    // 1 instance x 16 workers x 12 ms = ~1,333 req/s capacity.
    const s = tail(chain(3000, { maxQueue: 50 }), 30, undefined, 10);
    assert.ok(s.rps > 1100 && s.rps < 1450, `rps ${s.rps}`);
    assert.ok(s.errorRate > 0.4, `errors ${s.errorRate}`);
  });

  test('a failed service returns 502 for every request', () => {
    const sim = new Simulation(chain(200), 3);
    sim.setDown('s', true);
    sim.advance(5000);
    const w = sim.history.at(-1)!;
    assert.equal(w.ok, 0);
    assert.ok(w.errors['502'] > 100);
  });

  test('traffic patterns', () => {
    assert.equal(trafficFactor('steady', 12345), 1);
    assert.ok(trafficFactor('ramp', 0) < 0.2 && trafficFactor('ramp', 60000) === 1);
    assert.equal(trafficFactor('spike', 25000), 1);
    assert.equal(trafficFactor('spike', 5000), 0.3);
    assert.ok(Math.abs(trafficFactor('wave', 0) - 0.2) < 1e-9 && Math.abs(trafficFactor('wave', 15000) - 1) < 1e-9);
  });

  test('snapshot drains particles and events', () => {
    const sim = new Simulation(chain(100), 3);
    sim.advance(2000);
    const s1 = sim.snapshot();
    assert.ok(s1.particles.length > 0);
    assert.equal(s1.nodes.length, 2);
    assert.equal(sim.snapshot().particles.length, 0);
  });
});

describe('scenarios: each starts broken and its reference solution meets the goal', () => {
  for (const sc of SCENARIOS) {
    test(sc.id, () => {
      const before = tail(sc.arch, 60, sc.failure, 5);
      const after = tail(sc.solve(sc.arch), 60, sc.failure, 5);
      if (sc.id !== 'scale')
        assert.equal(goalMet(sc.goal, before), false, `${sc.id} should start broken: ${JSON.stringify(before)}`);
      assert.equal(goalMet(sc.goal, after), true, `${sc.id} solution should pass: ${JSON.stringify(after)}`);
    });
  }
});

describe('model', () => {
  test('rejects bad input and clamps parameters', () => {
    assert.throws(() => parseArchitecture({ version: 2 }));
    assert.throws(() => parseArchitecture({ version: 1, nodes: [{ id: 'a', kind: 'nope' }], edges: [] }));
    assert.throws(() =>
      parseArchitecture({
        version: 1,
        nodes: [
          { id: 'a', kind: 'db' },
          { id: 'b', kind: 'client' },
        ],
        edges: [{ from: 'a', to: 'b' }],
      }),
    );
    const a = parseArchitecture({
      version: 1,
      nodes: [{ id: 'a', kind: 'service', params: { instances: 999, concurrency: 'x' } }],
      edges: [],
    });
    assert.equal(a.nodes[0]!.params.instances, 50);
    assert.equal(a.nodes[0]!.params.concurrency, 16);
  });
  test('share links round-trip, including non-ASCII names', () => {
    const a = { ...SCENARIOS[0]!.arch, name: 'Équipe ✦ test' };
    assert.deepEqual(decodeArchitecture(encodeArchitecture(a)), parseArchitecture(a));
  });
});
