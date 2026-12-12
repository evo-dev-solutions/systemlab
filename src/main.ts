import { summarize, type NodeStats, type SimEvent, type Window } from './sim/engine';
import {
  canConnect,
  decodeArchitecture,
  defaultParams,
  encodeArchitecture,
  NODE_KINDS,
  PARAMS,
  parseArchitecture,
  clampParam,
  DEFAULT_TRAFFIC,
  type Architecture,
  type NodeKind,
  type NodeSpec,
  type TrafficPattern,
} from './sim/model';
import { cloneArch, goalMet, SCENARIOS, scenario, type Scenario } from './sim/scenarios';
import { LANG_NAMES, LANGS, applyStatic, detectLang, fmtNum, getLang, isLang, setLang, t, type I18nKey } from './i18n';
import { Canvas, NODE_H, NODE_W, type Selection } from './ui/canvas';
import { icon } from './ui/icons';
import { lineChart, sparkline } from './ui/chart';
import type { FromWorker, ToWorker } from './worker';

// ---------- bootstrap ----------
setLang(detectLang(), false);
applyStatic();

const $ = <T extends HTMLElement = HTMLElement>(sel: string): T => {
  const el = document.querySelector<T>(sel);
  if (!el) throw new Error(`missing ${sel}`);
  return el;
};
const esc = (s: string): string =>
  s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);
const store = {
  get(k: string): string | null {
    try {
      return localStorage.getItem(k);
    } catch {
      return null;
    }
  },
  set(k: string, v: string): void {
    try {
      localStorage.setItem(k, v);
    } catch {
      /* storage unavailable */
    }
  },
};

const state = {
  arch: cloneArch(SCENARIOS[0]!.arch),
  scenario: SCENARIOS[0] as Scenario | null,
  sel: null as Selection,
  running: false,
  speed: 1,
  history: [] as Window[],
  stats: new Map<string, NodeStats>(),
  events: [] as SimEvent[],
  simNow: 0,
  compareA: null as Architecture | null,
  compareB: null as Architecture | null,
};

const worker = new Worker('assets/worker.js');
const send = (m: ToWorker): void => worker.postMessage(m);

const canvas = new Canvas($<SVGSVGElement & HTMLElement>('#canvas') as unknown as SVGSVGElement, {
  select: (sel) => select(sel),
  moved: (id, x, y, done) => {
    canvas.moveNode(id, x, y);
    if (done) persist();
  },
  connect: (from, to) => connect(from, to),
  dropKind: (kind, x, y) => addNode(kind as NodeKind, x, y),
});

// ---------- simulation lifecycle ----------
function reload(): void {
  state.history = [];
  state.events = [];
  state.stats.clear();
  state.simNow = 0;
  canvas.clearParticles();
  const failure =
    state.scenario?.failure && state.arch.nodes.some((n) => n.id === state.scenario!.failure!.node)
      ? state.scenario.failure
      : undefined;
  send({ type: 'load', arch: state.arch, seed: 42, ...(failure ? { failure } : {}) });
  if (state.running) send({ type: 'play' });
  renderLog();
  renderMetrics();
  renderGoal();
}

let reloadTimer = 0;
function scheduleReload(): void {
  clearTimeout(reloadTimer);
  reloadTimer = window.setTimeout(reload, 250);
}

function setRunning(on: boolean): void {
  state.running = on;
  send({ type: on ? 'play' : 'pause' });
  document.body.classList.toggle('running', on);
  $('#btn-play').setAttribute('aria-pressed', String(on));
  $('#play-label').textContent = t(on ? 'ctl.pause' : 'ctl.play');
}

worker.onmessage = (e: MessageEvent<FromWorker>) => {
  const m = e.data;
  if (m.type === 'compare') return renderCompare(m.a, m.b);
  const s = m.snap;
  state.simNow = s.t;
  if (m.history.length) {
    state.history.push(...m.history);
    if (state.history.length > 900) state.history.splice(0, state.history.length - 900);
    renderMetrics();
    renderGoal();
  }
  for (const n of s.nodes) state.stats.set(n.id, n);
  if (s.nodes.length) canvas.setStats(s.nodes);
  if (s.particles.length) canvas.addParticles(s.particles);
  if (s.events.length) {
    state.events.push(...s.events);
    renderLog();
  }
  $('#clock').textContent = clock(s.t);
  if (state.sel?.type === 'node' && m.history.length) renderLiveStats();
};

