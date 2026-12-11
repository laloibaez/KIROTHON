/**
 * Metadatos de la foto ORIGINAL, leídos con exifr ANTES de comprimir
 * (la compresión por canvas los borra salvo preserveExif en JPEG).
 * Se envían como "declarados": el servidor prefiere los que lee del archivo.
 */
import exifr from 'exifr';

export interface DeclaredPhotoMeta {
  dateTimeOriginal: string | null; // "YYYY:MM:DD HH:MM:SS" tal como viene en EXIF
  offsetTimeOriginal: string | null;
  modifyDate: string | null;
  software: string | null;
  gpsLat: number | null;
  gpsLng: number | null;
  originalSha256: string | null;
  hasMetadata: boolean;
}

const s = (v: unknown) => (typeof v === 'string' && v.trim() ? v.trim() : null);
const n = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) ? v : null);

async function sha256(file: Blob): Promise<string | null> {
  try {
    const buf = await crypto.subtle.digest('SHA-256', await file.arrayBuffer());
    return [...new Uint8Array(buf)].map(b => b.toString(16).padStart(2, '0')).join('');
  } catch { return null; }
}

export async function readPhotoMeta(file: File): Promise<DeclaredPhotoMeta> {
  let raw: Record<string, unknown> | undefined;
  try {
    // reviveValues:false deja las fechas como texto EXIF para no adivinar la zona horaria.
    raw = await exifr.parse(file, { tiff: true, exif: true, gps: true, xmp: false, icc: false, iptc: false, reviveValues: false });
  } catch { raw = undefined; }
  let gps: { latitude?: number; longitude?: number } | undefined;
  try { gps = (await exifr.gps(file)) ?? undefined; } catch { gps = undefined; }
  const meta: DeclaredPhotoMeta = {
    dateTimeOriginal: s(raw?.DateTimeOriginal) ?? s(raw?.CreateDate),
    offsetTimeOriginal: s(raw?.OffsetTimeOriginal),
    modifyDate: s(raw?.ModifyDate),
    software: s(raw?.Software),
    gpsLat: n(gps?.latitude),
    gpsLng: n(gps?.longitude),
    originalSha256: await sha256(file),
    hasMetadata: false,
  };
  meta.hasMetadata = Boolean(meta.dateTimeOriginal || meta.modifyDate || meta.software || meta.gpsLat !== null);
  return meta;
}
