import { useSyncExternalStore } from 'react';
import { haversineKm } from '../lib/places';
import { LAMBAYEQUE } from '../components/MapView';
import type { IncidentSummary, LiveAlert } from '../types';

/** Alcance: todo el Perú o solo Chiclayo/Lambayeque. */
export type Scope = 'peru' | 'lambayeque';
const KEY = 'trama-scope';
const EVENT = 'trama:scope';
function read(): Scope { try { return localStorage.getItem(KEY) === 'lambayeque' ? 'lambayeque' : 'peru'; } catch { return 'peru'; } }
export function setScope(s: Scope) {
  try { localStorage.setItem(KEY, s); } catch { /* storage bloqueado */ }
  window.dispatchEvent(new Event(EVENT));
}
export function useScope(): Scope {
  return useSyncExternalStore(cb => { window.addEventListener(EVENT, cb); return () => window.removeEventListener(EVENT, cb); }, read);
}
const NEAR_KM = 110;
export function alertInScope(a: LiveAlert, scope: Scope): boolean {
  if (scope === 'peru') return true;
  if (a.place === 'Lambayeque') return true;
  return typeof a.lat === 'number' && typeof a.lng === 'number' && haversineKm(a.lat, a.lng, LAMBAYEQUE[0], LAMBAYEQUE[1]) <= NEAR_KM;
}
export function incidentInScope(i: IncidentSummary, scope: Scope): boolean {
  return scope === 'peru' || !i.departamento || i.departamento.toLowerCase() === 'lambayeque';
}
