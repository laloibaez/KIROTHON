/**
 * Revisión de fotos de reportes (servidor). Funciones puras: se prueban sin AWS.
 *
 * Reglas:
 *  - Fecha de toma fuera de [ahora − 7 días, ahora + 5 min]  → "rechazada" (se descarta SOLO la foto)
 *  - Sin metadatos (ni en el archivo ni declarados)          → "por_verificar"
 *  - Software de edición (Photoshop, GIMP, Lightroom, Snapseed, Canva)        → "sospechosa"
 *  - ModifyDate distinta de DateTimeOriginal por más de 10 min                → "sospechosa"
 *  - GPS de la foto a más de 2 km del punto del reporte                       → "sospechosa"
 *  - Hash repetido (ya usado en otro reporte)                                 → "sospechosa"
 *  "sospechosa" baja la confianza; no bloquea el reporte.
 *
 * Fechas EXIF: se leen como texto ("YYYY:MM:DD HH:MM:SS"). Se usa OffsetTimeOriginal
 * si existe; si no, se asume America/Lima (UTC−5), zona del piloto.
 */
import exifr from 'exifr';

export type PhotoStatus = 'sin_alertas' | 'por_verificar' | 'sospechosa' | 'rechazada';
export type Reason =
  | 'fecha_fuera_de_rango' | 'sin_metadatos' | 'software_edicion' | 'fecha_modificacion'
  | 'gps_lejano' | 'foto_repetida' | 'formato_no_soportado' | 'metadatos_declarados';

export interface PhotoMeta {
  dateTimeOriginal: string | null;
  offsetTimeOriginal: string | null;
  modifyDate: string | null;
  software: string | null;
  gpsLat: number | null;
  gpsLng: number | null;
}

export interface PhotoCheck {
  status: PhotoStatus;
  reasons: Reason[];
  takenAt: string | null;
  metaSource: 'archivo' | 'declarado' | 'ninguno';
  sha256: string;
}

export const MAX_AGE_MS = 7 * 24 * 3600 * 1000;
export const MAX_FUTURE_MS = 5 * 60 * 1000;
export const MAX_EDIT_GAP_MS = 10 * 60 * 1000;
export const MAX_GPS_DISTANCE_M = 2000;
export const EDIT_SOFTWARE = /photoshop|gimp|lightroom|snapseed|canva/i;
const DEFAULT_OFFSET = '-05:00';

export type ImageKind = 'jpeg' | 'png' | 'other';
export function imageKind(b: Buffer): ImageKind {
  if (b.length > 3 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return 'jpeg';
  if (b.length > 8 && b.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return 'png';
  return 'other';
}

/** "2026:12:11 10:30:00" + "-05:00" → Date. null si no se puede interpretar. */
export function parseExifDate(v: string | null, offset: string | null): Date | null {
  if (!v) return null;
  const m = /^(\d{4})[:-](\d{2})[:-](\d{2})[ T](\d{2}):(\d{2}):(\d{2})/.exec(v.trim());
  if (!m) return null;
  const off = offset && /^[+-]\d{2}:\d{2}$/.test(offset) ? offset : DEFAULT_OFFSET;
  const d = new Date(`${m[1]}-${m[2]}-${m[3]}T${m[4]}:${m[5]}:${m[6]}${off}`);
  return Number.isNaN(d.getTime()) ? null : d;
}

const str = (v: unknown) => (typeof v === 'string' && v.trim() ? v.trim() : v instanceof Date ? null : null);
const num = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) ? v : null);

/** Lee los metadatos del archivo real (lo que subió el navegador). */
export async function readFileMeta(b: Buffer): Promise<PhotoMeta | null> {
  try {
    const raw = (await exifr.parse(b, { tiff: true, exif: true, gps: true, xmp: false, icc: false, iptc: false, reviveValues: false })) as Record<string, unknown> | undefined;
    let gps: { latitude?: number; longitude?: number } | undefined;
    try { gps = (await exifr.gps(b)) ?? undefined; } catch { gps = undefined; }
    if (!raw && !gps) return null;
    const meta: PhotoMeta = {
      dateTimeOriginal: str(raw?.DateTimeOriginal) ?? str(raw?.CreateDate),
      offsetTimeOriginal: str(raw?.OffsetTimeOriginal),
      modifyDate: str(raw?.ModifyDate),
      software: str(raw?.Software),
      gpsLat: num(gps?.latitude),
      gpsLng: num(gps?.longitude),
    };
    return hasAny(meta) ? meta : null;
  } catch {
    return null;
  }
}

export function hasAny(m: PhotoMeta | null | undefined): boolean {
  return Boolean(m && (m.dateTimeOriginal || m.modifyDate || m.software || m.gpsLat !== null));
}

/** Valida y limpia los metadatos que declara el navegador (no confiables, solo respaldo). */
export function sanitizeDeclared(v: unknown): PhotoMeta | null {
  if (typeof v !== 'object' || v === null) return null;
  const o = v as Record<string, unknown>;
  const s = (x: unknown) => (typeof x === 'string' && x.length <= 40 ? x : null);
  const lat = num(o.gpsLat), lng = num(o.gpsLng);
  const m: PhotoMeta = {
    dateTimeOriginal: s(o.dateTimeOriginal), offsetTimeOriginal: s(o.offsetTimeOriginal),
    modifyDate: s(o.modifyDate), software: typeof o.software === 'string' ? o.software.slice(0, 80) : null,
    gpsLat: lat !== null && Math.abs(lat) <= 90 ? lat : null, gpsLng: lng !== null && Math.abs(lng) <= 180 ? lng : null,
  };
  return hasAny(m) ? m : null;
}

