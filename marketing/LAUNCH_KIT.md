# SystemLab launch kit (drafts, not posted)

Live: https://evo-dev-solutions.netlify.app/systemlab/ · Code: https://github.com/evo-dev-solutions/systemlab

## One-liner

SystemLab: draw a distributed architecture, then watch a live simulation break it. Load balancers, caches, replicas, queues, failures. All in the browser.

## Short post (X / Bluesky / Mastodon)

I built a system design playground that runs a real discrete-event simulation in your browser.

Drag in a load balancer, a cache, read replicas or a queue, crank traffic to 2,400 req/s, kill a server and watch p95 react.

6 guided scenarios, each with a goal to hit. Open source.
https://evo-dev-solutions.netlify.app/systemlab/

## LinkedIn

System design interviews and architecture reviews are full of diagrams that never move. SystemLab makes them move.

- Draw clients, services, caches, queues and databases
- Run a deterministic discrete-event simulation (Web Worker, seeded)
- Inject failures and watch failover, autoscaling and load shedding
- Compare two designs under identical traffic

Every metric is labelled "simulated": it is a model for reasoning about queueing and failure modes, not a benchmark.

## Show HN

Show HN: SystemLab – simulate distributed architectures in the browser

A discrete-event simulator with an SVG canvas. Components are modelled simply (worker pools, token buckets, connection pools, replicas with failover, async queues) but enough to show saturation, cascading slowness, cache stampedes and the value of shedding load. Scenarios are tested: each starts broken and its reference fix must meet the goal in CI.

## Suggested GitHub topics

system-design, distributed-systems, simulation, discrete-event-simulation, architecture, education, typescript, web-worker
