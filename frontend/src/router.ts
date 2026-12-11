/**
 * Router mínimo por ruta real (History API). CloudFront devuelve index.html
 * en 403/404, así que /autoridades o /incidentes/x funcionan al recargar.
 */
import { useSyncExternalStore } from 'react';

const EVENT = 'trama:navigate';

/** Enlaces viejos con hash (#/map, #/incident/x) se convierten a la ruta nueva. */
function migrateLegacyHash() {
  const h = window.location.hash;
  if (!h.startsWith('#/')) return;
  const [name = '', param = ''] = h.slice(2).split('/');
  const map: Record<string, string> = {
    '': '/', welcome: '/', map: '/mapa', mapa: '/mapa', monitor: '/mapa',
    incident: `/incidentes/${param}`, incidentes: `/incidentes/${param}`,
    report: '/reportar', alerts: '/alertas', help: '/ayuda', profile: '/perfil', offline: '/pendientes',
  };
  const to = map[name];
  if (to !== undefined) window.history.replaceState(null, '', to);
}
migrateLegacyHash();

function subscribe(cb: () => void) {
  window.addEventListener('popstate', cb);
  window.addEventListener(EVENT, cb);
  return () => { window.removeEventListener('popstate', cb); window.removeEventListener(EVENT, cb); };
}

export function usePath(): string {
  return useSyncExternalStore(subscribe, () => window.location.pathname);
}

export function navigate(to: string, opts: { replace?: boolean } = {}) {
  if (to === window.location.pathname + window.location.search) return;
  if (opts.replace) window.history.replaceState(null, '', to);
  else window.history.pushState(null, '', to);
  window.scrollTo(0, 0);
  window.dispatchEvent(new Event(EVENT));
}

/** "/incidentes/abc" con patrón "/incidentes/:id" → { id: "abc" } */
export function match(pattern: string, path: string): Record<string, string> | null {
  const p = pattern.split('/').filter(Boolean);
  const s = path.split('/').filter(Boolean);
  if (p.length !== s.length) return null;
  const out: Record<string, string> = {};
  for (let i = 0; i < p.length; i++) {
    if (p[i].startsWith(':')) {
      try { out[p[i].slice(1)] = decodeURIComponent(s[i]); } catch { return null; }
    } else if (p[i] !== s[i]) return null;
  }
  return out;
}
