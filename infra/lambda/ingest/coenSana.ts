/**
 * Reporte COEN-INDECI de Saña (plan §7): extracción literal de la página pública.
 *
 * Solo se toma lo que el texto afirma: encabezado (n.º de reporte, fecha y hora de
 * emisión), fecha y hora de la ocurrencia y la descripción de los hechos. Nada se
 * infiere. La ubicación administrativa (UBIGEO) se toma de SINPAD y se anota así.
 */
import { TERRITORY } from './config';
import type { NormalizedRecord, SourceRecord } from './types';

export const COEN_SANA_URL =
  'https://portal.indeci.gob.pe/emergencias/reporte-preliminar-n-1222-7-12-2026-coen-indeci-1130-horas-lluvias-intensas-en-el-distrito-de-sana-lambayeque/';

/**
 * Referencia del distrito según SINPAD (examples/sinpad-real/04-sana-referencia.raw.json):
 * DISTRITO «SAÑA», PROVINCIA «CHICLAYO», COD_UBIGEO «140115», NUM_POSX/NUM_POSY del distrito.
 */
export const SANA_SINPAD_REFERENCE = { ubigeo: '140115', provincia: 'Chiclayo', lng: -79.5836, lat: -6.9231 } as const;

export interface CoenExtract {
  heading: string;
  reportKind: string;          // «REPORTE COMPLEMENTARIO»
  reportNumber: string;        // «17204»
  issuedDate: string;          // «10/12/2026»
  issuedTime: string | null;   // «13:00»
  eventDate: string;           // «07/12/2026»
  eventTime: string | null;    // «02:30»
  description: string;
  pdfUrl: string | null;
}

