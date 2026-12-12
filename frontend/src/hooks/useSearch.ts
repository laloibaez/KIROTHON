import { useSyncExternalStore } from 'react';
import { Place, haversineKm, norm } from '../lib/places';
import type { IncidentSummary, LiveAlert } from '../types';

/** Búsqueda por lugar o texto, compartida por mapa, monitor y alertas. */
export interface SearchState { text: string; place: Place | null }
const EMPTY: SearchState = { text: '', place: null };
let state: SearchState = EMPTY;
const subs = new Set<() => void>();
const set = (s: SearchState) => { state = s; subs.forEach(f => f()); };

export const setSearchText = (text: string) => set({ text, place: state.place && norm(text) === norm(state.place.name) ? state.place : null });
export const pickPlace = (place: Place) => set({ text: place.name, place });
export const clearSearch = () => set(EMPTY);
export const useSearch = (): SearchState => useSyncExternalStore(cb => { subs.add(cb); return () => { subs.delete(cb); }; }, () => state, () => EMPTY);

/** Radio alrededor del lugar elegido. */
export const SEARCH_RADIUS_KM = 25;
export const isSearching = (s: SearchState) => s.text.trim().length > 0 || s.place !== null;
export const searchView = (s: SearchState) => (s.place ? { center: [s.place.lat, s.place.lng] as [number, number], zoom: 12 } : undefined);

const near = (s: SearchState, lat: number | null | undefined, lng: number | null | undefined) =>
  !!s.place && typeof lat === 'number' && typeof lng === 'number' && haversineKm(lat, lng, s.place.lat, s.place.lng) <= SEARCH_RADIUS_KM;
const textHit = (s: SearchState, fields: (string | null | undefined)[]) => {
  const q = norm(s.text).trim();
  if (!q) return false;
  const hay = norm(fields.filter(Boolean).join(' '));
  return q.split(/\s+/).every(w => hay.includes(w));
};

export function matchAlert(a: LiveAlert, s: SearchState): boolean {
  if (!isSearching(s)) return true;
  return textHit(s, [a.title, a.place, a.summary, a.source, a.metric]) || near(s, a.lat, a.lng);
}
export function matchIncident(i: IncidentSummary, s: SearchState): boolean {
  if (!isSearching(s)) return true;
  return textHit(s, [i.title, i.district, i.locationLabel, i.departamento, i.summary]) || near(s, i.lat, i.lng);
}
