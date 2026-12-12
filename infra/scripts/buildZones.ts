/**
 * Genera el catálogo de zonas del Perú (departamento → provincia → distrito) y los polígonos
 * para ubicar una coordenada en su distrito.
 *
 * Fuente: «Peru - Subnational Administrative Boundaries» (COD-AB) de OCHA, con datos del
 * Instituto Geográfico Nacional (IGN). Licencia CC BY-IGO (se puede usar y adaptar citando la fuente):
 *   https://data.humdata.org/dataset/cod-ab-per
 *
 * Uso:
 *   1. Descargar per_admin_boundaries.geojson.zip del enlace y extraer per_admin3.geojson.
 *   2. npx tsx scripts/buildZones.ts ruta/a/per_admin3.geojson
 *
 * Salidas:
 *   infra/lambda/zones/districts.geo.json   polígonos (3 decimales, ~110 m) para el backend
 *   infra/lambda/zones/catalog.json         catálogo sin polígonos para el backend
 *   frontend/src/lib/zones.catalog.json     el mismo catálogo para el frontend
 */
import * as fs from 'fs';
import * as path from 'path';

const ROOT = path.join(__dirname, '..', '..');

/** La fuente trae los nombres sin tildes. Correcciones de ortografía (clave: nombre de la fuente). */
const FIX: Record<string, string> = {
  'Jose Leonardo Ortiz': 'José Leonardo Ortiz', 'Monsefu': 'Monsefú', 'Oyotun': 'Oyotún', 'Cayalti': 'Cayaltí',
  'Patapo': 'Pátapo', 'Pucala': 'Pucalá', 'Tuman': 'Tumán', 'Tucume': 'Túcume', 'Mochumi': 'Mochumí',
  'Illimo': 'Íllimo', 'Pacora': 'Pácora', 'San Jose': 'San José',
  'Ancash': 'Áncash', 'Apurimac': 'Apurímac', 'Huanuco': 'Huánuco', 'Junin': 'Junín', 'San Martin': 'San Martín',
};
const fix = (s: string) => FIX[s] ?? s;
const r3 = (n: number) => Math.round(n * 1000) / 1000;
type Ring = number[][];

/** Douglas-Peucker iterativo (tolerancia en grados; 0,0015 ≈ 165 m). */
function dp(pts: Ring, tol: number): Ring {
  if (pts.length < 3) return pts;
  const keep = new Uint8Array(pts.length);
  keep[0] = keep[pts.length - 1] = 1;
  const stack: [number, number][] = [[0, pts.length - 1]];
  while (stack.length) {
    const [a, b] = stack.pop()!;
    let max = 0, idx = -1;
    const [ax, ay] = pts[a], [bx, by] = pts[b];
    const dx = bx - ax, dy = by - ay, len2 = dx * dx + dy * dy;
    for (let i = a + 1; i < b; i++) {
      const [px, py] = pts[i];
      const t = len2 ? Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / len2)) : 0;
      const d = Math.hypot(px - (ax + t * dx), py - (ay + t * dy));
      if (d > max) { max = d; idx = i; }
    }
    if (max > tol && idx > 0) { keep[idx] = 1; stack.push([a, idx], [idx, b]); }
  }
  return pts.filter((_, i) => keep[i]);
}
const TOLERANCE = 0.0015;

function simplifyRing(ring: Ring): Ring {
  const out: Ring = [];
  for (const [x, y] of ring) {
    const p = [r3(x), r3(y)];
    const last = out[out.length - 1];
    if (!last || last[0] !== p[0] || last[1] !== p[1]) out.push(p);
  }
  const s = out.length > 4 ? dp(out, TOLERANCE) : out;
  return s.length >= 4 ? s : [];
}

type Feature = { properties: Record<string, string>; geometry: { type: string; coordinates: any } | null };

function main() {
  const file = process.argv[2];
  if (!file) { console.error('Uso: npx tsx scripts/buildZones.ts ruta/a/per_admin3.geojson (ver el encabezado del archivo)'); process.exit(1); }
  const gj = JSON.parse(fs.readFileSync(file, 'utf8')) as { features: Feature[] };

  const catalog: { u: string; d: string; p: string; n: string; dept: string; prov: string; lat: number; lng: number }[] = [];
  const geo: [string, number, number, number, number, Ring[][]][] = [];
  for (const f of gj.features) {
    const pr = f.properties;
    const ubigeo = String(pr.adm3_srcid ?? '').replace(/^PE/, '');
    if (!/^\d{6}$/.test(ubigeo)) continue;
    const polys: Ring[][] = [];
    if (f.geometry) {
      const src: Ring[][] = f.geometry.type === 'Polygon' ? [f.geometry.coordinates] : f.geometry.type === 'MultiPolygon' ? f.geometry.coordinates : [];
      for (const poly of src) {
        const rings = poly.map(simplifyRing);
        if (rings[0]?.length) polys.push(rings.filter(r => r.length));
      }
    }
    let minX = 180, minY = 90, maxX = -180, maxY = -90, n = 0;
    for (const poly of polys) for (const [x, y] of poly[0]) {
      minX = Math.min(minX, x); maxX = Math.max(maxX, x); minY = Math.min(minY, y); maxY = Math.max(maxY, y); n++;
    }
    catalog.push({
      u: ubigeo, d: ubigeo.slice(0, 2), p: ubigeo.slice(0, 4), n: fix(pr.adm3_name), dept: fix(pr.adm1_name), prov: fix(pr.adm2_name),
      lat: n ? r3((minY + maxY) / 2) : 0, lng: n ? r3((minX + maxX) / 2) : 0,
    });
    if (polys.length) geo.push([ubigeo, minX, minY, maxX, maxY, polys]);
  }
  catalog.sort((a, b) => a.u.localeCompare(b.u));
  const dir = path.join(ROOT, 'infra', 'lambda', 'zones');
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, 'districts.geo.json'), JSON.stringify(geo));
  fs.writeFileSync(path.join(dir, 'catalog.json'), JSON.stringify(catalog));
  fs.writeFileSync(path.join(ROOT, 'frontend', 'src', 'lib', 'zones.catalog.json'), JSON.stringify(catalog));
  console.log(`distritos: ${catalog.length}, con polígono: ${geo.length}, geo: ${(fs.statSync(path.join(dir, 'districts.geo.json')).size / 1024).toFixed(0)} KB`);
}
main();
