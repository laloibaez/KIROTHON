/**
 * Pruebas con fotos reales (JPEG generados con EXIF controlado):
 * ok, vieja, sin metadatos, editada, GPS lejano, repetida, y copia pública sin metadatos.
 */
import exifr from 'exifr';
// eslint-disable-next-line @typescript-eslint/no-var-requires
const jpeg = require('jpeg-js');
// eslint-disable-next-line @typescript-eslint/no-var-requires
const piexif = require('piexifjs');
import { evaluatePhoto, readFileMeta, stripMetadata, imageKind, parseExifDate } from '../lambda/utils/photoCheck';

const REPORT = { lat: -6.7714, lng: -79.8409 };
const NOW = Date.parse('2026-12-11T18:00:00Z'); // 13:00 en Lima

/** JPEG 16×16 real, codificado con jpeg-js. */
function baseJpeg(): Buffer {
  const w = 16, h = 16, data = Buffer.alloc(w * h * 4, 128);
  return Buffer.from(jpeg.encode({ data, width: w, height: h }, 80).data);
}

/** "YYYY:MM:DD HH:MM:SS" en hora de Lima para un instante dado. */
function exifLima(ms: number): string {
  const d = new Date(ms - 5 * 3600 * 1000);
  const p = (n: number) => String(n).padStart(2, '0');
  return `${d.getUTCFullYear()}:${p(d.getUTCMonth() + 1)}:${p(d.getUTCDate())} ${p(d.getUTCHours())}:${p(d.getUTCMinutes())}:${p(d.getUTCSeconds())}`;
}

function toRational(deg: number) {
  const a = Math.abs(deg), d = Math.floor(a), m = Math.floor((a - d) * 60), s = Math.round(((a - d) * 60 - m) * 60 * 100);
  return [[d, 1], [m, 1], [s, 100]];
}

function withExif(opts: { taken?: number; modified?: number; software?: string; gps?: [number, number] }): Buffer {
  const zeroth: Record<number, unknown> = {};
  const exif: Record<number, unknown> = {};
  const gps: Record<number, unknown> = {};
  if (opts.software) zeroth[piexif.ImageIFD.Software] = opts.software;
  if (opts.modified !== undefined) zeroth[piexif.ImageIFD.DateTime] = exifLima(opts.modified);
  if (opts.taken !== undefined) exif[piexif.ExifIFD.DateTimeOriginal] = exifLima(opts.taken);
  if (opts.gps) {
    gps[piexif.GPSIFD.GPSLatitudeRef] = opts.gps[0] < 0 ? 'S' : 'N';
    gps[piexif.GPSIFD.GPSLatitude] = toRational(opts.gps[0]);
    gps[piexif.GPSIFD.GPSLongitudeRef] = opts.gps[1] < 0 ? 'W' : 'E';
    gps[piexif.GPSIFD.GPSLongitude] = toRational(opts.gps[1]);
  }
  const bytes = piexif.dump({ '0th': zeroth, Exif: exif, GPS: gps });
  return Buffer.from(piexif.insert(bytes, baseJpeg().toString('binary')), 'binary');
}

async function check(b: Buffer, duplicate = false) {
  return evaluatePhoto({ fileMeta: await readFileMeta(b), declared: null, kind: imageKind(b), reportLat: REPORT.lat, reportLng: REPORT.lng, duplicate, sha256: 'x', now: NOW });
}