const clock = (ms: number): string => {
  const s = Math.floor(ms / 1000);
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
};

// ---------- editing ----------
let seq = 1;
function newId(kind: NodeKind): string {
  let id: string;
  do id = `${kind}-${seq++}`;
  while (state.arch.nodes.some((n) => n.id === id));
  return id;
}

function structural(): void {
  canvas.setArch(state.arch);
  $('#empty').hidden = state.arch.nodes.length > 0;
  persist();
  scheduleReload();
}

function addNode(kind: NodeKind, x?: number, y?: number): void {
  const c = canvas.center();
  const count = state.arch.nodes.filter((n) => n.kind === kind).length;
  const node: NodeSpec = {
    id: newId(kind),
    kind,
    label: `${t(`kind.${kind}` as I18nKey)}${count ? ` ${count + 1}` : ''}`,
    x: Math.round((x ?? c.x - NODE_W / 2 + (state.arch.nodes.length % 4) * 24) / 12) * 12,
    y: Math.round((y ?? c.y - NODE_H / 2 + (state.arch.nodes.length % 4) * 24) / 12) * 12,
    params: defaultParams(kind),
  };
  state.arch.nodes.push(node);
  structural();
  select({ type: 'node', id: node.id });
  canvas.focusNode(node.id);
}

function connect(from: string, to: string): void {
  const a = state.arch.nodes.find((n) => n.id === from);
  const b = state.arch.nodes.find((n) => n.id === to);
  if (!a || !b) return;
  if (!canConnect(a.kind, b.kind)) return toast(t('toast.cantConnect', { from: a.label, to: b.label }));
  if (state.arch.edges.some((e) => e.from === from && e.to === to)) return toast(t('toast.exists'));
  const id = `${from}->${to}`;
  state.arch.edges.push({ id, from, to, latency: a.kind === 'client' ? 20 : 1 });
  structural();
  select({ type: 'edge', id });
}

function removeSelected(): void {
  const sel = state.sel;
  if (!sel) return;
  if (sel.type === 'node') {
    state.arch.nodes = state.arch.nodes.filter((n) => n.id !== sel.id);
    state.arch.edges = state.arch.edges.filter((e) => e.from !== sel.id && e.to !== sel.id);
  } else state.arch.edges = state.arch.edges.filter((e) => e.id !== sel.id);
  select(null);
  structural();
}

function toggleFailure(id: string): void {
  const s = state.stats.get(id);
  const down = !(s?.down || s?.primaryUp === false);
  send({ type: 'down', id, down });
  if (!state.running) setRunning(true);
}

function persist(): void {
  store.set('systemlab:arch', JSON.stringify({ arch: state.arch, scenario: state.scenario?.id ?? null }));
}

function loadArch(arch: Architecture, sc: Scenario | null, refit = true): void {
  state.arch = arch;
  state.scenario = sc;
  select(null);
  canvas.setArch(arch, refit);
  $('#empty').hidden = arch.nodes.length > 0;
  $<HTMLInputElement>('#arch-name').value = sc ? t(`sc.${sc.id}.name` as I18nKey) : arch.name;
  syncTraffic();
  persist();
  reload();
}

// ---------- selection & inspector ----------
function select(sel: Selection): void {
  state.sel = sel;
  canvas.select(sel);
  renderInspector();
}

