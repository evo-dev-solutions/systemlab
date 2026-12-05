# Architecture

SystemLab is a static site: TypeScript bundled by esbuild, no framework, no backend, no network calls.

```
index.html ── src/main.ts ─────────── UI controller (state, inspector, scenarios, compare, file menu)
                 │  ├─ ui/canvas.ts    SVG canvas: nodes, edges, pan/zoom, drag-to-connect, particles
                 │  ├─ ui/chart.ts     tiny SVG line charts and sparklines
                 │  └─ i18n.ts         English / French dictionaries
                 │
                 └─ postMessage ──▶ src/worker.ts ── sim/engine.ts   discrete-event simulation
                                                    sim/model.ts    data model, validation, share links
                                                    sim/scenarios.ts guided lessons + reference solutions
```

## The simulation engine

`sim/engine.ts` is a classic discrete-event simulator:

- A binary min-heap orders events by `(time, insertion order)`, so simultaneous events stay FIFO and runs are reproducible.
- A seeded PRNG (mulberry32) drives arrivals (Poisson), service times (exponential) and cache hits: **the same seed and diagram always give the same numbers**.
- Each request carries a continuation (`reply(ok, code)`). Components call each other through `forward(edge, req, reply)`, which adds the one-way network latency in both directions and samples particles for the animation.
- Time advances window by window (1 s of simulated time). At each boundary the engine records throughput, p50/p95/p99 latency, errors by code (429, 502, 503, 504) and per-component load, queue depth, memory and replication state.

| Component     | Model                                                                                                   |
| ------------- | ------------------------------------------------------------------------------------------------------- |
| Clients       | Poisson arrivals at `peak × pattern(t)`; reads vs writes by ratio                                       |
| Rate limiter  | Token bucket (`rate`, `burst`); empty bucket → 429                                                      |
| Load balancer | Round robin or least connections over healthy targets; no healthy target → 502                          |
| Service       | `instances × workers`, exponential CPU time, bounded queue (503), timeout (504), optional autoscaler    |
| Cache         | Read hit with probability `hitRatio`; misses and writes fall through; a dead cache is bypassed          |
| Queue         | Acknowledges producers immediately; `consumers` deliver to the next tier at their own pace, with retry  |
| Database      | Connection pool per node; reads go to replicas; losing the primary triggers promotion after `failoverS` |

A service holds its worker while it waits on downstream calls (thread-per-request), which is what makes a slow database saturate the API in front of it, as in real systems.

## Simulated, not measured

All metrics are produced by this model from the parameters in the diagram. The UI labels them **Simulated** everywhere. They are useful to reason about queueing, saturation and failure modes, not to predict the exact behaviour of a specific production system.

## Scenarios

Each scenario in `sim/scenarios.ts` has a goal (p95, error rate, minimum throughput) and a reference solution. The unit tests run every scenario for 60 simulated seconds and assert that it **starts broken and that its solution meets the goal**, so lessons cannot silently rot when the engine changes.

## Worker protocol

`main.ts` sends `load`, `play`, `pause`, `speed`, `down` (failure injection) and `compare`. The worker advances the simulation every 50 ms of real time (capped at 250 ms per step, times the speed factor) and streams snapshots: the latest window, per-component stats, sampled particles and events (failures, failovers, autoscaling).
