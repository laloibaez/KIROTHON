/**
 * officialExtras.ts — complemento verificado de los reportes oficiales (daños, cierre, provincia
 * según cada fuente, originales con hash). Se carga de /data/official-extras.json y se une al
 * incidente por el ID original de alguna de sus fuentes.
 *
 * Pendiente en backend: que la ingesta lea el PDF y entregue estos campos; entonces este archivo sobra.
 */
import type { OfficialExtras } from './provenance';

type ExtrasMap = Record<string, OfficialExtras>;
let cache: Promise<ExtrasMap> | undefined;

export function loadExtras(): Promise<ExtrasMap> {
  if (!cache) {
    cache = fetch('/data/official-extras.json')
      .then((r) => (r.ok ? r.json() : {}))
      .then((m: Record<string, unknown>) => Object.fromEntries(Object.entries(m).filter(([k]) => !k.startsWith('_'))) as ExtrasMap)
      .catch((): ExtrasMap => ({}));
  }
  return cache;
}
/** Devuelve el incidente con `extras` si alguna de sus fuentes tiene un complemento. */
export async function withExtras<T extends { sources: Array<{ originalId?: string }>; extras?: OfficialExtras }>(inc: T): Promise<T> {
  if (inc.extras) return inc; // la API ya trae el complemento
  const map = await loadExtras();
  const hit = inc.sources.map((s) => s.originalId).find((id): id is string => !!id && id in map);
  return hit ? { ...inc, extras: map[hit] } : inc;
}
