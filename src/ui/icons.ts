import type { NodeKind } from '../sim/model';

// 24x24 line icons, drawn with currentColor.
export const ICONS: Record<NodeKind, string> = {
  client:
    '<circle cx="8" cy="8" r="3"/><path d="M2.5 19c.6-3.2 2.8-5 5.5-5s4.9 1.8 5.5 5"/><circle cx="17" cy="9" r="2.4"/><path d="M15 14.4c.6-.3 1.3-.4 2-.4 2.3 0 4 1.5 4.5 4"/>',
  ratelimit:
    '<path d="M4 18a8 8 0 1 1 16 0"/><path d="M12 18l4.5-6"/><circle cx="12" cy="18" r="1.4"/><path d="M6.3 12.5l1.2.8M12 8.5V10M17.7 12.5l-1.2.8"/>',
  lb: '<circle cx="5" cy="12" r="2.2"/><circle cx="19" cy="5" r="2.2"/><circle cx="19" cy="12" r="2.2"/><circle cx="19" cy="19" r="2.2"/><path d="M7.2 12h9.6M7 11l9.9-5.3M7 13l9.9 5.3"/>',
  service:
    '<rect x="3.5" y="4" width="17" height="6" rx="1.5"/><rect x="3.5" y="14" width="17" height="6" rx="1.5"/><path d="M7 7h.01M7 17h.01M11 7h6M11 17h6"/>',
  cache: '<path d="M13 2.5L5 13h6l-1 8.5L19 11h-6z"/>',
  queue:
    '<rect x="2.5" y="8" width="4" height="8" rx="1"/><rect x="8" y="8" width="4" height="8" rx="1"/><rect x="13.5" y="8" width="4" height="8" rx="1"/><path d="M19.5 12h2.5M20.5 10.5L22 12l-1.5 1.5"/>',
  db: '<ellipse cx="12" cy="5.5" rx="7.5" ry="2.8"/><path d="M4.5 5.5v13c0 1.6 3.4 2.8 7.5 2.8s7.5-1.2 7.5-2.8v-13"/><path d="M4.5 12c0 1.6 3.4 2.8 7.5 2.8s7.5-1.2 7.5-2.8"/>',
};

export function icon(kind: NodeKind, size = 22): string {
  return `<svg viewBox="0 0 24 24" width="${size}" height="${size}" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ICONS[kind]}</svg>`;
}