function renderInspector(): void {
  const box = $('#inspector');
  const sel = state.sel;
  if (!sel) {
    box.innerHTML = `<p class="muted">${esc(t('insp.empty'))}</p><p class="muted"><small>${esc(t('help.keys'))}</small></p>`;
    return;
  }
  if (sel.type === 'edge') {
    const e = state.arch.edges.find((x) => x.id === sel.id);
    if (!e) return select(null);
    const from = state.arch.nodes.find((n) => n.id === e.from)?.label ?? e.from;
    const to = state.arch.nodes.find((n) => n.id === e.to)?.label ?? e.to;
    box.innerHTML = `<div class="insp-head"><div><b>${esc(t('insp.edge'))}</b><small>${esc(from)} → ${esc(to)}</small></div></div>
      <label class="field"><span>${esc(t('insp.latency'))}</span><input type="number" id="edge-lat" min="0" max="1000" step="1" value="${e.latency}"></label>
      <div class="row"><button class="btn danger" id="insp-del">${esc(t('insp.delete'))}</button></div>`;
    $<HTMLInputElement>('#edge-lat').addEventListener('input', (ev) => {
      const v = Number((ev.target as HTMLInputElement).value);
      if (!Number.isFinite(v)) return;
      e.latency = Math.min(1000, Math.max(0, v));
      canvas.setArch(state.arch);
      persist();
      scheduleReload();
    });
    $('#insp-del').addEventListener('click', removeSelected);
    return;
  }
  const n = state.arch.nodes.find((x) => x.id === sel.id);
  if (!n) return select(null);
  const fields = PARAMS[n.kind]
    .map((d) => {
      const v = n.params[d.key];
      const label = esc(t(`param.${d.key}` as I18nKey));
      if (d.type === 'bool')
        return `<label class="field check"><input type="checkbox" data-param="${d.key}" ${v ? 'checked' : ''}><span>${label}</span></label>`;
      if (d.type === 'enum')
        return `<label class="field"><span>${label}</span><select data-param="${d.key}">${d.options!.map((o) => `<option value="${o}" ${o === v ? 'selected' : ''}>${esc(t(`opt.${o}` as I18nKey))}</option>`).join('')}</select></label>`;
      return `<label class="field"><span>${label}</span><input type="number" data-param="${d.key}" min="${d.min}" max="${d.max}" step="${d.step}" value="${v}"></label>`;
    })
    .join('');
  const down = state.stats.get(n.id)?.down;
  box.innerHTML = `<div class="insp-head">${icon(n.kind, 26)}<div><b>${esc(t(`kind.${n.kind}` as I18nKey))}</b><small>${esc(t(`kinddesc.${n.kind}` as I18nKey))}</small></div></div>
    <label class="field"><span>${esc(t('insp.label'))}</span><input type="text" id="node-label" maxlength="40" value="${esc(n.label)}"></label>
    ${fields}
    <h2 class="section-title">${esc(t('insp.live'))}</h2>
    <div class="stats" id="live-stats"></div>
    <div class="row">
      ${n.kind !== 'client' ? `<button class="btn ${down ? 'primary' : 'danger'}" id="insp-fail">${esc(t(down ? 'insp.recover' : 'insp.fail'))}</button>` : ''}
      <button class="btn" id="insp-del">${esc(t('insp.delete'))}</button>
    </div>`;
  $<HTMLInputElement>('#node-label').addEventListener('input', (ev) => {
    n.label = (ev.target as HTMLInputElement).value.slice(0, 40) || t(`kind.${n.kind}` as I18nKey);
    canvas.setArch(state.arch);
    persist();
  });
  box.querySelectorAll<HTMLInputElement | HTMLSelectElement>('[data-param]').forEach((input) => {
    input.addEventListener('change', () => {
      const def = PARAMS[n.kind].find((d) => d.key === input.dataset.param)!;
      const raw =
        input instanceof HTMLInputElement && input.type === 'checkbox'
          ? input.checked
          : input instanceof HTMLSelectElement
            ? input.value
            : Number(input.value);
      n.params[def.key] = clampParam(def, raw);
      if (input instanceof HTMLInputElement && input.type === 'number') input.value = String(n.params[def.key]);
      canvas.setArch(state.arch);
      persist();
      scheduleReload();
    });
  });
  box.querySelector('#insp-fail')?.addEventListener('click', () => {
    toggleFailure(n.id);
    setTimeout(renderInspector, 120);
  });
  $('#insp-del').addEventListener('click', removeSelected);
  renderLiveStats();
}

