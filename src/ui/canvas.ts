// SVG canvas: renders the architecture, handles pan/zoom, dragging, connecting and request particles.
import type { NodeStats, Particle } from '../sim/engine';
import type { Architecture, EdgeSpec, NodeSpec } from '../sim/model';
import { t, fmtNum, type I18nKey } from '../i18n';
import { ICONS } from './icons';

export const NODE_W = 176;
export const NODE_H = 78;
const NS = 'http://www.w3.org/2000/svg';

export type Selection = { type: 'node'; id: string } | { type: 'edge'; id: string } | null;

export interface CanvasEvents {
  select(sel: Selection): void;
  moved(id: string, x: number, y: number, done: boolean): void;
  connect(from: string, to: string): void;
  dropKind(kind: string, x: number, y: number): void;
}

interface LiveParticle {
  el: SVGCircleElement;
  path: SVGPathElement;
  len: number;
  start: number;
  dur: number;
  back: boolean;
}

const esc = (s: string): string => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);

function svgEl<K extends keyof SVGElementTagNameMap>(
  tag: K,
  attrs: Record<string, string | number> = {},
): SVGElementTagNameMap[K] {
  const el = document.createElementNS(NS, tag);
  for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, String(v));
  return el;
}

export function edgePath(a: NodeSpec, b: NodeSpec): string {
  const x1 = a.x + NODE_W;
  const y1 = a.y + NODE_H / 2;
  const x2 = b.x;
  const y2 = b.y + NODE_H / 2;
  const dx = Math.max(40, Math.abs(x2 - x1) * 0.45);
  return `M${x1},${y1} C${x1 + dx},${y1} ${x2 - dx},${y2} ${x2},${y2}`;
}

export class Canvas {
  readonly view: SVGGElement;
  private edgesG: SVGGElement;
  private particlesG: SVGGElement;
  private nodesG: SVGGElement;
  private tempLine: SVGPathElement;
  private arch: Architecture | null = null;
  private sel: Selection = null;
  private tx = 0;
  private ty = 0;
  private k = 1;
  private live: LiveParticle[] = [];
  private pool: SVGCircleElement[] = [];
  private paths = new Map<string, { el: SVGPathElement; len: number }>();
  private raf = 0;
  speed = 1;

  constructor(
    readonly svg: SVGSVGElement,
    private ev: CanvasEvents,
  ) {
    svg.innerHTML = `<defs>
      <pattern id="grid-s" width="24" height="24" patternUnits="userSpaceOnUse"><path d="M24 0H0V24" class="grid-minor"/></pattern>
      <pattern id="grid" width="120" height="120" patternUnits="userSpaceOnUse"><rect width="120" height="120" fill="url(#grid-s)"/><path d="M120 0H0V120" class="grid-major"/></pattern>
      <marker id="arrow" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse"><path d="M0 0L10 5L0 10z" class="arrow-head"/></marker>
    </defs>`;
    this.view = svgEl('g', { class: 'view' });
    const bg = svgEl('rect', { x: -5000, y: -5000, width: 10000, height: 10000, fill: 'url(#grid)', class: 'bg' });
    this.edgesG = svgEl('g', { class: 'edges' });
    this.particlesG = svgEl('g', { class: 'particles', 'aria-hidden': 'true' });
    this.nodesG = svgEl('g', { class: 'nodes' });
    this.tempLine = svgEl('path', { class: 'temp-edge', d: '' });
    this.view.append(bg, this.edgesG, this.particlesG, this.nodesG, this.tempLine);
    svg.append(this.view);
    this.bind();
  }

  // ---------- coordinates ----------
  private apply(): void {
    this.view.setAttribute('transform', `translate(${this.tx},${this.ty}) scale(${this.k})`);
  }
  toWorld(clientX: number, clientY: number): { x: number; y: number } {
    const r = this.svg.getBoundingClientRect();
    return { x: (clientX - r.left - this.tx) / this.k, y: (clientY - r.top - this.ty) / this.k };
  }
  center(): { x: number; y: number } {
    const r = this.svg.getBoundingClientRect();
    return this.toWorld(r.left + r.width / 2, r.top + r.height / 2);
  }
  fit(): void {
    const nodes = this.arch?.nodes ?? [];
    const r = this.svg.getBoundingClientRect();
    if (!nodes.length || !r.width) {
      this.k = 1;
      this.tx = 40;
      this.ty = 40;
      return this.apply();
    }
    const minX = Math.min(...nodes.map((n) => n.x)) - 40;
    const minY = Math.min(...nodes.map((n) => n.y)) - 50;
    const maxX = Math.max(...nodes.map((n) => n.x + NODE_W)) + 40;
    const maxY = Math.max(...nodes.map((n) => n.y + NODE_H)) + 50;
    this.k = Math.min(1.25, Math.max(0.35, Math.min(r.width / (maxX - minX), r.height / (maxY - minY))));
    this.tx = (r.width - (maxX - minX) * this.k) / 2 - minX * this.k;
    this.ty = (r.height - (maxY - minY) * this.k) / 2 - minY * this.k;
    this.apply();
  }
  zoomBy(f: number, cx?: number, cy?: number): void {
    const r = this.svg.getBoundingClientRect();
    const px = cx ?? r.left + r.width / 2;
    const py = cy ?? r.top + r.height / 2;
    const w = this.toWorld(px, py);
    this.k = Math.min(2.5, Math.max(0.25, this.k * f));
    this.tx = px - r.left - w.x * this.k;
    this.ty = py - r.top - w.y * this.k;
    this.apply();
  }