const decode = (s: string) => s
  .replace(/&#8211;/g, '–').replace(/&#8212;/g, '—').replace(/&nbsp;/g, ' ')
  .replace(/&amp;/g, '&').replace(/&quot;/g, '"').replace(/&#039;|&#8217;/g, '’')
  .replace(/&#(\d+);/g, (_m, n) => String.fromCharCode(Number(n)));
const plain = (html: string) => decode(html.replace(/<[^>]+>/g, ' ')).replace(/\s+/g, ' ').trim();

/** Extrae los hechos de la página. Devuelve un motivo si la estructura no es la esperada. */
export function parseCoenPage(html: string): CoenExtract | string {
  const h1 = /<h1[^>]*>([\s\S]*?)<\/h1>/i.exec(html);
  if (!h1) return 'No se encontró el encabezado del reporte.';
  const heading = plain(h1[1]);
  const head = /(REPORTE\s+(?:COMPLEMENTARIO|PRELIMINAR))\s+N\.?\s*[°º]\s*(\d+)\s*[–-]\s*(\d{2}\/\d{2}\/\d{4})(?:.*?(\d{2}:\d{2})\s*HORAS)?/i.exec(heading);
  if (!head) return 'El encabezado no tiene el formato «REPORTE … N.° … – dd/mm/aaaa».';

  const hechos = html.slice(Math.max(0, html.search(/HECHOS/i)));
  const rows = [...hechos.matchAll(/<tr[^>]*>([\s\S]*?)<\/tr>/gi)].map((m) => [...m[1].matchAll(/<td[^>]*>([\s\S]*?)<\/td>/gi)].map((c) => plain(c[1])));
  const data = rows.find((r) => r.length >= 2 && /\d{2}\/\d{2}\/\d{4}/.test(r[0]));
  if (!data) return 'No se encontró la fila de hechos con fecha de ocurrencia.';
  const when = /(\d{2}\/\d{2}\/\d{4})(?:\s+(\d{2}:\d{2})\s*horas)?/i.exec(data[0]);
  if (!when || !data[1]) return 'La fila de hechos no tiene fecha o descripción.';

  const pdf = /href="(https?:\/\/[^"]+\.pdf)"[^>]*download/i.exec(hechos) ?? /href="(https?:\/\/portal\.indeci\.gob\.pe\/wp-content\/uploads\/[^"]+\.pdf)"/i.exec(html);
  return {
    heading,
    reportKind: head[1].toUpperCase().replace(/\s+/g, ' '),
    reportNumber: head[2],
    issuedDate: head[3],
    issuedTime: head[4] ?? null,
    eventDate: when[1],
    eventTime: when[2] ?? null,
    description: data[1],
    pdfUrl: pdf ? pdf[1] : null,
  };
}

const toIsoLima = (dmy: string, hm: string | null) => {
  const [d, m, y] = dmy.split('/');
  return `${y}-${m}-${d}T${hm ?? '00:00'}:00-05:00`;
};

export function normalizeCoen(x: CoenExtract, retrievedAt: string, procedencia: 'oficial' | 'archivado', archivedAt?: string): SourceRecord {
  const originalId = `${x.reportKind === 'REPORTE PRELIMINAR' ? 'RP' : 'RC'}-${x.reportNumber}`;
  const ref = SANA_SINPAD_REFERENCE;
  const statesProvince = /provincia de ([\p{L} ]+?)[.,]/iu.exec(x.description)?.[1]?.trim() ?? null;
  const normalized: NormalizedRecord = {
    recordClass: 'emergencia_registrada',
    hazard: 'lluvias',
    hazardOriginal: 'LLUVIAS INTENSAS (categoría del reporte)',
    title: 'Lluvias intensas — Saña',
    eventDate: toIsoLima(x.eventDate, x.eventTime),
    dateNote: x.eventTime
      ? 'Fecha y hora de la ocurrencia según el reporte (hora de Perú).'
      : 'El reporte da la fecha sin hora; se usa 00:00 de Lima.',
    location: {
      departamento: TERRITORY.departamento,
      provincia: ref.provincia,
      distrito: 'Saña',
      ubigeo: ref.ubigeo,
      originalGeometry: null,
      displayPoint: { type: 'Point', coordinates: [ref.lng, ref.lat] },
      scope: 'distrito',
      precision: 'Solo distrito: el reporte no da coordenadas. Punto de referencia del distrito según SINPAD (UBIGEO 140115).',
    },
    statusOriginal: null,
    statements: [
      `${x.reportKind.charAt(0)}${x.reportKind.slice(1).toLowerCase()} n.º ${x.reportNumber} del COEN-INDECI, emitido el ${x.issuedDate}${x.issuedTime ? ` a las ${x.issuedTime} horas` : ''}.`,
      `Ocurrencia: ${x.eventDate}${x.eventTime ? `, ${x.eventTime} horas` : ''}.`,
      x.description,
      ...(statesProvince && statesProvince.toLowerCase() !== ref.provincia.toLowerCase()
        ? [`Nota: el reporte dice «provincia de ${statesProvince}»; SINPAD ubica el distrito de Saña (UBIGEO ${ref.ubigeo}) en la provincia de ${ref.provincia}.`]
        : []),
    ],
  };
  return {
    sourceKey: `coen#${originalId}`,
    source: 'coen',
    institution: 'COEN-INDECI',
    originalId,
    // Página pública del plan (§7); el PDF original queda en `original.pdfUrl`.
    originalUrl: COEN_SANA_URL,
    procedencia,
    ...(archivedAt ? { archivedAt } : {}),
    original: { pageUrl: COEN_SANA_URL, ...x },
    normalized,
    retrievedAt,
  };
}

export async function fetchCoenSana(timeoutMs = 20_000, fetchImpl: typeof fetch = fetch): Promise<{ kind: 'ok'; html: string; retrievedAt: string } | { kind: 'error'; message: string; retrievedAt: string }> {
  const retrievedAt = new Date().toISOString();
  try {
    const res = await fetchImpl(COEN_SANA_URL, { signal: AbortSignal.timeout(timeoutMs) });
    if (!res.ok) return { kind: 'error', message: `HTTP ${res.status}`, retrievedAt };
    return { kind: 'ok', html: await res.text(), retrievedAt };
  } catch (e) {
    return { kind: 'error', message: e instanceof Error ? e.message : 'error de red', retrievedAt };
  }
}