function renderLiveStats(): void {
  const box = document.getElementById('live-stats');
  if (!box || state.sel?.type !== 'node') return;
  const s = state.stats.get(state.sel.id);
  if (!s) {
    box.innerHTML = `<div><small>${esc(t('stat.load'))}</small><b>—</b></div>`;
    return;
  }
  const cells: [I18nKey, string][] = [];
  if (s.kind !== 'client') cells.push(['stat.load', `${Math.round(s.load * 100)}%`]);
  cells.push(['stat.handled', fmtNum(s.handled)]);
  if (s.kind !== 'client') cells.push(['stat.errors', fmtNum(s.errors)]);
  if (s.queue !== undefined && ['service', 'db'].includes(s.kind)) cells.push(['stat.queue', fmtNum(s.queue)]);
  if (s.instances !== undefined) cells.push(['stat.instances', String(s.instances)]);
  if (s.memMb !== undefined) cells.push(['stat.mem', `${fmtNum(s.memMb)} MB`]);
  if (s.hitRate !== undefined) cells.push(['stat.hit', `${Math.round(s.hitRate * 100)}%`]);
  if (s.primaryUp !== undefined) cells.push(['stat.primary', t(s.primaryUp ? 'stat.up' : 'stat.downWord')]);
  if (s.replicas !== undefined) cells.push(['stat.replicas', String(s.replicas)]);
  if (s.tokens !== undefined) cells.push(['stat.tokens', fmtNum(s.tokens)]);
  if (s.lag !== undefined) cells.push(['stat.lag', fmtNum(s.lag)]);
  box.innerHTML = cells.map(([k, v]) => `<div><small>${esc(t(k))}</small><b>${esc(v)}</b></div>`).join('');
  const fail = document.getElementById('insp-fail');
  if (fail) {
    const down = s.down || s.primaryUp === false;
    fail.textContent = t(down ? 'insp.recover' : 'insp.fail');
    fail.className = `btn ${down ? 'primary' : 'danger'}`;
  }
}

// ---------- metrics, goal, log ----------
function errCount(w: Window): number {
  return w.errors['429'] + w.errors['502'] + w.errors['503'] + w.errors['504'];
}

function renderMetrics(): void {
  const h = state.history.slice(-60);
  const last = h.at(-1);
  const err = last ? errCount(last) : 0;
  const total = last ? last.ok + err : 0;
  const errPct = total ? (err / total) * 100 : 0;
  const errTitle = last
    ? Object.entries(last.errors)
        .map(([c, n]) => `${c}: ${n}`)
        .join(' · ')
    : '';
  const tile = (label: string, value: string, unit: string, spark: string, cls = '', title = ''): string =>
    `<div class="metric ${cls}" title="${esc(title)}"><small>${esc(label)}</small><b>${esc(value)}</b><em>${esc(unit)}</em>${spark}</div>`;
  $('#metrics').innerHTML = [
    tile(
      t('metric.throughput'),
      last ? fmtNum(last.ok) : '—',
      t('unit.rps'),
      sparkline(
        h.map((w) => w.ok),
        '',
      ),
      '',
      last ? `${fmtNum(last.offered)} ${t('metric.offered')}` : '',
    ),
    tile(t('metric.p50'), last ? fmtNum(last.p50) : '—', t('unit.ms'), '', 'opt'),
    tile(
      t('metric.p95'),
      last ? fmtNum(last.p95) : '—',
      t('unit.ms'),
      sparkline(
        h.map((w) => w.p95),
        'amber',
      ),
      last && last.p95 > 500 ? 'bad' : '',
    ),
    tile(t('metric.p99'), last ? fmtNum(last.p99) : '—', t('unit.ms'), '', 'opt'),
    tile(
      t('metric.errors'),
      last ? `${fmtNum(errPct, 1)}` : '—',
      '%',
      sparkline(
        h.map((w) => errCount(w)),
        'red',
      ),
      errPct > 1 ? 'bad' : '',
      errTitle,
    ),
  ].join('');
}

function goalChips(sc: Scenario, m?: { p95: number; errorRate: number; rps: number }): string {
  const chips: string[] = [];
  const cls = (ok: boolean): string => (m ? (ok ? 'ok' : 'ko') : '');
  if (sc.goal.p95 !== undefined)
    chips.push(`<span class="chip ${cls(!!m && m.p95 <= sc.goal.p95)}">${esc(t('goal.p95', { v: sc.goal.p95 }))}</span>`);
  if (sc.goal.errorRate !== undefined)
    chips.push(
      `<span class="chip ${cls(!!m && m.errorRate <= sc.goal.errorRate)}">${esc(t('goal.errors', { v: fmtNum(sc.goal.errorRate * 100) }))}</span>`,
    );
  if (sc.goal.minRps !== undefined)
    chips.push(
      `<span class="chip ${cls(!!m && m.rps >= sc.goal.minRps)}">${esc(t('goal.rps', { v: fmtNum(sc.goal.minRps) }))}</span>`,
    );
  return chips.join('');
}

