/**
 * Zonas del Perú: departamento → provincia → distrito (ubigeo INEI), la misma lista para reportar,
 * filtrar, el perfil y la administración. Fuente: OCHA COD-AB Perú (IGN), CC BY-IGO (ver README).
 * El catálogo (~200 KB) se descarga solo cuando una pantalla lo necesita.
 */
import { useEffect, useState, useSyncExternalStore } from 'react';

export interface Zone { u: string; d: string; p: string; n: string; dept: string; prov: string; lat: number; lng: number }
export const ALL_PERU = '00';

let cache: Zone[] | null = null;
let loading: Promise<Zone[]> | null = null;
export function loadZones(): Promise<Zone[]> {
  if (cache) return Promise.resolve(cache);
  return (loading ??= import('./zones.catalog.json').then(m => (cache = (m.default as Zone[]))));
}
export function useZones(): Zone[] | null {
  const [zones, setZones] = useState<Zone[] | null>(cache);
  useEffect(() => { let on = true; void loadZones().then(z => { if (on) setZones(z); }); return () => { on = false; }; }, []);
  return zones;
}

const byName = (a: { name: string }, b: { name: string }) => a.name.localeCompare(b.name, 'es');
export interface Opt { code: string; name: string }
export const departments = (zs: Zone[]): Opt[] => [...new Map(zs.map(z => [z.d, { code: z.d, name: z.dept }])).values()].sort(byName);
export const provinces = (zs: Zone[], dept: string): Opt[] => [...new Map(zs.filter(z => z.d === dept).map(z => [z.p, { code: z.p, name: z.prov }])).values()].sort(byName);
export const districts = (zs: Zone[], prov: string): Opt[] => zs.filter(z => z.p === prov).map(z => ({ code: z.u, name: z.n })).sort(byName);

/** Nombre legible: «Todo el Perú», «Lambayeque», «Chiclayo, Lambayeque» o «Pátapo, Chiclayo». */
export function zoneName(zs: Zone[] | null, code: string | null | undefined): string {
  if (!code) return '';
  if (code === ALL_PERU) return 'Todo el Perú';
  const z = zs?.find(x => x.u === code || x.p === code || x.d === code);
  if (!z) return code;
  return code.length === 2 ? z.dept : code.length === 4 ? `${z.prov}, ${z.dept}` : `${z.n}, ${z.prov}`;
}
/** Una zona toca a otra si una es prefijo de la otra (departamento ⊃ provincia ⊃ distrito). */
export const zonesOverlap = (a: string, b: string) => a.startsWith(b) || b.startsWith(a);
/** ¿Algo ubicado en `item` (código de distrito) entra en el filtro `filter`? Sin filtro, todo entra; sin ubicación, no entra. */
export function inZone(item: string | null | undefined, filter: string): boolean {
  if (!filter || filter === ALL_PERU) return true;
  return !!item && item.startsWith(filter);
}
/** Centro aproximado de una zona (promedio de sus distritos), para llevar el mapa hasta ella. */
export function zoneCenter(zs: Zone[], code: string): [number, number] | null {
  const m = zs.filter(z => z.u.startsWith(code) && z.lat !== 0);
  if (!m.length) return null;
  return [m.reduce((s, z) => s + z.lat, 0) / m.length, m.reduce((s, z) => s + z.lng, 0) / m.length];
}

/** Encuadre del mapa para una zona: departamento (zoom 8), provincia (10) o distrito (12). */
export function zoneView(zs: Zone[] | null, code: string): { center: [number, number]; zoom: number } | null {
  if (!zs || !code) return null;
  const c = zoneCenter(zs, code);
  return c ? { center: c, zoom: code.length >= 6 ? 12 : code.length >= 4 ? 10 : 8 } : null;
}
// ── Zona elegida para filtrar (se recuerda en el dispositivo y se comparte entre pantallas) ──
const KEY = 'trama-zone-filter';
const EVENT = 'trama:zone-filter';
const read = () => { try { return localStorage.getItem(KEY) ?? ''; } catch { return ''; } };
export function setZoneFilter(code: string) {
  try { if (code) localStorage.setItem(KEY, code); else localStorage.removeItem(KEY); } catch { /* storage bloqueado */ }
  window.dispatchEvent(new Event(EVENT));
}
export const useZoneFilter = (): string =>
  useSyncExternalStore(cb => { window.addEventListener(EVENT, cb); return () => window.removeEventListener(EVENT, cb); }, read, () => '');