  // ---------- rendering ----------
  setArch(arch: Architecture, refit = false): void {
    this.arch = arch;
    this.renderEdges();
    this.renderNodes();
    if (refit) this.fit();
    this.markSelection();
  }

  private renderEdges(): void {
    const a = this.arch!;
    const byId = new Map(a.nodes.map((n) => [n.id, n]));
    this.edgesG.textContent = '';
    this.paths.clear();
    for (const e of a.edges) {
      const from = byId.get(e.from);
      const to = byId.get(e.to);
      if (!from || !to) continue;
      const g = svgEl('g', { class: 'edge', 'data-edge': e.id });
      const d = edgePath(from, to);
      const hit = svgEl('path', { d, class: 'edge-hit' });
      const line = svgEl('path', { d, class: 'edge-line', 'marker-end': 'url(#arrow)' });
      g.append(hit, line);
      if (e.latency >= 5) {
        const lbl = svgEl('text', {
          class: 'edge-label',
          x: (from.x + NODE_W + to.x) / 2,
          y: (from.y + to.y) / 2 + NODE_H / 2 - 8,
        });
        lbl.textContent = `${e.latency} ms`;
        g.append(lbl);
      }
      this.edgesG.append(g);
      this.paths.set(e.id, { el: line, len: 0 });
    }
  }

  private renderNodes(): void {
    this.nodesG.textContent = '';
    for (const n of this.arch!.nodes) this.nodesG.append(this.nodeEl(n));
  }

  private nodeEl(n: NodeSpec): SVGGElement {
    const g = svgEl('g', {
      class: `node kind-${n.kind}`,
      'data-node': n.id,
      transform: `translate(${n.x},${n.y})`,
      tabindex: 0,
      role: 'button',
      'aria-label': `${n.label}, ${t(`kind.${n.kind}` as I18nKey)}`,
    });
    const badgeW = t('insp.down').length * 7.4 + 18;
    const stack = n.kind === 'service' ? Number(n.params.instances) : n.kind === 'db' ? 1 + Number(n.params.replicas) : 1;
    g.innerHTML = `
      <g class="stack">${stack > 1 ? `<rect x="10" y="-10" width="${NODE_W}" height="${NODE_H}" rx="12" class="card back"/>${stack > 2 ? `<rect x="5" y="-5" width="${NODE_W}" height="${NODE_H}" rx="12" class="card back"/>` : ''}` : ''}</g>
      <rect width="${NODE_W}" height="${NODE_H}" rx="12" class="card"/>
      <g class="ico" transform="translate(14,14)"><svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round">${ICONS[n.kind]}</svg></g>
      <text x="46" y="25" class="n-label">${esc(n.label.length > 16 ? n.label.slice(0, 15) + '…' : n.label)}</text>
      <text x="46" y="42" class="n-kind">${esc(t(`kind.${n.kind}` as I18nKey))}<tspan class="n-mult">${stack > 1 ? ` ×${stack}` : ''}</tspan></text>
      <rect x="14" y="54" width="${NODE_W - 28}" height="6" rx="3" class="bar-bg"/>
      <rect x="14" y="54" width="0" height="6" rx="3" class="bar"/>
      <text x="${NODE_W - 14}" y="72" class="n-stat" text-anchor="end"></text>
      <g class="down-badge" transform="translate(${NODE_W - 8 - badgeW},-11)"><rect width="${badgeW}" height="20" rx="10"/><text x="${badgeW / 2}" y="14" text-anchor="middle">${esc(t('insp.down'))}</text></g>
      ${n.kind !== 'db' ? `<circle cx="${NODE_W}" cy="${NODE_H / 2}" r="7" class="port" data-port="${n.id}"><title>→</title></circle>` : ''}`;
    return g;
  }

