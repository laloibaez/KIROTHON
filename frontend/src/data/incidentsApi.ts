/**
 * incidentsApi.ts
 * Capa de lectura pública unificada para mapa, monitor y ficha.
 *
 * Lógica:
 *   1. Si VITE_API_URL está definida → llama a /api/incidents y /api/incidents/:id
 *   2. Si la llamada falla → muestra error y usa datos demo locales como fallback
 *   3. Si VITE_API_URL no está definida → datos demo locales (modo desarrollo)
 *
 * Punto de extensión: cuando el backend esté desplegado, solo hay que configurar
 * VITE_API_URL en .env.production.
 */

import { useState, useEffect } from 'react';
import {
  Incident,
  ALL_INCIDENTS,
  getIncidentById as getDemoById,
} from './demoData';

// ─── Config ───────────────────────────────────────────────────────────────────
const API_BASE = (import.meta.env.VITE_API_URL as string | undefined)?.replace(/\/$/, '');

export const enum IncidentApiError {
  NETWORK = 'NETWORK',
  SERVER  = 'SERVER',
  NONE    = 'NONE',
}

// ─── Tipos de respuesta de la API ─────────────────────────────────────────────
// Coinciden con lo que devuelven los handlers Lambda.
interface ApiIncidentSummary {
  incidentId: string;
  slug: string;
  category: string;
  title: string;
  district: string;
  province: string;
  departamento: string;
  lat: number;
  lng: number;
  locationLabel: string;
  status: string;
  backing: string;
  summary: string;
  eventDate: string;
  publishedAt: string;
  retrievedAt: string;
}

interface ApiIncidentDetail extends ApiIncidentSummary {
  whatIsHappening: string;
  coenRef?: string;
  coenUrl?: string;
  illustrationLabel?: string;
  sources: unknown[];
  citizenObservations: unknown[];
  relatedIncidentIds: string[];
  history: unknown[];
}

// Convierte un registro API al tipo local Incident (misma interfaz)
function fromApi(raw: ApiIncidentDetail): Incident {
  return raw as unknown as Incident;
}

// ─── Hook: lista de incidentes ─────────────────────────────────────────────────
export function useIncidents(dept?: string) {
  const [incidents, setIncidents] = useState<Incident[]>([]);
  const [loading, setLoading]     = useState(true);
  const [error, setError]         = useState<IncidentApiError>(IncidentApiError.NONE);
  const [source, setSource]       = useState<'api' | 'demo' | 'loading'>('loading');

  useEffect(() => {
    let cancelled = false;

    async function load() {
      setLoading(true);
      setError(IncidentApiError.NONE);
      setSource('loading');

      if (!API_BASE) {
        // Sin VITE_API_URL → siempre demo
        if (!cancelled) {
          setIncidents(ALL_INCIDENTS);
          setSource('demo');
          setLoading(false);
        }
        return;
      }

      try {
        const params = new URLSearchParams({ limit: '100' });
        if (dept) params.set('dept', dept);
        const res = await fetch(`${API_BASE}/api/incidents?${params.toString()}`);
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const data = await res.json() as { items: ApiIncidentDetail[] };
        if (!cancelled) {
          setIncidents((data.items ?? []).map(fromApi));
          setSource('api');
          setLoading(false);
        }
      } catch (e) {
        console.warn('[Trama] API no disponible, usando demo local:', e);
        if (!cancelled) {
          setIncidents(ALL_INCIDENTS);
          setSource('demo');
          setError(
            e instanceof TypeError ? IncidentApiError.NETWORK : IncidentApiError.SERVER
          );
          setLoading(false);
        }
      }
    }

    load();
    return () => { cancelled = true; };
  }, [dept]);

  return { incidents, loading, error, source };
}

// ─── Hook: ficha completa de un incidente ─────────────────────────────────────
export function useIncident(id: string) {
  const [incident, setIncident] = useState<Incident | undefined>(undefined);
  const [loading, setLoading]   = useState(true);
  const [error, setError]       = useState<IncidentApiError>(IncidentApiError.NONE);
  const [source, setSource]     = useState<'api' | 'demo' | 'loading'>('loading');

  useEffect(() => {
    if (!id) return;
    let cancelled = false;

    async function load() {
      setLoading(true);
      setError(IncidentApiError.NONE);
      setSource('loading');

      if (!API_BASE) {
        if (!cancelled) {
          setIncident(getDemoById(id));
          setSource('demo');
          setLoading(false);
        }
        return;
      }

      try {
        const res = await fetch(`${API_BASE}/api/incidents/${encodeURIComponent(id)}`);
        if (res.status === 404) {
          if (!cancelled) {
            setIncident(undefined);
            setSource('api');
            setLoading(false);
          }
          return;
        }
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const data = await res.json() as ApiIncidentDetail;
        if (!cancelled) {
          setIncident(fromApi(data));
          setSource('api');
          setLoading(false);
        }
      } catch (e) {
        console.warn('[Trama] API no disponible para ficha, usando demo:', e);
        if (!cancelled) {
          setIncident(getDemoById(id));
          setSource('demo');
          setError(
            e instanceof TypeError ? IncidentApiError.NETWORK : IncidentApiError.SERVER
          );
          setLoading(false);
        }
      }
    }

    load();
    return () => { cancelled = true; };
  }, [id]);

  return { incident, loading, error, source };
}

// ─── Función directa (para rutas que ya tienen el ID) ────────────────────────
export async function fetchIncidentById(id: string): Promise<Incident | undefined> {
  if (!API_BASE) return getDemoById(id);
  try {
    const res = await fetch(`${API_BASE}/api/incidents/${encodeURIComponent(id)}`);
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return fromApi(await res.json() as ApiIncidentDetail);
  } catch {
    return getDemoById(id);
  }
}