function renderGoal(): void {
  const card = $('#goal-card');
  const sc = state.scenario;
  if (!sc) {
    card.hidden = true;
    return;
  }
  card.hidden = false;
  const measured = state.history.slice(5);
  const enough = measured.length >= 10;
  const m = enough ? summarize(measured) : undefined;
  const met = m ? goalMet(sc.goal, m) : false;
  const status = !enough
    ? `<b>${esc(t('sc.warming'))}</b>`
    : `<b class="${met ? 'ok' : 'ko'}">${esc(t(met ? 'sc.met' : 'sc.notMet'))}</b>`;
  card.innerHTML = `<h3>${esc(t(`sc.${sc.id}.name` as I18nKey))}</h3><p>${esc(t(`sc.${sc.id}.text` as I18nKey))}${sc.failure ? ` ${esc(t('sc.failure', { s: sc.failure.at }))}` : ''}</p>
    <div class="chips">${goalChips(sc, m)}</div>
    <div class="goal-status">${status}<button class="btn" id="btn-solve">${esc(t('sc.solution'))}</button></div>`;
  $('#btn-solve').addEventListener('click', () => {
    loadArch(sc.solve(scenario(sc.id)!.arch), sc, false);
    setRunning(true);
    toast(t('toast.solution'));
  });
}

function renderLog(): void {
  const list = $('#log');
  if (!state.events.length) {
    list.innerHTML = `<li class="empty-note">${esc(t('log.empty'))}</li>`;
    return;
  }
  list.innerHTML = state.events
    .slice(-40)
    .reverse()
    .map((e) => `<li><time>${clock(e.t)}</time><span>${esc(t(e.key as I18nKey, e.vars))}</span></li>`)
    .join('');
}

// ---------- palette ----------
function renderPalette(): void {
  $('#palette').innerHTML = NODE_KINDS.map(
    (k) =>
      `<li draggable="true" tabindex="0" role="button" data-kind="${k}" aria-label="${esc(t(`kind.${k}` as I18nKey))}">${icon(k)}<span><b>${esc(t(`kind.${k}` as I18nKey))}</b><small>${esc(t(`kinddesc.${k}` as I18nKey))}</small></span></li>`,
  ).join('');
}
$('#palette').addEventListener('dragstart', (e) => {
  const li = (e.target as HTMLElement).closest<HTMLElement>('[data-kind]');
  if (li && e.dataTransfer) {
    e.dataTransfer.setData('text/x-systemlab-kind', li.dataset.kind!);
    e.dataTransfer.effectAllowed = 'copy';
  }
});
$('#palette').addEventListener('click', (e) => {
  const li = (e.target as HTMLElement).closest<HTMLElement>('[data-kind]');
  if (li) addNode(li.dataset.kind as NodeKind);
});
$('#palette').addEventListener('keydown', (e) => {
  const li = (e.target as HTMLElement).closest<HTMLElement>('[data-kind]');
  if (li && (e.key === 'Enter' || e.key === ' ')) {
    e.preventDefault();
    addNode(li.dataset.kind as NodeKind);
  }
});

// ---------- traffic ----------
function syncTraffic(): void {
  const tr = state.arch.traffic;
  $<HTMLInputElement>('#t-rps').value = String(tr.rps);
  $<HTMLSelectElement>('#t-pattern').value = tr.pattern;
  $<HTMLInputElement>('#t-read').value = String(Math.round(tr.readRatio * 100));
  $('#t-read-out').textContent = `${Math.round(tr.readRatio * 100)}%`;
}
$('#t-rps').addEventListener('change', (e) => {
  const v = Number((e.target as HTMLInputElement).value);
  state.arch.traffic.rps = Number.isFinite(v) ? Math.min(20000, Math.max(1, Math.round(v))) : DEFAULT_TRAFFIC.rps;
  syncTraffic();
  persist();
  scheduleReload();
});
$('#t-pattern').addEventListener('change', (e) => {
  state.arch.traffic.pattern = (e.target as HTMLSelectElement).value as TrafficPattern;
  persist();
  scheduleReload();
});
$('#t-read').addEventListener('input', (e) => {
  state.arch.traffic.readRatio = Number((e.target as HTMLInputElement).value) / 100;
  $('#t-read-out').textContent = `${Math.round(state.arch.traffic.readRatio * 100)}%`;
  persist();
  scheduleReload();
});

