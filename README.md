<div align="center">

# SystemLab

**Draw a distributed architecture. Break it. Fix it.**

A system design playground with a real discrete-event simulation running in your browser: load balancers, caches, read replicas, queues, rate limits, autoscaling and failures.

[**▶ Open the live demo**](https://evo-dev-solutions.netlify.app/systemlab/) · [Architecture](docs/ARCHITECTURE.md) · [Changelog](CHANGELOG.md)

[![CI](https://github.com/evo-dev-solutions/systemlab/actions/workflows/ci.yml/badge.svg)](https://github.com/evo-dev-solutions/systemlab/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/license-MIT-5ee7ff.svg)](LICENSE)
![TypeScript](https://img.shields.io/badge/TypeScript-strict-3178c6.svg)
![No dependencies at runtime](https://img.shields.io/badge/runtime%20deps-0-5af2a6.svg)

<img src="docs/screenshot-incident.jpg" alt="SystemLab: three API servers behind a load balancer, one of them down, with live simulated metrics" width="100%">

</div>

> **Every number in SystemLab is simulated.** Metrics come from a deterministic model of your diagram, not from real infrastructure. They are meant to build intuition about queueing, saturation and failure modes.

## What you can do

|                             |                                                                                                                                                                           |
| --------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 🧱 **Build**                | Drag clients, rate limiters, load balancers, services, caches, queues and databases onto a canvas and connect them.                                                       |
| 🚦 **Generate traffic**     | Steady, ramp, spikes or waves, up to 20,000 req/s, with a read/write mix.                                                                                                 |
| 📈 **Watch it live**        | Throughput, p50/p95/p99 latency and errors by code, plus load, queue depth, memory and replication state for every component. Requests flow as particles along the wires. |
| 💥 **Inject failures**      | Kill any component and watch load balancers route around it, replicas get promoted, queues buffer and autoscalers react.                                                  |
| 🎓 **Learn with scenarios** | Six guided problems (one server, losing a server, slow database, failover, traffic spike, write bursts), each with a measurable goal and a reference solution.            |
| ⚖️ **Compare**              | Run two architectures for 60 simulated seconds under identical traffic, side by side.                                                                                     |
| 🔗 **Share**                | Export/import JSON, or copy a link that contains the whole diagram.                                                                                                       |
| 🌍 **English & French**     | English by default, one click to switch to French (`?lang=fr`).                                                                                                           |
| ♿ **Accessible**           | Keyboard shortcuts, focusable components, ARIA labels, reduced-motion support, dark and light themes.                                                                     |

<img src="docs/screenshot-compare.jpg" alt="Comparison of one server against the scaled-out solution: latency and throughput charts" width="100%">

## How the simulation works

A seeded discrete-event engine (`src/sim/engine.ts`) runs in a Web Worker. Requests arrive as a Poisson process; each component is a small queueing model (worker pools with bounded queues and timeouts, token buckets, connection pools, replicas with failover, async consumers). The same diagram and seed always produce the same numbers. Details in [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md).

The scenarios are tested: CI runs each one for 60 simulated seconds and checks that it **starts broken and that its reference solution meets the goal**.

## Keyboard

`Space` run/pause · `Delete` remove selection · `F` fail/recover the selected component · `R` restart · arrows move the selection (`Shift` for bigger steps) · `+` / `-` / `0` zoom

## Development

Requires Node.js 22+.

```bash
npm install
npm run build        # bundles to dist/
npm test             # unit tests (engine, model, scenarios)
npm run test:e2e     # browser tests with Playwright (run `npx playwright install chromium` once)
npm run check        # everything CI runs
```

| Script                               | Purpose                                                                    |
| ------------------------------------ | -------------------------------------------------------------------------- |
| `npm run dev`                        | Rebuild on change                                                          |
| `npm run lint` / `npm run typecheck` | ESLint (typescript-eslint) and `tsc --noEmit`                              |
| `npx tsx scripts/screenshots.ts`     | Regenerates the README screenshots and social card (after `npm run build`) |

## Project structure

```
src/sim/       engine, data model and validation, scenarios
src/ui/        SVG canvas, charts, icons
src/worker.ts  simulation worker
src/main.ts    application controller
tests/         unit (node:test) and end-to-end (Playwright) tests
```

## Contributing & security

See [CONTRIBUTING.md](CONTRIBUTING.md) and [SECURITY.md](SECURITY.md).

## License

[MIT](LICENSE) © Evo Dev Solutions. Part of the [Evo Dev Solutions](https://evo-dev-solutions.netlify.app/) open-source collection.