function distanceM(aLat: number, aLng: number, bLat: number, bLng: number) {
  const R = 6371000, rad = (d: number) => (d * Math.PI) / 180;
  const h = Math.sin(rad(bLat - aLat) / 2) ** 2 + Math.cos(rad(aLat)) * Math.cos(rad(bLat)) * Math.sin(rad(bLng - aLng) / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}

export interface EvaluateInput {
  fileMeta: PhotoMeta | null;
  declared: PhotoMeta | null;
  kind: ImageKind;
  reportLat: number;
  reportLng: number;
  duplicate: boolean;
  sha256: string;
  now?: number;
}

export function evaluatePhoto(i: EvaluateInput): PhotoCheck {
  const now = i.now ?? Date.now();
  const reasons: Reason[] = [];
  const meta = i.fileMeta ?? i.declared;
  const metaSource: PhotoCheck['metaSource'] = i.fileMeta ? 'archivo' : i.declared ? 'declarado' : 'ninguno';
  if (metaSource === 'declarado') reasons.push('metadatos_declarados');
  if (i.kind === 'other') reasons.push('formato_no_soportado');

  const taken = meta ? parseExifDate(meta.dateTimeOriginal, meta.offsetTimeOriginal) : null;
  const takenAt = taken ? taken.toISOString() : null;

  if (taken && (taken.getTime() < now - MAX_AGE_MS || taken.getTime() > now + MAX_FUTURE_MS)) {
    return { status: 'rechazada', reasons: ['fecha_fuera_de_rango', ...reasons], takenAt, metaSource, sha256: i.sha256 };
  }

  let suspicious = false;
  if (meta?.software && EDIT_SOFTWARE.test(meta.software)) { reasons.push('software_edicion'); suspicious = true; }
  const modified = meta ? parseExifDate(meta.modifyDate, meta.offsetTimeOriginal) : null;
  if (taken && modified && Math.abs(modified.getTime() - taken.getTime()) > MAX_EDIT_GAP_MS) { reasons.push('fecha_modificacion'); suspicious = true; }
  if (meta && meta.gpsLat !== null && meta.gpsLng !== null && distanceM(meta.gpsLat, meta.gpsLng, i.reportLat, i.reportLng) > MAX_GPS_DISTANCE_M) {
    reasons.push('gps_lejano'); suspicious = true;
  }
  if (i.duplicate) { reasons.push('foto_repetida'); suspicious = true; }

  if (suspicious) return { status: 'sospechosa', reasons, takenAt, metaSource, sha256: i.sha256 };
  if (!hasAny(meta) || i.kind === 'other') return { status: 'por_verificar', reasons: hasAny(meta) ? reasons : ['sin_metadatos', ...reasons], takenAt, metaSource, sha256: i.sha256 };
  return { status: 'sin_alertas', reasons, takenAt, metaSource, sha256: i.sha256 };
}

/**
 * Copia pública sin metadatos.
 * JPEG: quita APP1 (EXIF/XMP, incluye GPS), APP2-APP13 (ICC, IPTC, Photoshop…), APP15 y comentarios.
 *       Conserva APP0 (JFIF) y APP14 (Adobe, necesario para decodificar algunos colores).
 * PNG:  quita eXIf, tEXt, zTXt, iTXt y tIME.
 * Otros formatos: no se genera copia pública (null).
 */
export function stripMetadata(b: Buffer): Buffer | null {
  const kind = imageKind(b);
  if (kind === 'jpeg') {
    const parts: Buffer[] = [b.subarray(0, 2)];
    let i = 2;
    while (i + 4 <= b.length) {
      if (b[i] !== 0xff) return null; // estructura inesperada: no arriesgar
      const marker = b[i + 1];
      if (marker === 0xda) { parts.push(b.subarray(i)); return Buffer.concat(parts); } // SOS: datos de imagen hasta el final
      if (marker === 0xd8 || (marker >= 0xd0 && marker <= 0xd7) || marker === 0x01) { parts.push(b.subarray(i, i + 2)); i += 2; continue; }
      const len = b.readUInt16BE(i + 2);
      const seg = b.subarray(i, i + 2 + len);
      const isApp = marker >= 0xe0 && marker <= 0xef;
      const keep = !isApp ? marker !== 0xfe : marker === 0xe0 || marker === 0xee;
      if (keep) parts.push(seg);
      i += 2 + len;
    }
    return null;
  }
  if (kind === 'png') {
    const drop = new Set(['eXIf', 'tEXt', 'zTXt', 'iTXt', 'tIME']);
    const parts: Buffer[] = [b.subarray(0, 8)];
    let i = 8;
    while (i + 12 <= b.length) {
      const len = b.readUInt32BE(i);
      const type = b.subarray(i + 4, i + 8).toString('latin1');
      const chunk = b.subarray(i, i + 12 + len);
      if (!drop.has(type)) parts.push(chunk);
      i += 12 + len;
      if (type === 'IEND') break;
    }
    return Buffer.concat(parts);
  }
  return null;
}

export const PHOTO_MESSAGES: Record<PhotoStatus, string> = {
  sin_alertas: 'La foto pasó la revisión automática.',
  por_verificar: 'La foto no trae metadatos suficientes: queda por verificar.',
  sospechosa: 'La foto tiene señales de edición o no coincide con el reporte. El reporte se guardó, pero con menos confianza.',
  rechazada: 'La fecha de toma está fuera del rango permitido (últimos 7 días). Se guardó el reporte sin la foto.',
};
