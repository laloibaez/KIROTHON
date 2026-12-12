/**
 * Alertas en vivo de TODO el Perú, leídas al abrir y cada 5 minutos.
 * Navegador (CORS abierto): USGS sismos, NASA EONET eventos, Open-Meteo lluvia/viento en 30 ciudades.
 * Servidor (GET /api/live-alerts): IGP, INDECI·COEN, prensa + correcciones del administrador (se unen por `id`).
 * Cada fuente falla sola; el estado de cada una queda visible.
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import { request } from './api';
import { FORECAST_PLACES, PERU_BBOX, Place, inPeru, nearestPlace } from './places';
import { DATA_CHANGED_EVENT } from './writes';
import type { LiveAlert, LiveOverride, LiveSeverity } from '../types';

export interface LiveSourceState { id: string; name: string; url: string; status: 'loading' | 'ok' | 'error'; count: number; message?: string; at?: Date }

const SRC = {
  usgs: { id: 'usgs', name: 'USGS · sismos', url: 'https://earthquake.usgs.gov/earthquakes/map/' },
  eonet: { id: 'eonet', name: 'NASA EONET · eventos', url: 'https://eonet.gsfc.nasa.gov/' },
  meteo: { id: 'meteo', name: 'Open-Meteo · lluvia', url: 'https://open-meteo.com/' },
  server: { id: 'server', name: 'IGP · COEN · prensa', url: 'https://ultimosismo.igp.gob.pe/' },
} as const;

const get = async <T>(url: string, ms = 15000): Promise<T> => {
  const res = await fetch(url, { signal: AbortSignal.timeout(ms) });
  if (!res.ok) throw new Error(`respondió ${res.status}`);
  return res.json() as Promise<T>;
};
const isoDaysAgo = (d: number) => new Date(Date.now() - d * 86_400_000).toISOString().slice(0, 19);
const rnd = (n: number, k = 1) => Math.round(n * 10 ** k) / 10 ** k;

// ─── USGS ───
interface UsgsFeature { id: string; properties: { mag: number | null; place: string | null; time: number; url: string; tsunami?: number }; geometry: { coordinates: [number, number, number] } }
export function parseUsgs(j: { features?: UsgsFeature[] }): LiveAlert[] {
  return (j.features ?? []).flatMap((f): LiveAlert[] => {
    const [lng, lat, depth] = f.geometry?.coordinates ?? [];
    const mag = f.properties?.mag; const place = f.properties?.place ?? '';
    if (typeof lat !== 'number' || typeof lng !== 'number' || typeof mag !== 'number') return [];
    if (!inPeru(lat, lng) || !/per[uú]/i.test(place)) return [];
    const severity: LiveSeverity = mag >= 6 || f.properties.tsunami === 1 ? 'high' : mag >= 4.5 ? 'amber' : 'neutral';
    const near = nearestPlace(lat, lng);
    return [{
      id: `usgs:${f.id}`, kind: 'sismo', severity, title: `Sismo de magnitud ${rnd(mag)}`,
      summary: `${place.replace(/^\s*\d+\s*km\s+\w+\s+of\s+/i, 'Cerca de ')}. Profundidad ${Math.round(depth ?? 0)} km. Datos preliminares del USGS; el IGP es la fuente oficial en el Perú.`,
      lat, lng, place: near.place.departamento, precision: 'exacta', time: new Date(f.properties.time).toISOString(), source: 'USGS', url: f.properties.url,
      metric: `M ${rnd(mag)} · ${Math.round(depth ?? 0)} km`,
    }];
  });
}
async function fetchUsgs(): Promise<LiveAlert[]> {
  const q = new URLSearchParams({ format: 'geojson', starttime: isoDaysAgo(7), orderby: 'time', limit: '80', minmagnitude: '3.5',
    minlatitude: String(PERU_BBOX.minLat), maxlatitude: String(PERU_BBOX.maxLat), minlongitude: String(PERU_BBOX.minLng), maxlongitude: String(PERU_BBOX.maxLng) });
  return parseUsgs(await get(`https://earthquake.usgs.gov/fdsnws/event/1/query?${q}`));
}

// ─── NASA EONET ───
interface EonetEvent { id: string; title: string; link?: string; categories: { id: string; title: string }[]; sources?: { id: string; url: string }[]; geometry: { date: string; type: string; coordinates: unknown }[] }
const EONET_KIND: Record<string, { label: string; severity: LiveSeverity }> = {
  floods: { label: 'Inundación', severity: 'high' }, landslides: { label: 'Derrumbe o deslizamiento', severity: 'high' },
  severeStorms: { label: 'Tormenta severa', severity: 'amber' }, volcanoes: { label: 'Actividad volcánica', severity: 'amber' },
  wildfires: { label: 'Incendio forestal', severity: 'amber' }, drought: { label: 'Sequía', severity: 'neutral' },
};
function firstPoint(c: unknown): [number, number] | null {
  if (Array.isArray(c) && typeof c[0] === 'number' && typeof c[1] === 'number') return [c[0], c[1]];
  if (Array.isArray(c) && c.length) return firstPoint(c[0]);
  return null;
}
export function parseEonet(j: { events?: EonetEvent[] }): LiveAlert[] {
  return (j.events ?? []).flatMap((e): LiveAlert[] => {
    const g = e.geometry?.[e.geometry.length - 1];
    const pt = g ? firstPoint(g.coordinates) : null;
    const cat = e.categories?.map(c => EONET_KIND[c.id]).find(Boolean);
    if (!pt || !cat || !inPeru(pt[1], pt[0])) return [];
    const near = nearestPlace(pt[1], pt[0]); const src = e.sources?.[0];
    return [{
      id: `eonet:${e.id}`, kind: 'evento', severity: cat.severity, title: `${cat.label}: ${e.title}`,
      summary: `Evento abierto en el catálogo de la NASA (EONET), cerca de ${near.place.name}. Detectado por satélite o fuentes asociadas; no es un reporte oficial peruano.`,
      lat: pt[1], lng: pt[0], place: near.place.departamento, precision: 'exacta', time: g.date, source: 'NASA EONET', url: src?.url ?? e.link,
    }];
  });
}
async function fetchEonet(): Promise<LiveAlert[]> {
  const bbox = `${PERU_BBOX.minLng},${PERU_BBOX.maxLat},${PERU_BBOX.maxLng},${PERU_BBOX.minLat}`;
  return parseEonet(await get(`https://eonet.gsfc.nasa.gov/api/v3/events?status=open&days=30&bbox=${bbox}`));
}

// ─── Open-Meteo ───
type Zone = 'costa' | 'sierra' | 'selva';
const COSTA = new Set(['tumbes', 'piura', 'chiclayo', 'lambayeque', 'ferrenafe', 'olmos', 'trujillo', 'chimbote', 'lima', 'ica', 'arequipa', 'moquegua', 'tacna']);
const SELVA = new Set(['iquitos', 'pucallpa', 'moyobamba', 'tarapoto', 'puerto-maldonado', 'huanuco']);
const zoneOf = (p: Place): Zone => (COSTA.has(p.id) ? 'costa' : SELVA.has(p.id) ? 'selva' : 'sierra');
/** Criterio propio (no oficial), mm por día: en la costa 5 mm ya es mucho; en la selva 50 mm es normal. */
const RAIN: Record<Zone, { amber: number; high: number }> = { costa: { amber: 5, high: 15 }, sierra: { amber: 25, high: 50 }, selva: { amber: 50, high: 90 } };
interface MeteoDaily { time: string[]; precipitation_sum: (number | null)[]; precipitation_probability_max?: (number | null)[]; wind_gusts_10m_max?: (number | null)[] }

