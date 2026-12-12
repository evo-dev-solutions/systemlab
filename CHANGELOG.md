# Changelog

All notable changes to this project are documented here. Format: [Keep a Changelog](https://keepachangelog.com), versioning: SemVer.

## [1.1.0] - 2026-12-13

### Added

- Ten more interface languages (es, es-419, pt, it, de, sv, no, ar, ja, zh), chosen from a language menu or `?lang=`; Arabic is laid out right to left, the diagram stays left to right.

### Fixed

- Right-to-left pages no longer scroll sideways (skip link and canvas grid were overflowing).

## [1.0.0] - 2026-12-05

### Added

- Drag-and-drop architecture canvas (SVG): clients, rate limiter, load balancer, services, cache, queue, database; pan, zoom, pinch, keyboard control.
- Deterministic discrete-event simulation in a Web Worker: Poisson traffic (steady, ramp, spikes, waves), worker pools, queues, timeouts, token buckets, least-connections balancing, cache hit ratio, connection pools, read replicas and failover, async queues with retries, threshold autoscaling.
- Live metrics clearly labelled as simulated: throughput, p50/p95/p99, errors by code, per-component load, queue, memory and replication state; animated request particles.
- Failure injection on any component, with an event log.
- Six guided scenarios with measurable goals and reference solutions, verified by tests.
- Side-by-side comparison of two architectures under identical traffic.
- JSON export/import with validation, shareable links, local autosave.
- English interface by default with a French switch (`?lang=fr`); dark and light themes; responsive layout.