  setStats(stats: NodeStats[]): void {
    for (const s of stats) {
      const g = this.nodesG.querySelector<SVGGElement>(`[data-node="${CSS.escape(s.id)}"]`);
      if (!g) continue;
      g.classList.toggle('is-down', s.down || s.primaryUp === false);
      const bar = g.querySelector('.bar');
      const load = s.kind === 'client' ? 0 : s.load;
      bar?.setAttribute('width', String(Math.max(0, (NODE_W - 28) * load)));
      bar?.setAttribute('class', `bar ${load > 0.9 ? 'hot' : load > 0.7 ? 'warm' : ''}`);
      const stat = g.querySelector('.n-stat');
      if (stat) stat.textContent = this.statLine(s);
      const mult = g.querySelector('.n-mult');
      if (mult && s.instances !== undefined) mult.textContent = s.instances > 1 ? ` ×${s.instances}` : '';
      if (mult && s.replicas !== undefined) mult.textContent = s.replicas > 0 ? ` ×${s.replicas + 1}` : '';
    }
  }

  private statLine(s: NodeStats): string {
    if (s.kind === 'client') return '';
    const parts = [`${Math.round(s.load * 100)}%`];
    if (s.kind === 'cache' && s.hitRate !== undefined) parts.push(`${t('stat.hit')} ${Math.round(s.hitRate * 100)}%`);
    else if (s.queue) parts.push(`${t('stat.queue')} ${fmtNum(s.queue)}`);
    return parts.join(' · ');
  }

  // ---------- particles ----------
  addParticles(ps: Particle[]): void {
    const now = performance.now();
    for (const p of ps) {
      const path = this.paths.get(p.edge);
      if (!path) continue;
      if (!path.len) path.len = path.el.getTotalLength();
      if (this.live.length > 400) break;
      const el = this.pool.pop() ?? svgEl('circle', { r: 3.2 });
      el.setAttribute('class', `pt ${p.kind}`);
      this.particlesG.append(el);
      this.live.push({
        el,
        path: path.el,
        len: path.len,
        start: now,
        dur: Math.min(1400, Math.max(260, p.dur / Math.sqrt(this.speed))),
        back: p.back,
      });
    }
    if (!this.raf) this.raf = requestAnimationFrame(() => this.tick());
  }

  private tick(): void {
    this.raf = 0;
    const now = performance.now();
    this.live = this.live.filter((p) => {
      const f = (now - p.start) / p.dur;
      if (f >= 1) {
        p.el.remove();
        this.pool.push(p.el);
        return false;
      }
      const pt = p.path.getPointAtLength((p.back ? 1 - f : f) * p.len);
      p.el.setAttribute('cx', pt.x.toFixed(1));
      p.el.setAttribute('cy', pt.y.toFixed(1));
      return true;
    });
    if (this.live.length) this.raf = requestAnimationFrame(() => this.tick());
  }

  clearParticles(): void {
    for (const p of this.live) p.el.remove();
    this.live = [];
  }

  // ---------- selection ----------
  select(sel: Selection): void {
    this.sel = sel;
    this.markSelection();
  }
  private markSelection(): void {
    this.svg.querySelectorAll('.selected').forEach((el) => el.classList.remove('selected'));
    if (!this.sel) return;
    const q = this.sel.type === 'node' ? `[data-node="${CSS.escape(this.sel.id)}"]` : `[data-edge="${CSS.escape(this.sel.id)}"]`;
    this.svg.querySelector(q)?.classList.add('selected');
  }
  focusNode(id: string): void {
    this.nodesG.querySelector<SVGGElement>(`[data-node="${CSS.escape(id)}"]`)?.focus();
  }

