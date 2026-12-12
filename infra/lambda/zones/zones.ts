/**
 * Zonas del Perú: departamento → provincia → distrito (ubigeo INEI de 6 dígitos).
 * Una zona se identifica por el ubigeo del distrito; el departamento (2 dígitos) y la provincia (4)
 * son sus prefijos. Un filtro por departamento o provincia incluye a sus distritos.
 *
 * Fuente: OCHA COD-AB Perú (IGN), CC BY-IGO. Los polígonos están simplificados (tolerancia ~165 m): cerca del límite entre dos distritos
 * la zona asignada puede ser la vecina. Por eso se guarda como zona estimada.
 */
import geo from './districts.geo.json';
import catalogJson from './catalog.json';

export interface ZoneEntry { u: string; d: string; p: string; n: string; dept: string; prov: string; lat: number; lng: number }
export interface Zone { ubigeo: string; departamento: string; provincia: string; distrito: string }
export const NO_ZONE = 'sin_zona';

type Ring = number[][];
const GEO = geo as unknown as [string, number, number, number, number, Ring[][]][];
export const CATALOG = catalogJson as ZoneEntry[];
const BY_UBIGEO = new Map(CATALOG.map(z => [z.u, z]));

export const zoneByUbigeo = (u: unknown): Zone | null => {
  const z = typeof u === 'string' ? BY_UBIGEO.get(u) : undefined;
  return z ? { ubigeo: z.u, departamento: z.dept, provincia: z.prov, distrito: z.n } : null;
};

function inRing(x: number, y: number, ring: Ring): boolean {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [xi, yi] = ring[i], [xj, yj] = ring[j];
    if ((yi > y) !== (yj > y) && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}
/** Dentro del anillo exterior y fuera de los huecos. */
const inPolygon = (x: number, y: number, rings: Ring[]) => inRing(x, y, rings[0]) && !rings.slice(1).some(h => inRing(x, y, h));

/** Distrito que contiene la coordenada, o null (fuera del Perú, mar o sin datos). */
export function zoneFromCoords(lat: number, lng: number): Zone | null {
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) return null;
  for (const [u, minX, minY, maxX, maxY, polys] of GEO) {
    if (lng < minX || lng > maxX || lat < minY || lat > maxY) continue;
    if (polys.some(p => inPolygon(lng, lat, p))) return zoneByUbigeo(u);
  }
  return null;
}

/** Atributos de zona para guardar en un reporte. Sin zona se marca explícitamente y no se oculta. */
export function zoneAttributes(lat: number, lng: number): Record<string, string> {
  const z = zoneFromCoords(lat, lng);
  return z
    ? { zoneUbigeo: z.ubigeo, zoneDepartamento: z.departamento, zoneProvincia: z.provincia, zoneDistrito: z.distrito, zoneStatus: 'estimada' }
    : { zoneStatus: NO_ZONE };
}

