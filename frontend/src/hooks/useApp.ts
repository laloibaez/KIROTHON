import { useState, useEffect, useCallback, useMemo, useSyncExternalStore } from 'react';
import { request, errorText } from '../lib/api';
import { IncidentDetail, IncidentSummary, PublicReport, RetiredNotice } from '../types';
import { DATA_CHANGED_EVENT } from '../lib/writes';
import type { SourceStatus } from '../components/SourceStatusBanner';
import { isCurrentYear } from '../lib/season';
import { useSentReports } from '../lib/myReports';

export function useMediaQuery(query: string) {
  const subscribe = useCallback((cb: () => void) => {
    const mq = window.matchMedia(query);
    mq.addEventListener('change', cb);
    return () => mq.removeEventListener('change', cb);
  }, [query]);
  return useSyncExternalStore(subscribe, () => window.matchMedia(query).matches);
}

export function useOnline() {
  return useSyncExternalStore(
    cb => { window.addEventListener('online', cb); window.addEventListener('offline', cb); return () => { window.removeEventListener('online', cb); window.removeEventListener('offline', cb); }; },
    () => navigator.onLine,
  );
}

interface ListState<T> { items: T[]; loading: boolean; error: string | null; updatedAt: Date | null }

/** Incidentes consolidados (GET /api/incidents). Lambayeque: hasta 300; todo el Perú: hasta 800. */
export function useIncidents(scope: 'peru' | 'lambayeque' = 'peru', pollMs = 60000) {
  const [s, set] = useState<ListState<IncidentSummary>>({ items: [], loading: true, error: null, updatedAt: null });
  const refresh = useCallback(async () => {
    try {
      const all: IncidentSummary[] = [];
      let token: string | null = null;
      const maxPages = scope === 'peru' ? 8 : 3;
      for (let page = 0; page < maxPages; page++) {
        const q = new URLSearchParams({ limit: '100' });
        if (scope === 'lambayeque') q.set('dept', 'Lambayeque');
        if (token) q.set('nextToken', token);
        const r: { items: IncidentSummary[]; nextToken: string | null } = await request(`/api/incidents?${q}`);
        all.push(...r.items);
        token = r.nextToken;
        if (!token) break;
      }
      set({ items: all.filter(i => isCurrentYear(i.eventDate ?? i.publishedAt)), loading: false, error: null, updatedAt: new Date() });
    } catch (e) {
      set(prev => ({ ...prev, loading: false, error: errorText(e), updatedAt: new Date() }));
    }
  }, [scope]);
  useEffect(() => {
    void refresh();
    const id = setInterval(refresh, pollMs);
    const onChange = () => { void refresh(); };
    window.addEventListener(DATA_CHANGED_EVENT, onChange);
    return () => { clearInterval(id); window.removeEventListener(DATA_CHANGED_EVENT, onChange); };
  }, [refresh, pollMs]);
  return { ...s, refresh };
}

/** Reportes ciudadanos en su versión pública (sin descripción, sin foto, coordenadas a ~110 m). */
export function usePublicReports(pollMs = 15000) {
  const [s, set] = useState<ListState<PublicReport>>({ items: [], loading: true, error: null, updatedAt: null });
  const sent = useSentReports();
  const refresh = useCallback(async () => {
    try {
      const r: { items: PublicReport[] } = await request('/reports?limit=100');
      set({ items: r.items.filter(x => isCurrentYear(x.createdAt)), loading: false, error: null, updatedAt: new Date() });
    } catch (e) {
      set(prev => ({ ...prev, loading: false, error: errorText(e), updatedAt: new Date() }));
    }
  }, []);
  useEffect(() => {
    void refresh();
    // Cada 15 s mientras la pestaña está a la vista: un reporte confirmado por una autoridad cambia solo en el mapa.
    const tick = () => { if (document.visibilityState === 'visible') void refresh(); };
    const id = setInterval(tick, pollMs);
    document.addEventListener('visibilitychange', tick);
    return () => { clearInterval(id); document.removeEventListener('visibilitychange', tick); };
  }, [refresh, pollMs]);
  // Lo que enviaste desde este dispositivo se ve de inmediato (pendiente de confirmar) y se marca como tuyo;
  // cuando el servidor lo devuelve, se usa su versión.
  const items = useMemo(() => {
    const mine = new Set(sent.map(x => x.createdAt));
    const have = new Set(s.items.map(x => x.createdAt));
    const local: PublicReport[] = sent.filter(x => !have.has(x.createdAt))
      .map(x => ({ type: null, urgency: null, status: 'new' as const, createdAt: x.createdAt, lat: x.lat, lng: x.lng, zoneUbigeo: null, photoUrl: null, mine: true }));
    return [...local, ...s.items.map(r => (r.createdAt && mine.has(r.createdAt) ? { ...r, mine: true } : r))];
  }, [s.items, sent]);
  return { ...s, items, refresh };
}

export function useIncident(id: string) {
  const [s, set] = useState<{ data: IncidentDetail | null; retired: RetiredNotice | null; loading: boolean; error: string | null; notFound: boolean }>({ data: null, retired: null, loading: true, error: null, notFound: false });
  const [rev, setRev] = useState(0);
  useEffect(() => {
    const on = () => setRev(n => n + 1);
    window.addEventListener(DATA_CHANGED_EVENT, on);
    return () => window.removeEventListener(DATA_CHANGED_EVENT, on);
  }, []);
  useEffect(() => {
    let alive = true;
    set({ data: null, retired: null, loading: true, error: null, notFound: false });
    request<IncidentDetail>(`/api/incidents/${encodeURIComponent(id)}`)
      .then(d => alive && set({ data: d, retired: null, loading: false, error: null, notFound: false }))
      .catch(e => {
        if (!alive) return;
        const status = (e as { status?: number }).status;
        if (status === 410) set({ data: null, retired: (e as { body?: RetiredNotice }).body ?? { incidentId: id, retired: true, history: [] }, loading: false, error: null, notFound: false });
        else set({ data: null, retired: null, loading: false, error: errorText(e), notFound: status === 404 });
      });
    return () => { alive = false; };
  }, [id, rev]);
  return s;
}

/** Estado de la fuente oficial (GET /api/sources/status). null si la API aún no lo expone. */
export function useSourceStatus(pollMs = 120000) {
  const [s, set] = useState<SourceStatus | null>(null);
  useEffect(() => {
    let alive = true;
    const load = () => request<{ items: SourceStatus[] }>('/api/sources/status')
      .then(r => alive && set(r.items.find(x => x.sourceId === 'sinpad') ?? null))
      .catch(() => alive && set(null));
    void load();
    const id = setInterval(load, pollMs);
    return () => { alive = false; clearInterval(id); };
  }, [pollMs]);
  return s;
}

/** Marcas "lo veo" / "observo descenso": SOLO en este dispositivo (no hay endpoint todavía). */
export function useLocalFlags() {
  const read = (): Record<string, 'seen' | 'decreasing'> => {
    try { return JSON.parse(localStorage.getItem('trama-flags') || '{}'); } catch { return {}; }
  };
  const [flags, setFlags] = useState(read);
  const set = (id: string, v: 'seen' | 'decreasing') => {
    const next = { ...flags, [id]: v };
    setFlags(next);
    try { localStorage.setItem('trama-flags', JSON.stringify(next)); } catch { /* storage bloqueado */ }
  };
  return { flags, set };
}
