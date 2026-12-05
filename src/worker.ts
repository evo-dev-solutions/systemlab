// Runs the simulation off the main thread and streams snapshots back.
import { runHeadless, Simulation, type Window } from './sim/engine';
import type { Architecture } from './sim/model';

export type ToWorker =
  | { type: 'load'; arch: Architecture; seed: number; failure?: { node: string; at: number } }
  | { type: 'play' }
  | { type: 'pause' }
  | { type: 'speed'; speed: number }
  | { type: 'down'; id: string; down: boolean }
  | { type: 'compare'; a: Architecture; b: Architecture; seconds: number; failure?: { node: string; at: number } };

export type FromWorker =
  | { type: 'snapshot'; snap: ReturnType<Simulation['snapshot']>; running: boolean; history: Window[] }
  | { type: 'compare'; a: Window[]; b: Window[] };

const scope = self as unknown as { onmessage: ((e: MessageEvent<ToWorker>) => void) | null; postMessage(m: FromWorker): void };

let sim: Simulation | null = null;
let running = false;
let speed = 1;
let last = performance.now();
let sentHistory = 0;

function post(): void {
  if (!sim) return;
  const history = sim.history.slice(sentHistory);
  sentHistory = sim.history.length;
  scope.postMessage({ type: 'snapshot', snap: sim.snapshot(), running, history });
}

scope.onmessage = (e) => {
  const m = e.data;
  switch (m.type) {
    case 'load':
      sim = new Simulation(m.arch, m.seed);
      if (m.failure) {
        const f = m.failure;
        sim.after(f.at * 1000, () => sim?.setDown(f.node, true));
      }
      sentHistory = 0;
      last = performance.now();
      post();
      break;
    case 'play':
      running = true;
      last = performance.now();
      break;
    case 'pause':
      running = false;
      post();
      break;
    case 'speed':
      speed = m.speed;
      break;
    case 'down':
      sim?.setDown(m.id, m.down);
      post();
      break;
    case 'compare': {
      const fail = m.failure ? [{ id: m.failure.node, at: m.failure.at }] : [];
      scope.postMessage({ type: 'compare', a: runHeadless(m.a, m.seconds, 42, fail), b: runHeadless(m.b, m.seconds, 42, fail) });
      break;
    }
  }
};

setInterval(() => {
  const now = performance.now();
  // Cap the step so a background tab does not try to catch up minutes of simulated traffic at once.
  const dt = Math.min(250, now - last) * speed;
  last = now;
  if (running && sim) {
    sim.advance(sim.now + dt);
    post();
  }
}, 50);
