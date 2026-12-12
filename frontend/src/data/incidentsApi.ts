/**
 * incidentsApi.ts
 * Capa de lectura pública única para mapa, monitor, detalle y ficha.
 *
 * Contrato:
 *   GET /api/incidents        → { items: ApiIncidentSummary[], count, nextToken }
 *                               admite dept, category, limit, nextToken
 *   GET /api/incidents/{id}   → ApiIncidentDetail o 404
 *
 * Modos:
 *   Sin VITE_API_URL → datos demo locales.
 *   Con VITE_API_URL → solo API. Un error de red o de servidor se muestra como
 *                      error; nunca se sustituye por datos demo. Un 404 es "no encontrado".
 *
 * Identificador: la API envía `incidentId`; el frontend usa `id`.
 * fromApiSummary / fromApiDetail asignan id = incidentId. Marcadores, monitor,
 * detalle, ficha y enlaces compartidos usan ese mismo `id`.
 *
 * Resumen y ficha son respuestas distintas: la lista trae resúmenes (sin fuentes,
 * evidencias ni historial). La ficha se pide aparte con useIncident.
 */

import { useState, useEffect, useRef, useMemo } from 'react';
import { isShown, useProvenanceToggles } from './provenance';
import { withExtras } from './officialExtras';
import { applyToList, applyToIncident, useDemoRevision, Retirement } from './devDemo';
import { useDataRevision } from './dataEvents';
import {
  Incident,
  ALL_INCIDENTS,
  getIncidentById as getDemoById,
  IncidentCategory,
  IncidentStatus,
  BackingLevel,
  SourceRecord,
  CitizenObservation,
  HistoryEntry,
} from './demoData';

const API_BASE = (import.meta.env.VITE_API_URL as string | undefined)?.replace(/\/$/, '');

/** true si hay API configurada (los componentes lo usan para rotular el origen) */
export const API_CONFIGURED = Boolean(API_BASE);

export const enum IncidentApiError {
  NONE    = 'NONE',
  NETWORK = 'NETWORK',
  SERVER  = 'SERVER',
}

// ─── Tipos wire ───────────────────────────────────────────────────────────────
export interface ApiIncidentSummary {
  incidentId:    string;
  slug?:         string;
  category:      string;
  title:         string;
  district:      string;
  province:      string;
  departamento?: string;
  lat:           number;
  lng:           number;
  locationLabel: string;
  status:        string;
  backing:       string;
  summary:       string;
  eventDate:     string;
  publishedAt:   string;
  retrievedAt:   string;
  // Trazabilidad que añade la ingesta oficial (infra/lambda/ingest/publicView.ts)
  procedencia?:  string;
  isDemo?:       boolean;
  hazard?:       string;
  scope?:        string;
  precision?:    string;
  ubigeo?:       string;
  statusOriginal?: string | null;
  sourceInstitution?: string | null;
  sourceOriginalId?:  string | null;
  coordEstimated?:    boolean;
}

export interface ApiIncidentDetail extends ApiIncidentSummary {
  contextLinks?:       Incident['contextLinks'];
  correlation?:        Incident['correlation'];
  extras?:             Incident['extras'];
  whatIsHappening?:    string;
  coenRef?:            string;
  coenUrl?:            string;
  illustrationLabel?:  string;
  sources?:            SourceRecord[];
  citizenObservations?: CitizenObservation[];
  relatedIncidentIds?: string[];
  history?:            HistoryEntry[];
}

export interface ListResponse {
  items:     ApiIncidentSummary[];
  count:     number;
  nextToken: string | null;
}