describe('Revisión de fotos', () => {
  it('foto OK: tomada hace 10 min, GPS cerca, sin software de edición → sin_alertas', async () => {
    const b = withExif({ taken: NOW - 10 * 60000, modified: NOW - 10 * 60000, gps: [-6.772, -79.841] });
    const r = await check(b);
    expect(r.status).toBe('sin_alertas');
    expect(r.metaSource).toBe('archivo');
    expect(r.takenAt).toBe(new Date(NOW - 10 * 60000).toISOString().replace(/\.\d{3}Z$/, '.000Z'));
  });

  it('foto vieja (30 días) → rechazada', async () => {
    const r = await check(withExif({ taken: NOW - 30 * 86400000 }));
    expect(r.status).toBe('rechazada');
    expect(r.reasons).toContain('fecha_fuera_de_rango');
  });

  it('fecha en el futuro (+1 h) → rechazada; +3 min → aceptada', async () => {
    expect((await check(withExif({ taken: NOW + 3600000 }))).status).toBe('rechazada');
    expect((await check(withExif({ taken: NOW + 3 * 60000 }))).status).toBe('sin_alertas');
  });

  it('sin metadatos → por_verificar', async () => {
    const r = await check(baseJpeg());
    expect(r.status).toBe('por_verificar');
    expect(r.reasons).toContain('sin_metadatos');
    expect(r.metaSource).toBe('ninguno');
  });

  it('editada: Software Photoshop y ModifyDate 2 h después → sospechosa', async () => {
    const r = await check(withExif({ taken: NOW - 3 * 3600000, modified: NOW - 3600000, software: 'Adobe Photoshop 25.0 (Windows)' }));
    expect(r.status).toBe('sospechosa');
    expect(r.reasons).toEqual(expect.arrayContaining(['software_edicion', 'fecha_modificacion']));
  });

  it.each(['GIMP 2.10', 'Adobe Lightroom 7.0', 'Snapseed', 'Canva'])('software %s → sospechosa', async (sw) => {
    expect((await check(withExif({ taken: NOW - 60000, software: sw }))).status).toBe('sospechosa');
  });

  it('GPS a más de 2 km del reporte → sospechosa', async () => {
    const r = await check(withExif({ taken: NOW - 60000, gps: [-6.80, -79.84] })); // ~3,2 km al sur
    expect(r.status).toBe('sospechosa');
    expect(r.reasons).toContain('gps_lejano');
  });

  it('hash repetido → sospechosa (no bloquea)', async () => {
    const r = await check(withExif({ taken: NOW - 60000 }), true);
    expect(r.status).toBe('sospechosa');
    expect(r.reasons).toContain('foto_repetida');
  });

  it('metadatos declarados por el navegador se usan solo si el archivo no trae', async () => {
    const r = evaluatePhoto({ fileMeta: null, declared: { dateTimeOriginal: exifLima(NOW - 60000), offsetTimeOriginal: null, modifyDate: null, software: null, gpsLat: null, gpsLng: null },
      kind: 'jpeg', reportLat: REPORT.lat, reportLng: REPORT.lng, duplicate: false, sha256: 'x', now: NOW });
    expect(r.metaSource).toBe('declarado');
    expect(r.reasons).toContain('metadatos_declarados');
  });

  it('fechas EXIF: usa OffsetTimeOriginal y si no, America/Lima', () => {
    expect(parseExifDate('2026:12:11 13:00:00', null)!.toISOString()).toBe('2026-12-11T18:00:00.000Z');
    expect(parseExifDate('2026:12:11 13:00:00', '+00:00')!.toISOString()).toBe('2026-12-11T13:00:00.000Z');
    expect(parseExifDate('basura', null)).toBeNull();
  });
});

describe('Copia pública sin metadatos', () => {
  it('quita EXIF y GPS de un JPEG y la imagen sigue siendo válida', async () => {
    const original = withExif({ taken: NOW - 60000, software: 'Adobe Photoshop', gps: [-6.772, -79.841] });
    expect(await exifr.gps(original)).toBeTruthy();
    const clean = stripMetadata(original)!;
    expect(clean).not.toBeNull();
    expect(await exifr.parse(clean)).toBeUndefined();
    expect(await exifr.gps(clean)).toBeUndefined();
    expect(clean.includes(Buffer.from('Exif\0\0'))).toBe(false);
    expect(clean.includes(Buffer.from('Photoshop'))).toBe(false);
    const decoded = jpeg.decode(clean);
    expect(decoded.width).toBe(16);
    expect(clean.length).toBeLessThan(original.length);
  });

  it('formato desconocido: no genera copia pública', () => {
    expect(stripMetadata(Buffer.from('RIFF....WEBPVP8 '))).toBeNull();
  });
});
