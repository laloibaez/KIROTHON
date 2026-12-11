/**
 * Prueba de extremo a extremo de la revisión de fotos contra la API desplegada.
 * Crea 4 reportes "[Prueba automática]" con fotos generadas: ok, vieja, sin metadatos, editada.
 * Si se pasa TOKEN (Cognito), los marca como resueltos para que no aparezcan en el mapa.
 *
 * Uso: API_URL=https://... [TOKEN=...] npx tsx scripts/e2ePhotos.ts
 * Salida: JSON con el veredicto de cada foto (sin datos personales).
 */
// eslint-disable-next-line @typescript-eslint/no-var-requires
const jpeg = require('jpeg-js');
// eslint-disable-next-line @typescript-eslint/no-var-requires
const piexif = require('piexifjs');

const API = (process.env.API_URL ?? '').replace(/\/+$/, '');
const TOKEN = process.env.TOKEN;
if (!API) { console.error('Falta API_URL'); process.exit(1); }

const REPORT = { lat: -6.7714, lng: -79.8409 };
const lima = (ms: number) => {
  const d = new Date(ms - 5 * 3600 * 1000), p = (n: number) => String(n).padStart(2, '0');
  return `${d.getUTCFullYear()}:${p(d.getUTCMonth() + 1)}:${p(d.getUTCDate())} ${p(d.getUTCHours())}:${p(d.getUTCMinutes())}:${p(d.getUTCSeconds())}`;
};
const rational = (deg: number) => {
  const a = Math.abs(deg), d = Math.floor(a), m = Math.floor((a - d) * 60), s = Math.round(((a - d) * 60 - m) * 6000);
  return [[d, 1], [m, 1], [s, 100]];
};

function photo(seed: number, o: { taken?: number; modified?: number; software?: string; gps?: [number, number] } = {}): Buffer {
  const w = 32, h = 32, data = Buffer.alloc(w * h * 4);
  for (let i = 0; i < data.length; i++) data[i] = (i * 7 + seed * 31) % 256; // contenido distinto: hash distinto
  const base = Buffer.from(jpeg.encode({ data, width: w, height: h }, 85).data);
  if (o.taken === undefined && !o.software && !o.gps) return base;
  const zeroth: Record<number, unknown> = {}, exif: Record<number, unknown> = {}, gps: Record<number, unknown> = {};
  if (o.software) zeroth[piexif.ImageIFD.Software] = o.software;
  if (o.modified !== undefined) zeroth[piexif.ImageIFD.DateTime] = lima(o.modified);
  if (o.taken !== undefined) exif[piexif.ExifIFD.DateTimeOriginal] = lima(o.taken);
  if (o.gps) {
    gps[piexif.GPSIFD.GPSLatitudeRef] = o.gps[0] < 0 ? 'S' : 'N'; gps[piexif.GPSIFD.GPSLatitude] = rational(o.gps[0]);
    gps[piexif.GPSIFD.GPSLongitudeRef] = o.gps[1] < 0 ? 'W' : 'E'; gps[piexif.GPSIFD.GPSLongitude] = rational(o.gps[1]);
  }
  return Buffer.from(piexif.insert(piexif.dump({ '0th': zeroth, Exif: exif, GPS: gps }), base.toString('binary')), 'binary');
}

async function send(label: string, img: Buffer) {
  const pre = await fetch(`${API}/presigned-url?filename=prueba.jpg&contentType=image%2Fjpeg`);
  const { uploadUrl, photoKey } = (await pre.json()) as { uploadUrl: string; photoKey: string };
  const put = await fetch(uploadUrl, { method: 'PUT', body: img, headers: { 'Content-Type': 'image/jpeg' } });
  const res = await fetch(`${API}/reports`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ description: `[Prueba automática] foto ${label}`, latitude: REPORT.lat, longitude: REPORT.lng, photoKey }),
  });
  const body = (await res.json()) as { reportId?: string; createdAt?: string; photo?: { status: string; reasons: string[] } | null; error?: string };
  let resolved: number | null = null;
  if (TOKEN && body.reportId) {
    const p = await fetch(`${API}/reports/${body.reportId}`, {
      method: 'PATCH', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${TOKEN}` },
      body: JSON.stringify({ status: 'resolved', createdAt: body.createdAt }),
    });
    resolved = p.status;
  }
  return { label, upload: put.status, post: res.status, photo: body.photo ?? null, error: body.error ?? null, reportId: body.reportId ?? null, resolved };
}

(async () => {
  const now = Date.now();
  const results = [
    await send('ok', photo(1, { taken: now - 10 * 60000, modified: now - 10 * 60000, gps: [-6.772, -79.841] })),
    await send('vieja', photo(2, { taken: now - 30 * 86400000 })),
    await send('sin_metadatos', photo(3)),
    await send('editada', photo(4, { taken: now - 3 * 3600000, modified: now - 3600000, software: 'Adobe Photoshop 25.0 (Windows)' })),
  ];
  console.log(JSON.stringify(results, null, 2));
})().catch(e => { console.error(e instanceof Error ? e.message : e); process.exit(1); });