// ─── Conversión wire → Incident ───────────────────────────────────────────────
export function fromApiSummary(raw: ApiIncidentSummary): Incident {
  return {
    id:       raw.incidentId,
    slug:     raw.slug ?? raw.incidentId,
    category: raw.category as IncidentCategory,
    title:    raw.title,
    district: raw.district,
    province: raw.province,
    departamento: raw.departamento,
    lat:      raw.lat,
    lng:      raw.lng,
    locationLabel: raw.locationLabel,
    status:   raw.status as IncidentStatus,
    backing:  raw.backing as BackingLevel,
    summary:  raw.summary,
    whatIsHappening: '',
    eventDate:   raw.eventDate,
    publishedAt: raw.publishedAt,
    retrievedAt: raw.retrievedAt,
    sources: [],
    citizenObservations: [],
    relatedIncidentIds: [],
    history: [],
    procedencia: raw.procedencia ?? (raw.isDemo ? 'demo' : undefined),
    hazard: raw.hazard,
    scope: raw.scope,
    precision: raw.precision,
    ubigeo: raw.ubigeo,
    statusOriginal: raw.statusOriginal,
    sourceInstitution: raw.sourceInstitution,
    sourceOriginalId: raw.sourceOriginalId,
    coordEstimated: raw.coordEstimated,
  };
}

/** Los datos de la demo local se etiquetan «demo»; lo creado por la persona (verificación simulada) no. */
const tagDemo = (i: Incident): Incident => (i.simulatedVerification ? i : { ...i, procedencia: i.procedencia ?? 'demo' });

export function fromApiDetail(raw: ApiIncidentDetail): Incident {
  return {
    ...fromApiSummary(raw),
    whatIsHappening:     raw.whatIsHappening ?? '',
    coenRef:             raw.coenRef,
    coenUrl:             raw.coenUrl,
    illustrationLabel:   raw.illustrationLabel,
    sources:             raw.sources ?? [],
    citizenObservations: raw.citizenObservations ?? [],
    relatedIncidentIds:  raw.relatedIncidentIds ?? [],
    history:             raw.history ?? [],
    contextLinks:        raw.contextLinks,
    correlation:         raw.correlation,
    extras:              raw.extras,
  };
}

// ─── Cargadores (sin React) ───────────────────────────────────────────────────
export interface ListParams {
  dept?: string;
  category?: IncidentCategory;
  limit?: number;
}

export type ListResult =
  | { ok: true;  items: Incident[]; source: 'api' | 'demo' }
  | { ok: false; error: IncidentApiError };

function classify(e: unknown): IncidentApiError {
  return e instanceof TypeError ? IncidentApiError.NETWORK : IncidentApiError.SERVER;
}

/** Lista de resúmenes. Sigue nextToken hasta agotar páginas (máx. 10). */
export async function loadIncidentList(params: ListParams = {}, base = API_BASE): Promise<ListResult> {
  if (!base) {
    // En la demo de desarrollo se aplican altas, retiros y ediciones guardadas localmente.
    const items = applyToList(ALL_INCIDENTS).map(tagDemo).filter(
      (i) =>
        (!params.dept || i.departamento === params.dept) &&
        (!params.category || i.category === params.category)
    );
    return { ok: true, items, source: 'demo' };
  }
  try {
    const out: Incident[] = [];
    let nextToken: string | null = null;
    for (let page = 0; page < 10; page++) {
      const qs = new URLSearchParams({ limit: String(params.limit ?? 100) });
      if (params.dept) qs.set('dept', params.dept);
      if (params.category) qs.set('category', params.category);
      if (nextToken) qs.set('nextToken', nextToken);
      const res = await fetch(`${base}/api/incidents?${qs.toString()}`);
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const data = (await res.json()) as ListResponse;
      // Los registros sin coordenadas (aviso, nombre de lugar) se listan pero no se dibujan.
      out.push(...(data.items ?? []).map(fromApiSummary));
      nextToken = data.nextToken ?? null;
      if (!nextToken) break;
    }
    return { ok: true, items: out, source: 'api' };
  } catch (e) {
    return { ok: false, error: classify(e) };
  }
}

export type IncidentLoadState =
  | { status: 'loading' }
  | { status: 'found';    incident: Incident; source: 'api' | 'demo' }
  | { status: 'notFound'; source: 'api' | 'demo' }
  | { status: 'retired';  incident: Incident; retirement: Retirement; source: 'api' | 'demo' }
  | { status: 'error';    error: IncidentApiError };

interface RetiredBody { incidentId?: string; slug?: string; title?: string; retiredAt?: string; retirementReason?: string; history?: HistoryEntry[] }