export function rainAlertsFor(place: Place, d: MeteoDaily): LiveAlert[] {
  const th = RAIN[zoneOf(place)]; const out: LiveAlert[] = [];
  d.time.forEach((day, i) => {
    const mm = d.precipitation_sum[i] ?? 0; const prob = d.precipitation_probability_max?.[i] ?? null; const gust = d.wind_gusts_10m_max?.[i] ?? 0;
    const severity: LiveSeverity | null = mm >= th.high ? 'high' : mm >= th.amber ? 'amber' : null;
    if (severity) out.push({
      id: `lluvia:${place.id}:${day}`, kind: 'lluvia', severity,
      title: `${severity === 'high' ? 'Lluvia fuerte' : 'Lluvia'} pronosticada en ${place.name}`,
      summary: `Se esperan ${rnd(mm)} mm el ${new Date(`${day}T12:00:00`).toLocaleDateString('es-PE', { weekday: 'long', day: 'numeric', month: 'long' })}${prob !== null ? ` (probabilidad hasta ${prob}%)` : ''}. Pronóstico de modelo con criterio propio para la zona ${zoneOf(place)}; no es aviso oficial. Revisa SENAMHI.`,
      lat: place.lat, lng: place.lng, place: place.departamento, precision: 'aproximada', time: `${day}T12:00:00-05:00`, source: 'Open-Meteo',
      url: 'https://www.senamhi.gob.pe/main.php?dp=lambayeque&p=aviso-meteorologico-vigente', metric: `${rnd(mm)} mm`,
    });
    if (gust >= 60) out.push({
      id: `viento:${place.id}:${day}`, kind: 'lluvia', severity: 'amber', title: `Ráfagas fuertes pronosticadas en ${place.name}`,
      summary: `Ráfagas de hasta ${Math.round(gust)} km/h el ${day}. Pronóstico de modelo; no es aviso oficial.`,
      lat: place.lat, lng: place.lng, place: place.departamento, precision: 'aproximada', time: `${day}T12:00:00-05:00`, source: 'Open-Meteo', url: 'https://www.senamhi.gob.pe/', metric: `${Math.round(gust)} km/h`,
    });
  });
  return out;
}
async function fetchRain(): Promise<LiveAlert[]> {
  const q = new URLSearchParams({ latitude: FORECAST_PLACES.map(p => p.lat).join(','), longitude: FORECAST_PLACES.map(p => p.lng).join(','),
    timezone: 'America/Lima', forecast_days: '3', daily: 'precipitation_sum,precipitation_probability_max,wind_gusts_10m_max' });
  const j = await get<{ daily?: MeteoDaily } | { daily?: MeteoDaily }[]>(`https://api.open-meteo.com/v1/forecast?${q}`, 20000);
  return (Array.isArray(j) ? j : [j]).flatMap((r, i) => (r.daily && FORECAST_PLACES[i] ? rainAlertsFor(FORECAST_PLACES[i], r.daily) : []));
}