  // ---------- interaction ----------
  private bind(): void {
    const svg = this.svg;
    let mode: 'none' | 'pan' | 'drag' | 'connect' = 'none';
    let start = { x: 0, y: 0 };
    let orig = { x: 0, y: 0 };
    let dragId = '';
    let moved = false;
    const pointers = new Map<number, { x: number; y: number }>();
    let pinch = 0;

    svg.addEventListener('pointerdown', (e) => {
      pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (pointers.size === 2) {
        const [a, b] = [...pointers.values()];
        pinch = Math.hypot(a!.x - b!.x, a!.y - b!.y);
        mode = 'none';
        return;
      }
      const target = e.target as Element;
      const port = target.closest<SVGElement>('[data-port]');
      const node = target.closest<SVGGElement>('[data-node]');
      const edge = target.closest<SVGGElement>('[data-edge]');
      moved = false;
      start = { x: e.clientX, y: e.clientY };
      if (port) {
        mode = 'connect';
        dragId = port.dataset.port!;
      } else if (node && this.arch) {
        mode = 'drag';
        dragId = node.dataset.node!;
        const n = this.arch.nodes.find((x) => x.id === dragId)!;
        orig = { x: n.x, y: n.y };
        this.ev.select({ type: 'node', id: dragId });
      } else if (edge) {
        mode = 'none';
        this.ev.select({ type: 'edge', id: edge.dataset.edge! });
        return;
      } else {
        mode = 'pan';
        orig = { x: this.tx, y: this.ty };
      }
      svg.setPointerCapture(e.pointerId);
    });

    svg.addEventListener('pointermove', (e) => {
      if (pointers.has(e.pointerId)) pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (pointers.size === 2 && pinch) {
        const [a, b] = [...pointers.values()];
        const d = Math.hypot(a!.x - b!.x, a!.y - b!.y);
        this.zoomBy(d / pinch, (a!.x + b!.x) / 2, (a!.y + b!.y) / 2);
        pinch = d;
        return;
      }
      const dx = e.clientX - start.x;
      const dy = e.clientY - start.y;
      if (Math.abs(dx) + Math.abs(dy) > 3) moved = true;
      if (mode === 'pan') {
        this.tx = orig.x + dx;
        this.ty = orig.y + dy;
        this.apply();
      } else if (mode === 'drag' && moved) {
        const x = Math.round((orig.x + dx / this.k) / 12) * 12;
        const y = Math.round((orig.y + dy / this.k) / 12) * 12;
        this.ev.moved(dragId, x, y, false);
      } else if (mode === 'connect' && this.arch) {
        const n = this.arch.nodes.find((x) => x.id === dragId)!;
        const w = this.toWorld(e.clientX, e.clientY);
        const x1 = n.x + NODE_W;
        const y1 = n.y + NODE_H / 2;
        this.tempLine.setAttribute('d', `M${x1},${y1} C${x1 + 60},${y1} ${w.x - 60},${w.y} ${w.x},${w.y}`);
      }
    });

    const end = (e: PointerEvent): void => {
      pointers.delete(e.pointerId);
      if (pointers.size < 2) pinch = 0;
      if (mode === 'connect') {
        this.tempLine.setAttribute('d', '');
        const el = document.elementFromPoint(e.clientX, e.clientY)?.closest<SVGGElement>('[data-node]');
        if (el && el.dataset.node !== dragId) this.ev.connect(dragId, el.dataset.node!);
      } else if (mode === 'drag' && moved && this.arch) {
        const n = this.arch.nodes.find((x) => x.id === dragId)!;
        this.ev.moved(dragId, n.x, n.y, true);
      } else if (mode === 'pan' && !moved) this.ev.select(null);
      mode = 'none';
    };
    svg.addEventListener('pointerup', end);
    svg.addEventListener('pointercancel', end);

    svg.addEventListener(
      'wheel',
      (e) => {
        e.preventDefault();
        this.zoomBy(Math.exp(-e.deltaY * 0.0015), e.clientX, e.clientY);
      },
      { passive: false },
    );

    svg.addEventListener('dragover', (e) => e.preventDefault());
    svg.addEventListener('drop', (e) => {
      e.preventDefault();
      const kind = e.dataTransfer?.getData('text/x-systemlab-kind');
      if (!kind) return;
      const w = this.toWorld(e.clientX, e.clientY);
      this.ev.dropKind(kind, w.x - NODE_W / 2, w.y - NODE_H / 2);
    });

    svg.addEventListener('keydown', (e) => {
      const node = (e.target as Element).closest<SVGGElement>('[data-node]');
      if (node && (e.key === 'Enter' || e.key === ' ')) {
        e.preventDefault();
        e.stopPropagation();
        this.ev.select({ type: 'node', id: node.dataset.node! });
      }
    });
  }

  /** Moves a node visually without a full re-render (used while dragging). */
  moveNode(id: string, x: number, y: number): void {
    const a = this.arch;
    if (!a) return;
    const n = a.nodes.find((v) => v.id === id);
    if (!n) return;
    n.x = x;
    n.y = y;
    this.nodesG.querySelector(`[data-node="${CSS.escape(id)}"]`)?.setAttribute('transform', `translate(${x},${y})`);
    const byId = new Map(a.nodes.map((v) => [v.id, v]));
    for (const e of a.edges as EdgeSpec[]) {
      if (e.from !== id && e.to !== id) continue;
      const g = this.edgesG.querySelector(`[data-edge="${CSS.escape(e.id)}"]`);
      const d = edgePath(byId.get(e.from)!, byId.get(e.to)!);
      g?.querySelectorAll('path').forEach((p) => p.setAttribute('d', d));
      const lbl = g?.querySelector('text');
      const f = byId.get(e.from)!;
      const to = byId.get(e.to)!;
      lbl?.setAttribute('x', String((f.x + NODE_W + to.x) / 2));
      lbl?.setAttribute('y', String((f.y + to.y) / 2 + NODE_H / 2 - 8));
      const cached = this.paths.get(e.id);
      if (cached) cached.len = 0;
    }
  }
}