// ---------- dock controls ----------
$('#btn-play').addEventListener('click', () => setRunning(!state.running));
$('#btn-reset').addEventListener('click', () => reload());
document.querySelectorAll<HTMLButtonElement>('.speed [data-speed]').forEach((b) =>
  b.addEventListener('click', () => {
    state.speed = Number(b.dataset.speed);
    canvas.speed = state.speed;
    send({ type: 'speed', speed: state.speed });
    document.querySelectorAll('.speed [data-speed]').forEach((x) => x.setAttribute('aria-checked', String(x === b)));
  }),
);
$('#z-in').addEventListener('click', () => canvas.zoomBy(1.2));
$('#z-out').addEventListener('click', () => canvas.zoomBy(1 / 1.2));
$('#z-fit').addEventListener('click', () => canvas.fit());
$<HTMLInputElement>('#arch-name').addEventListener('change', (e) => {
  state.arch.name = (e.target as HTMLInputElement).value.slice(0, 80) || 'Untitled';
  persist();
});

// ---------- scenarios ----------
function renderScenarioList(): void {
  $('#scenario-list').innerHTML = SCENARIOS.map(
    (sc, i) =>
      `<li><b><span class="num">${String(i + 1).padStart(2, '0')}</span>${esc(t(`sc.${sc.id}.name` as I18nKey))}</b><p>${esc(t(`sc.${sc.id}.text` as I18nKey))}</p><div class="chips">${goalChips(sc)}</div><button class="btn primary" data-sc="${sc.id}">${esc(t('sc.load'))}</button></li>`,
  ).join('');
}
$('#btn-scenarios').addEventListener('click', () => {
  renderScenarioList();
  $<HTMLDialogElement>('#dlg-scenarios').showModal();
});
$('#scenario-list').addEventListener('click', (e) => {
  const b = (e.target as HTMLElement).closest<HTMLElement>('[data-sc]');
  const sc = b && scenario(b.dataset.sc!);
  if (!sc) return;
  $<HTMLDialogElement>('#dlg-scenarios').close();
  loadArch(cloneArch(sc.arch), sc);
  history.replaceState(null, '', `${location.pathname}?s=${sc.id}${getLang() === 'en' ? '' : `&lang=${getLang()}`}`);
  setRunning(true);
});
document
  .querySelectorAll<HTMLElement>('[data-close]')
  .forEach((b) => b.addEventListener('click', () => b.closest('dialog')?.close()));

// ---------- compare ----------
function slotText(a: Architecture | null): string {
  return a ? t('cmp.saved', { name: a.name || '—' }) : t('cmp.empty');
}
function renderSlots(): void {
  $('#slot-a').textContent = slotText(state.compareA);
  $('#slot-b').textContent = slotText(state.compareB);
  $<HTMLButtonElement>('#cmp-run').disabled = !(state.compareA && state.compareB);
}
const named = (): Architecture => ({
  ...cloneArch(state.arch),
  name: $<HTMLInputElement>('#arch-name').value || state.arch.name,
});
$('#btn-compare').addEventListener('click', () => {
  renderSlots();
  $<HTMLDialogElement>('#dlg-compare').showModal();
});
$('#save-a').addEventListener('click', () => {
  const a = named();
  if (state.compareB && a.name === state.compareB.name) a.name = `${a.name} (A)`;
  state.compareA = a;
  renderSlots();
});
$('#save-b').addEventListener('click', () => {
  const b = named();
  // Saving a variant of A under the same name: tell them apart.
  if (state.compareA && b.name === state.compareA.name) b.name = `${b.name} (B)`;
  state.compareB = b;
  renderSlots();
});
$('#cmp-run').addEventListener('click', () => {
  if (!state.compareA || !state.compareB) return;
  $('#cmp-result').innerHTML = `<p class="muted">${esc(t('cmp.running'))}</p>`;
  // Both runs share the same traffic so the comparison is fair: A's traffic applies to B.
  const b = { ...state.compareB, traffic: state.compareA.traffic };
  send({ type: 'compare', a: state.compareA, b, seconds: 60 });
});
function renderCompare(a: Window[], b: Window[]): void {
  const sa = summarize(a.slice(5));
  const sb = summarize(b.slice(5));
  const row = (label: string, x: string, y: string): string =>
    `<tr><td>${esc(label)}</td><td>${esc(x)}</td><td>${esc(y)}</td></tr>`;
  const xLabel = (i: number): string => `${i + 1}s`;
  $('#cmp-result').innerHTML = `
    <table><thead><tr><th></th><th>${esc(t('cmp.a'))}</th><th>${esc(t('cmp.b'))}</th></tr></thead><tbody>
    ${row(t('metric.throughput'), `${fmtNum(sa.rps)} ${t('unit.rps')}`, `${fmtNum(sb.rps)} ${t('unit.rps')}`)}
    ${row(t('metric.p95'), `${fmtNum(sa.p95)} ${t('unit.ms')}`, `${fmtNum(sb.p95)} ${t('unit.ms')}`)}
    ${row(t('metric.errors'), `${fmtNum(sa.errorRate * 100, 1)} %`, `${fmtNum(sb.errorRate * 100, 1)} %`)}
    </tbody></table>
    <div><p class="chart-title">${esc(t('chart.latency'))}</p>${lineChart(
      [
        { values: a.map((w) => w.p95), cls: 'a', label: 'A' },
        { values: b.map((w) => w.p95), cls: 'b', label: 'B' },
      ],
      { title: t('chart.latency'), xLabel },
    )}</div>
    <div><p class="chart-title">${esc(t('chart.throughput'))}</p>${lineChart(
      [
        { values: a.map((w) => w.ok), cls: 'a', label: 'A' },
        { values: b.map((w) => w.ok), cls: 'b', label: 'B' },
      ],
      { title: t('chart.throughput'), xLabel },
    )}</div>`;
}