function fromRetired(g: RetiredBody, id: string): Incident {
  const incidentId = g.incidentId ?? id;
  return {
    id: incidentId, slug: g.slug ?? incidentId, category: 'pendiente', title: g.title ?? incidentId,
    district: '', province: '', lat: 0, lng: 0, locationLabel: '', status: 'sin_datos', backing: 'sin_corroboracion',
    summary: '', whatIsHappening: '', eventDate: '', publishedAt: '', retrievedAt: '',
    sources: [], citizenObservations: [], relatedIncidentIds: [], history: g.history ?? [],
  };
}

/** Ficha completa. 404 → notFound; 410 → retired; red/servidor → error. */
export async function loadIncident(id: string, base = API_BASE): Promise<IncidentLoadState> {
  if (!base) {
    const r = applyToIncident(id, getDemoById(id));
    if (!r) return { status: 'notFound', source: 'demo' };
    return r.kind === 'retired'
      ? { status: 'retired', incident: tagDemo(r.incident), retirement: r.retirement, source: 'demo' }
      : { status: 'found', incident: tagDemo(r.incident), source: 'demo' };
  }
  try {
    const res = await fetch(`${base}/api/incidents/${encodeURIComponent(id)}`);
    if (res.status === 404) return { status: 'notFound', source: 'api' };
    // 410: el incidente existió y fue retirado (infra/examples/04-enlace-retirado.response.json)
    if (res.status === 410) {
      const g = (await res.json().catch(() => ({}))) as RetiredBody;
      return { status: 'retired', incident: fromRetired(g, id), retirement: { at: g.retiredAt ?? '', reason: g.retirementReason ?? '', simulated: false }, source: 'api' };
    }
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const data = (await res.json()) as ApiIncidentDetail;
    return { status: 'found', incident: await withExtras(fromApiDetail(data)), source: 'api' };
  } catch (e) {
    return { status: 'error', error: classify(e) };
  }
}

// ─── Hooks ────────────────────────────────────────────────────────────────────
export function useIncidents(dept?: string) {
  const [incidents, setIncidents] = useState<Incident[]>([]);
  const [loading, setLoading]     = useState(true);
  const [error, setError]         = useState<IncidentApiError>(IncidentApiError.NONE);
  const [source, setSource]       = useState<'api' | 'demo' | 'loading' | 'error'>('loading');
  const [reloadKey, setReloadKey] = useState(0);
  const demoRevision = useDemoRevision();
  const dataRevision = useDataRevision();

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError(IncidentApiError.NONE);
    loadIncidentList({ dept }).then((r) => {
      if (cancelled) return;
      if (r.ok) {
        setIncidents(r.items);
        setSource(r.source);
      } else {
        setIncidents([]);
        setSource('error');
        setError(r.error);
      }
      setLoading(false);
    });
    return () => { cancelled = true; };
  }, [dept, reloadKey, demoRevision, dataRevision]);

  // Demostración e históricos quedan ocultos salvo que se activen los interruptores.
  const toggles = useProvenanceToggles();
  const visible = useMemo(() => incidents.filter((i) => isShown(i, toggles)), [incidents, toggles]);
  return { incidents: visible, loading, error, source, reload: () => setReloadKey((k) => k + 1) };
}

export function useIncident(id: string, retryKey = 0): IncidentLoadState {
  const [state, setState] = useState<IncidentLoadState>({ status: 'loading' });
  const demoRevision = useDemoRevision();
  const dataRevision = useDataRevision();
  const lastKey = useRef('');

  useEffect(() => {
    let cancelled = false;
    // Solo se muestra «cargando» al cambiar de incidente o al reintentar;
    // un cambio de la demo actualiza la ficha sin parpadeo.
    const key = id + '|' + retryKey;
    if (lastKey.current !== key) setState({ status: 'loading' });
    lastKey.current = key;
    loadIncident(id).then((s) => { if (!cancelled) setState(s); });
    return () => { cancelled = true; };
  }, [id, retryKey, demoRevision, dataRevision]);

  return state;
}