// ─── Servidor ───
export interface ServerLive { items: LiveAlert[]; overrides: LiveOverride[]; sources?: { id: string; name: string; ok: boolean; count: number; message?: string }[] }
const fetchServer = () => request<ServerLive>('/api/live-alerts', { timeoutMs: 25000 });

// ─── Unión y correcciones ───
const RANK: Record<LiveSeverity, number> = { high: 0, amber: 1, neutral: 2 };
const strip = <T extends object>(o: T): Partial<T> => Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined)) as Partial<T>;

export function applyOverrides(items: LiveAlert[], overrides: LiveOverride[], opts: { keepRetired?: boolean } = {}): LiveAlert[] {
  const byId = new Map(overrides.map(o => [o.id, o]));
  const seen = new Set<string>(); const out: LiveAlert[] = [];
  for (const it of items) {
    if (seen.has(it.id)) continue;
    seen.add(it.id);
    const o = byId.get(it.id);
    if (!o) { out.push(it); continue; }
    if (o.retired && !opts.keepRetired) continue;
    const { id: _id, snapshot: _s, updatedAt, updatedBy, ...fields } = o;
    out.push({ ...it, ...strip(fields), edited: true, editedAt: updatedAt, editedBy: updatedBy });
  }
  // Una alerta corregida se sigue mostrando aunque la fuente ya no la publique.
  for (const o of overrides) {
    if (seen.has(o.id) || (o.retired && !opts.keepRetired) || !o.snapshot) continue;
    const { id: _id, snapshot, updatedAt, updatedBy, ...fields } = o;
    out.push({ ...snapshot, ...strip(fields), id: o.id, edited: true, editedAt: updatedAt, editedBy: updatedBy });
  }
  return out;
}
export const sortAlerts = (a: LiveAlert, b: LiveAlert) => RANK[a.severity] - RANK[b.severity] || String(b.time ?? '').localeCompare(String(a.time ?? ''));
const INITIAL: LiveSourceState[] = Object.values(SRC).map(s => ({ ...s, status: 'loading' as const, count: 0 }));

export function useLiveAlerts(pollMs = 300000) {
  const [state, set] = useState<{ items: LiveAlert[]; all: LiveAlert[]; raw: LiveAlert[]; overrides: LiveOverride[]; sources: LiveSourceState[]; updatedAt: Date | null; loading: boolean }>(
    { items: [], all: [], raw: [], overrides: [], sources: INITIAL, updatedAt: null, loading: true });
  const alive = useRef(true);
  const refresh = useCallback(async () => {
    set(s => ({ ...s, loading: true }));
    const at = new Date();
    const [u, e, m, sv] = await Promise.allSettled([fetchUsgs(), fetchEonet(), fetchRain(), fetchServer()]);
    if (!alive.current) return;
    const ok = (r: PromiseSettledResult<LiveAlert[]>) => (r.status === 'fulfilled' ? r.value : []);
    const why = (r: PromiseSettledResult<unknown>) => (r.status === 'rejected' ? (r.reason instanceof Error ? r.reason.message : 'sin respuesta') : undefined);
    const server = sv.status === 'fulfilled' ? sv.value : null;
    const raw = [...ok(u), ...ok(e), ...ok(m), ...(server?.items ?? [])];
    const overrides = server?.overrides ?? [];
    const st = (def: typeof SRC[keyof typeof SRC], r: PromiseSettledResult<LiveAlert[]>): LiveSourceState => ({ ...def, status: r.status === 'fulfilled' ? 'ok' : 'error', count: ok(r).length, message: why(r), at });
    set({
      raw, overrides, updatedAt: at, loading: false,
      items: applyOverrides(raw, overrides).sort(sortAlerts),
      all: applyOverrides(raw, overrides, { keepRetired: true }).sort(sortAlerts),
      sources: [st(SRC.usgs, u), st(SRC.eonet, e), st(SRC.meteo, m),
        { ...SRC.server, status: sv.status === 'rejected' ? 'error' : 'ok', count: server?.items.length ?? 0,
          message: sv.status === 'rejected' ? why(sv) : server?.sources?.filter(x => !x.ok).map(x => `${x.name}: ${x.message ?? 'sin respuesta'}`).join(' · ') || undefined, at }],
    });
  }, []);
  useEffect(() => {
    alive.current = true; void refresh();
    const id = setInterval(refresh, pollMs);
    const on = () => { void refresh(); };
    window.addEventListener(DATA_CHANGED_EVENT, on);
    return () => { alive.current = false; clearInterval(id); window.removeEventListener(DATA_CHANGED_EVENT, on); };
  }, [refresh, pollMs]);
  return { ...state, refresh };
}