// ---------- file menu ----------
const closeMenu = (): void => $<HTMLDetailsElement>('#file-menu').removeAttribute('open');
$('#m-new').addEventListener('click', () => {
  closeMenu();
  loadArch({ version: 1, name: 'Untitled', nodes: [], edges: [], traffic: { ...DEFAULT_TRAFFIC } }, null);
  history.replaceState(null, '', location.pathname + (getLang() === 'en' ? '' : `?lang=${getLang()}`));
});
$('#m-export').addEventListener('click', () => {
  closeMenu();
  const blob = new Blob([JSON.stringify(named(), null, 2)], { type: 'application/json' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = `${(named().name || 'architecture').replace(/[^\w-]+/g, '-').toLowerCase()}.systemlab.json`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  toast(t('toast.exported'));
});
$('#m-import').addEventListener('click', () => {
  closeMenu();
  $<HTMLInputElement>('#file-input').click();
});
$<HTMLInputElement>('#file-input').addEventListener('change', async (e) => {
  const file = (e.target as HTMLInputElement).files?.[0];
  (e.target as HTMLInputElement).value = '';
  if (!file) return;
  try {
    if (file.size > 1_000_000) throw new Error('file too large');
    loadArch(parseArchitecture(JSON.parse(await file.text())), null);
    toast(t('toast.imported'));
  } catch (err) {
    toast(t('toast.importFailed', { msg: err instanceof Error ? err.message : String(err) }));
  }
});
$('#m-share').addEventListener('click', async () => {
  closeMenu();
  const url = `${location.origin}${location.pathname}${getLang() === 'en' ? '' : `?lang=${getLang()}`}#a=${encodeArchitecture(named())}`;
  history.replaceState(null, '', url);
  try {
    await navigator.clipboard.writeText(url);
  } catch {
    /* the URL bar holds the link anyway */
  }
  toast(t('toast.copied'));
});
document.addEventListener('click', (e) => {
  if (!(e.target as Element).closest('#file-menu')) closeMenu();
});

// ---------- theme & language ----------
function applyTheme(theme: string): void {
  document.documentElement.dataset.theme = theme;
  store.set('systemlab:theme', theme);
}
$('#btn-theme').addEventListener('click', () => applyTheme(document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark'));

const langSelect = $<HTMLSelectElement>('#lang-select');
langSelect.replaceChildren(
  ...LANGS.map((l) => {
    const o = document.createElement('option');
    o.value = l;
    o.lang = l;
    o.textContent = LANG_NAMES[l];
    return o;
  }),
);
function updateLangButton(): void {
  langSelect.value = getLang();
  $('#lang-code').textContent = getLang().split('-')[0]!.toUpperCase();
}
langSelect.addEventListener('change', () => {
  if (!isLang(langSelect.value)) return;
  setLang(langSelect.value);
  applyStatic();
  updateLangButton();
  renderPalette();
  canvas.setArch(state.arch);
  if (state.stats.size) canvas.setStats([...state.stats.values()]);
  if (state.scenario) $<HTMLInputElement>('#arch-name').value = t(`sc.${state.scenario.id}.name` as I18nKey);
  $('#play-label').textContent = t(state.running ? 'ctl.pause' : 'ctl.play');
  renderInspector();
  renderMetrics();
  renderGoal();
  renderLog();
  const u = new URL(location.href);
  if (getLang() === 'en') u.searchParams.delete('lang');
  else u.searchParams.set('lang', getLang());
  history.replaceState(null, '', u.toString());
});

// ---------- keyboard ----------
document.addEventListener('keydown', (e) => {
  const tag = (e.target as HTMLElement).tagName;
  if (['INPUT', 'SELECT', 'TEXTAREA'].includes(tag) || document.querySelector('dialog[open]')) return;
  if (e.key === ' ' && !(e.target as Element).closest('[data-node],button,[role=button]')) {
    e.preventDefault();
    setRunning(!state.running);
  } else if ((e.key === 'Delete' || e.key === 'Backspace') && state.sel) {
    e.preventDefault();
    removeSelected();
  } else if ((e.key === 'f' || e.key === 'F') && state.sel?.type === 'node') {
    toggleFailure(state.sel.id);
    setTimeout(renderInspector, 120);
  } else if (e.key === 'r' || e.key === 'R') reload();
  else if (e.key === '+' || e.key === '=') canvas.zoomBy(1.2);
  else if (e.key === '-') canvas.zoomBy(1 / 1.2);
  else if (e.key === '0') canvas.fit();
  else if (e.key.startsWith('Arrow') && state.sel?.type === 'node') {
    e.preventDefault();
    const n = state.arch.nodes.find((x) => x.id === (state.sel as { id: string }).id);
    if (!n) return;
    const d = e.shiftKey ? 48 : 12;
    canvas.moveNode(
      n.id,
      n.x + (e.key === 'ArrowRight' ? d : e.key === 'ArrowLeft' ? -d : 0),
      n.y + (e.key === 'ArrowDown' ? d : e.key === 'ArrowUp' ? -d : 0),
    );
    persist();
  } else if (e.key === 'Escape') select(null);
});

// ---------- toast ----------
let toastTimer = 0;
function toast(msg: string): void {
  const el = $('#toast');
  el.textContent = msg;
  el.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = window.setTimeout(() => el.classList.remove('show'), 2600);
}

// ---------- start ----------
function initial(): { arch: Architecture; sc: Scenario | null } {
  const hash = new URLSearchParams(location.hash.slice(1)).get('a');
  if (hash) {
    try {
      return { arch: decodeArchitecture(hash), sc: null };
    } catch {
      toast(t('toast.badLink'));
    }
  }
  const sid = new URLSearchParams(location.search).get('s');
  const sc = sid ? scenario(sid) : undefined;
  if (sc) return { arch: cloneArch(sc.arch), sc };
  const saved = store.get('systemlab:arch');
  if (saved) {
    try {
      const o = JSON.parse(saved) as { arch: unknown; scenario: string | null };
      return { arch: parseArchitecture(o.arch), sc: o.scenario ? (scenario(o.scenario) ?? null) : null };
    } catch {
      /* ignore a corrupted save */
    }
  }
  return { arch: cloneArch(SCENARIOS[0]!.arch), sc: SCENARIOS[0]! };
}

applyTheme(store.get('systemlab:theme') ?? (matchMedia('(prefers-color-scheme: light)').matches ? 'light' : 'dark'));
updateLangButton();
renderPalette();
const start = initial();
requestAnimationFrame(() => loadArch(start.arch, start.sc));
if (!store.get('systemlab:onboarded')) {
  $('#onboard').hidden = false;
  $('#onboard-ok').addEventListener('click', () => {
    $('#onboard').hidden = true;
    $('#onboard-ok').blur();
    store.set('systemlab:onboarded', '1');
    setRunning(true);
  });
}

// Test and debugging hook.
(window as unknown as { __systemlab: unknown }).__systemlab = { state, setRunning, select, connect, addNode, reload };
