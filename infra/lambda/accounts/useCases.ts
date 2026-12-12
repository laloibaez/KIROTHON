/**
 * Casos de uso: perfil propio, eliminación de cuenta, alertas de la administración y usuarios registrados.
 * Quién llama sale SIEMPRE del token (claims verificados por API Gateway), nunca del cuerpo ni de la URL.
 */
import type { APIGatewayProxyEventV2 } from 'aws-lambda';
import { requireAdmin, requireCaller, ADMIN_GROUP, AUTHORITY_GROUP } from '../trama/auth';
import { HttpError } from '../trama/errors';
import { parseJsonBody, PHOTO_TYPES } from '../trama/validation';
import { ALL_PERU, isZoneCode, zoneLabel, zonesOverlap } from '../zones/zones';
import {
  AccountDeps, AlertRecord, Level, LEVELS, Profile, Result, Role, AVATAR_MAX_BYTES, ALERT_IMAGE_MAX_BYTES, CONFIRM_WORD, FileStore,
} from './model';

const bad = (m: string) => new HttpError(400, m, 'VALIDATION');
const norm = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();

// ── Imágenes ───────────────────────────────────────────────────────────────
export type ImageExt = 'jpg' | 'png' | 'webp';
/** Formato real según los primeros bytes (no se confía en el nombre ni en el Content-Type). */
export function sniffImage(b: Uint8Array): ImageExt | null {
  if (b.length > 3 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return 'jpg';
  if (b.length > 8 && b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47 && b[4] === 0x0d && b[5] === 0x0a && b[6] === 0x1a && b[7] === 0x0a) return 'png';
  if (b.length > 12 && String.fromCharCode(...b.subarray(0, 4)) === 'RIFF' && String.fromCharCode(...b.subarray(8, 12)) === 'WEBP') return 'webp';
  return null;
}
const FORMAT_MSG = 'Formato no permitido. Usa una imagen JPG, PNG o WebP.';
function extOf(contentType: unknown): ImageExt {
  const ext = typeof contentType === 'string' ? PHOTO_TYPES[contentType.toLowerCase()] : undefined;
  if (!ext) throw bad(FORMAT_MSG);
  return ext;
}
const mb = (n: number) => `${Math.round(n / 1024 / 1024)} MB`;

/** Comprueba tamaño y formato real de un archivo ya subido. Si no cumple, lo borra y avisa. */
async function verifyUploadedImage(files: FileStore, key: string, ext: ImageExt, maxBytes: number): Promise<void> {
  const head = await files.head(key);
  if (!head) throw bad('No se encontró la imagen: súbela otra vez.');
  if (head.size > maxBytes || head.size < 16) {
    await files.remove(key);
    throw bad(head.size > maxBytes ? `La imagen supera el máximo de ${mb(maxBytes)}.` : 'La imagen está vacía o dañada.');
  }
  const real = sniffImage(await files.readStart(key, 32));
  if (!real || real !== ext) { await files.remove(key); throw bad(FORMAT_MSG); }
}

// ── Perfil ─────────────────────────────────────────────────────────────────
async function profileView(d: AccountDeps, p: Profile, isAdmin: boolean) {
  return {
    userId: p.userId, email: p.email, displayName: p.displayName ?? null, zoneUbigeo: p.zoneUbigeo ?? null,
    zoneLabel: p.zoneUbigeo ? zoneLabel(p.zoneUbigeo) : null, photoUrl: p.photoKey ? await d.files.presignGet(p.photoKey, 3600) : null,
    createdAt: p.createdAt, isAdmin,
  };
}
async function ensureProfile(d: AccountDeps, sub: string, username: string): Promise<Profile> {
  const found = await d.profiles.get(sub);
  if (found) return found;
  const now = d.now().toISOString();
  const p: Profile = { userId: sub, email: await d.identity.email(username), createdAt: now, updatedAt: now };
  await d.profiles.put(p);
  return p;
}

// GET /api/me
export async function getMe(d: AccountDeps, event: APIGatewayProxyEventV2): Promise<Result> {
  const c = requireCaller(event);
  return { status: 200, body: await profileView(d, await ensureProfile(d, c.sub, c.username), c.isAdmin) };
}

// PUT /api/me  { displayName?, zoneUbigeo?, photoKey?, removePhoto? }
export async function updateMe(d: AccountDeps, event: APIGatewayProxyEventV2): Promise<Result> {
  const c = requireCaller(event);
  const b = parseJsonBody(event.body, event.isBase64Encoded);
  const p = { ...(await ensureProfile(d, c.sub, c.username)) };
  const oldPhoto = p.photoKey;

  if (b.displayName !== undefined) {
    if (b.displayName === null || b.displayName === '') delete p.displayName;
    else if (typeof b.displayName !== 'string' || b.displayName.trim().length < 2 || b.displayName.trim().length > 60) throw bad('El nombre debe tener entre 2 y 60 caracteres.');
    else p.displayName = b.displayName.trim().replace(/\s+/g, ' ');
  }
  if (b.zoneUbigeo !== undefined) {
    if (b.zoneUbigeo === null || b.zoneUbigeo === '') delete p.zoneUbigeo;
    else if (!isZoneCode(b.zoneUbigeo) || b.zoneUbigeo === ALL_PERU) throw bad('La zona no es válida.');
    else p.zoneUbigeo = b.zoneUbigeo;
  }
  if (b.removePhoto === true) delete p.photoKey;
  if (b.photoKey !== undefined) {
    const m = typeof b.photoKey === 'string' ? new RegExp(`^avatars/${c.sub}/[0-9a-f-]{36}\\.(jpg|png|webp)$`).exec(b.photoKey) : null;
    if (!m) throw bad('La foto no es válida: usa el valor devuelto al pedir la subida.');
    await verifyUploadedImage(d.files, b.photoKey as string, m[1] as ImageExt, AVATAR_MAX_BYTES);
    p.photoKey = b.photoKey as string;
  }
  p.updatedAt = d.now().toISOString();
  await d.profiles.put(p);
  if (oldPhoto && oldPhoto !== p.photoKey) await d.files.remove(oldPhoto).catch(() => undefined);
  return { status: 200, body: await profileView(d, p, c.isAdmin) };
}

// POST /api/me/photo-upload  { contentType, size? }
export async function photoUploadUrl(d: AccountDeps, event: APIGatewayProxyEventV2): Promise<Result> {
  const c = requireCaller(event);
  const b = parseJsonBody(event.body, event.isBase64Encoded);
  const ext = extOf(b.contentType);
  if (b.size !== undefined && (typeof b.size !== 'number' || b.size > AVATAR_MAX_BYTES)) throw bad(`La foto supera el máximo de ${mb(AVATAR_MAX_BYTES)}.`);
  const photoKey = `avatars/${c.sub}/${d.newId()}.${ext}`;
  const type = Object.keys(PHOTO_TYPES).find(k => PHOTO_TYPES[k] === ext)!;
  return { status: 200, body: { uploadUrl: await d.files.presignPut(photoKey, type), photoKey, maxBytes: AVATAR_MAX_BYTES } };
}

// DELETE /api/me  { confirm: "CONFIRMAR" }  — solo la cuenta de quien llama
export async function deleteMe(d: AccountDeps, event: APIGatewayProxyEventV2): Promise<Result> {
  const c = requireCaller(event);
  const b = parseJsonBody(event.body, event.isBase64Encoded);
  if (typeof b.confirm !== 'string' || b.confirm.trim() !== CONFIRM_WORD) throw bad(`Para eliminar la cuenta escribe ${CONFIRM_WORD}.`);
  // Primero lo que se conserva sin datos del autor; la cuenta se borra al final para poder reintentar si algo falla.
  const reports = await d.anonymizer.reports(c.sub);
  await d.anonymizer.requests(c.sub);
  await d.anonymizer.connections(c.sub);
  await d.files.removePrefix(`avatars/${c.sub}/`);
  await d.profiles.delete(c.sub);
  await d.identity.deleteUser(c.username);
  return { status: 200, body: { deleted: true, reportsKeptWithoutAuthor: reports } };
}

// ── Alertas de la administración ───────────────────────────────────────────
export async function alertView(files: FileStore, a: AlertRecord) {
  return {
    alertId: a.alertId, title: a.title, message: a.message, level: a.level, zones: a.zones,
    zoneLabels: a.zones.map(zoneLabel), createdAt: a.createdAt, source: 'Autoridades',
    imageUrl: a.imageKey ? await files.presignGet(a.imageKey, 3600).catch(() => null) : null,
  };
}

// GET /api/alerts?zone=  (público)
export async function listPublicAlerts(d: AccountDeps, event: APIGatewayProxyEventV2): Promise<Result> {
  const zone = event.queryStringParameters?.zone;
  if (zone !== undefined && zone !== '' && (!isZoneCode(zone) || zone === ALL_PERU)) throw bad('La zona no es válida.');
  const all = await d.alerts.list();
  const items = all.filter(a => !zone || a.zones.includes(ALL_PERU) || a.zones.some(t => zonesOverlap(zone, t))).slice(0, 100);
  return { status: 200, body: { items: await Promise.all(items.map(a => alertView(d.files, a))) } };
}

// GET /api/admin/alerts
export async function listAdminAlerts(d: AccountDeps, event: APIGatewayProxyEventV2): Promise<Result> {
  requireAdmin(event);
  const items = (await d.alerts.list()).slice(0, 100);
  return { status: 200, body: { items: await Promise.all(items.map(a => alertView(d.files, a))) } };
}

// POST /api/admin/alerts/upload-url  { contentType }
export async function alertImageUploadUrl(d: AccountDeps, event: APIGatewayProxyEventV2): Promise<Result> {
  requireAdmin(event);
  const b = parseJsonBody(event.body, event.isBase64Encoded);
  const ext = extOf(b.contentType);
  const imageKey = `alerts/${d.newId()}.${ext}`;
  const type = Object.keys(PHOTO_TYPES).find(k => PHOTO_TYPES[k] === ext)!;
  return { status: 200, body: { uploadUrl: await d.files.presignPut(imageKey, type), imageKey, maxBytes: ALERT_IMAGE_MAX_BYTES } };
}

// POST /api/admin/alerts
export async function createAlert(d: AccountDeps, event: APIGatewayProxyEventV2): Promise<Result> {
  const c = requireAdmin(event);
  const b = parseJsonBody(event.body, event.isBase64Encoded);
  const title = typeof b.title === 'string' ? b.title.trim() : '';
  const message = typeof b.message === 'string' ? b.message.trim() : '';
  if (title.length < 3 || title.length > 100) throw bad('El título debe tener entre 3 y 100 caracteres.');
  if (message.length < 3 || message.length > 1000) throw bad('El mensaje debe tener entre 3 y 1000 caracteres.');
  if (!LEVELS.includes(b.level as Level)) throw bad('El nivel de riesgo no es válido.');
  if (!Array.isArray(b.zones) || b.zones.length < 1 || b.zones.length > 20 || !b.zones.every(isZoneCode)) throw bad('Elige entre 1 y 20 zonas válidas.');
  const zones = b.zones.includes(ALL_PERU) ? [ALL_PERU] : [...new Set(b.zones as string[])];
  const a: AlertRecord = { alertId: d.newId(), title, message, level: b.level as Level, zones, createdAt: d.now().toISOString(), createdBy: c.sub };
  if (b.imageKey !== undefined && b.imageKey !== null) {
    const m = typeof b.imageKey === 'string' ? /^alerts\/[0-9a-f-]{36}\.(jpg|png|webp)$/.exec(b.imageKey) : null;
    if (!m) throw bad('La imagen no es válida: usa el valor devuelto al pedir la subida.');
    await verifyUploadedImage(d.files, b.imageKey as string, m[1] as ImageExt, ALERT_IMAGE_MAX_BYTES);
    a.imageKey = b.imageKey as string;
  }
  await d.alerts.put(a);
  return { status: 201, body: await alertView(d.files, a) };
}

// DELETE /api/admin/alerts/{id}
export async function deleteAlert(d: AccountDeps, event: APIGatewayProxyEventV2): Promise<Result> {
  requireAdmin(event);
  const id = event.pathParameters?.id ?? '';
  if (!/^[0-9a-f-]{36}$/.test(id)) throw bad('El id de la alerta no es válido.');
  const a = await d.alerts.get(id);
  if (!a) throw new HttpError(404, 'La alerta no existe.', 'NOT_FOUND');
  await d.alerts.delete(id);
  if (a.imageKey) await d.files.remove(a.imageKey).catch(() => undefined);
  return { status: 200, body: { deleted: true } };
}

// ── Usuarios registrados (solo administración) ─────────────────────────────
// GET /api/admin/users?q=&zone=&role=&limit=&offset=
export async function listUsers(d: AccountDeps, event: APIGatewayProxyEventV2): Promise<Result> {
  requireAdmin(event);
  const qs = event.queryStringParameters ?? {};
  const q = norm((qs.q ?? '').trim()).slice(0, 80);
  const zone = qs.zone ?? '';
  if (zone && (!isZoneCode(zone) || zone === ALL_PERU)) throw bad('La zona no es válida.');
  const role = qs.role ?? '';
  if (role && !['admin', 'autoridad', 'ciudadano'].includes(role)) throw bad('El rol no es válido.');
  const limit = Math.min(100, Math.max(1, Number(qs.limit ?? 25) || 25));
  const offset = Math.max(0, Number(qs.offset ?? 0) || 0);

  const [users, admins, authorities] = await Promise.all([d.identity.listUsers(), d.identity.membersOf(ADMIN_GROUP), d.identity.membersOf(AUTHORITY_GROUP)]);
  const roleOf = (username: string): Role => (admins.has(username) ? 'admin' : authorities.has(username) ? 'autoridad' : 'ciudadano');
  const profiles = new Map<string, Profile>();
  for (let i = 0; i < users.length; i += 100) {
    for (const p of await d.profiles.batchGet(users.slice(i, i + 100).map(u => u.userId))) profiles.set(p.userId, p);
  }
  const rows = users.map(u => {
    const p = profiles.get(u.userId);
    return {
      userId: u.userId, email: u.email, displayName: p?.displayName ?? null, zoneUbigeo: p?.zoneUbigeo ?? null,
      zoneLabel: p?.zoneUbigeo ? zoneLabel(p.zoneUbigeo) : null, createdAt: u.createdAt, status: u.status,
      enabled: u.enabled, role: roleOf(u.username),
    };
  });
  const matched = rows
    .filter(r => !q || norm(`${r.email} ${r.displayName ?? ''}`).includes(q))
    .filter(r => !zone || (r.zoneUbigeo !== null && zonesOverlap(r.zoneUbigeo, zone)))
    .filter(r => !role || r.role === role)
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  const byRole = { admin: rows.filter(r => r.role === 'admin').length, autoridad: rows.filter(r => r.role === 'autoridad').length, ciudadano: rows.filter(r => r.role === 'ciudadano').length };
  return { status: 200, body: { total: rows.length, matched: matched.length, byRole, items: matched.slice(offset, offset + limit), offset, limit } };
}
