/**
 * Normaliza registros de la capa EMERGENCIAS_SINPAD (INDECI) a incidentes de Trama.
 * Funciones puras (se prueban sin red). Fuente "Oficial (SINPAD)", sin etiqueta "Ejemplo".
 */
import { SINPAD_LAYER, SinpadAttrValue } from './sinpad';

type Attrs = Record<string, SinpadAttrValue>;
type Rec = Record<string, unknown>;

const str = (v: SinpadAttrValue | undefined) => (typeof v === 'string' && v.trim() ? v.trim() : typeof v === 'number' ? String(v) : null);
const num = (v: SinpadAttrValue | undefined) => (typeof v === 'number' && Number.isFinite(v) ? v : typeof v === 'string' && v.trim() && !Number.isNaN(Number(v)) ? Number(v) : null);

/** "SAÑA" → "Saña", "CHICLAYO" → "Chiclayo" */
export function titleCase(s: string | null): string | null {
  if (!s) return null;
  return s.toLocaleLowerCase('es-PE').replace(/(^|[\s(/-])(\p{L})/gu, (_m, a: string, b: string) => a + b.toLocaleUpperCase('es-PE'));
}

/** FECHA puede venir como epoch en ms (ArcGIS) o como texto. */
export function sinpadDate(v: SinpadAttrValue | undefined): string | null {
  if (typeof v === 'number' && Number.isFinite(v) && v > 0) return new Date(v).toISOString();
  if (typeof v === 'string') {
    const m = /^(\d{2})\/(\d{2})\/(\d{4})/.exec(v.trim());
    if (m) return new Date(`${m[3]}-${m[2]}-${m[1]}T12:00:00-05:00`).toISOString();
    const d = new Date(v);
    if (!Number.isNaN(d.getTime())) return d.toISOString();
  }
  return null;
}

/** Coordenadas del registro. Se aceptan solo si caen dentro del Perú. */
export function sinpadCoords(a: Attrs): { lat: number; lng: number } | null {
  const x = num(a.NUM_POSX), y = num(a.NUM_POSY);
  const inPeru = (lat: number, lng: number) => lat >= -18.5 && lat <= 0.2 && lng >= -81.5 && lng <= -68.5;
  if (x !== null && y !== null) {
    if (inPeru(y, x)) return { lat: y, lng: x };
    if (inPeru(x, y)) return { lat: x, lng: y };
  }
  return null;
}

export function sourceUrl(id: string): string {
  const p = new URLSearchParams({ where: `IDE_SINPAD=${/^\d+$/.test(id) ? id : `'${id.replace(/'/g, '')}'`}`, outFields: '*', returnGeometry: 'false', f: 'html' });
  return `${SINPAD_LAYER}/query?${p.toString()}`;
}

const plural = (n: number, s: string, p: string) => `${n} ${n === 1 ? s : p}`;

/** Registro SINPAD → incidente (sin campos de control). null si falta el identificador. */
export function normalizeSinpad(a: Attrs): Rec | null {
  const id = str(a.IDE_SINPAD);
  if (!id || !/^[\w-]{1,40}$/.test(id)) return null;
  const district = titleCase(str(a.DISTRITO));
  const province = titleCase(str(a.PROVINCIA));
  const dept = titleCase(str(a.DEPARTAMENTO));
  const phenomenon = titleCase(str(a.FENOMENO)) ?? 'Emergencia';
  const group = titleCase(str(a.DES_GRUPAL_FENOMENO));
  const eventDate = sinpadDate(a.FECHA);
  const coords = sinpadCoords(a);
  const afectados = num(a.SAFECTA), damnificados = num(a.SDAMNI), fallecidos = num(a.SFALLE);
  const counts = [
    afectados !== null ? plural(afectados, 'persona afectada', 'personas afectadas') : null,
    damnificados !== null ? plural(damnificados, 'damnificada', 'damnificadas') : null,
    fallecidos ? plural(fallecidos, 'fallecida', 'fallecidas') : null,
  ].filter(Boolean).join(', ');
  const place = [district, province, dept].filter(Boolean).join(', ');
  const situation = str(a.FLG_SITUACION);
  // Un expediente cerrado no prueba que el peligro terminó: estado propio, no 'resuelto'.
  const status = situation && /^cerrad/i.test(situation) ? 'cerrado_en_fuente' : 'sin_datos';
  const incidentId = `sinpad-${id}`;
  const url = sourceUrl(id);
  return {
    incidentId,
    slug: incidentId,
    category: 'emergencia',
    status,
    backing: 'registro_oficial',
    title: district ? `${phenomenon} — ${district}` : phenomenon,
    district, province, departamento: dept,
    lat: coords?.lat ?? null,
    lng: coords?.lng ?? null,
    locationLabel: place || null,
    eventDate,
    publishedAt: eventDate,
    summary: `${group ? `${group}. ` : ''}Registro SINPAD n.º ${id}${counts ? `: ${counts}` : ''}.`,
    whatIsHappening: `INDECI registró en SINPAD una emergencia por ${phenomenon.toLowerCase()}${place ? ` en ${place}` : ''}${eventDate ? '' : ' (sin fecha en la fuente)'}.${counts ? ` La fuente informa ${counts}.` : ''}${situation ? ` Situación en SINPAD: ${situation.toLowerCase()}.` : ' La capa no informa la situación.'} Un expediente cerrado no garantiza que el riesgo haya terminado.`,
    sources: [{
      id: `src-sinpad-${id}`,
      institution: 'Oficial (SINPAD)',
      title: `Registro SINPAD n.º ${id} — ${phenomenon}${district ? `, ${district}` : ''}`,
      url,
      date: eventDate,
      publishedAt: eventDate,
      description: `Registro de la capa EMERGENCIAS_SINPAD de INDECI${counts ? `. ${counts}` : ''}.`,
      isSimulated: false,
      recordType: 'oficial_sinpad',
    }],
    citizenObservations: [],
    relatedIncidentIds: [],
    history: [{ date: eventDate, event: `INDECI registra la emergencia en SINPAD (n.º ${id}).` }],
    sourceSituation: situation,
    loadScript: 'ingestSinpad v1',
  };
}
