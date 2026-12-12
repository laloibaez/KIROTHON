/** Validación de entradas en el límite de confianza (cuerpos HTTP). */
import { createHash } from 'crypto';
import { HttpError } from './errors';
import type { AltaPayload, RetiroPayload, RequestType, IncidentStatus } from './types';
import { INCIDENT_STATUSES } from './types';

export const DEPARTAMENTOS = [
  'Amazonas', 'Áncash', 'Apurímac', 'Arequipa', 'Ayacucho', 'Cajamarca',
  'Callao', 'Cusco', 'Huancavelica', 'Huánuco', 'Ica', 'Junín',
  'La Libertad', 'Lambayeque', 'Lima', 'Loreto', 'Madre de Dios',
  'Moquegua', 'Pasco', 'Piura', 'Puno', 'San Martín', 'Tacna', 'Tumbes', 'Ucayali',
] as const;

export const EVENT_TYPES = ['Inundación', 'Lluvia intensa', 'Huaico', 'Derrumbe', 'Vía bloqueada', 'Otro'] as const;

export const PHOTO_TYPES: Record<string, 'jpg' | 'png' | 'webp'> = {
  'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp',
};
export const MAX_PHOTO_BYTES = 5 * 1024 * 1024;

// Recuadro aproximado del Perú
const LAT_RANGE = [-18.6, 0.2] as const;
const LNG_RANGE = [-81.6, -68.4] as const;

const bad = (msg: string) => new HttpError(400, msg, 'VALIDATION');

export function parseJsonBody(body: string | undefined | null, isBase64 = false): Record<string, unknown> {
  if (!body) throw bad('Falta el cuerpo de la petición.');
  const text = isBase64 ? Buffer.from(body, 'base64').toString('utf8') : body;
  if (text.length > 20_000) throw bad('El cuerpo es demasiado grande.');
  let parsed: unknown;
  try { parsed = JSON.parse(text); } catch { throw bad('El cuerpo no es JSON válido.'); }
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) throw bad('El cuerpo debe ser un objeto JSON.');
  return parsed as Record<string, unknown>;
}

function str(v: unknown, field: string, min: number, max: number): string {
  if (typeof v !== 'string') throw bad(`«${field}» es obligatorio.`);
  const s = v.trim();
  if (s.length < min) throw bad(`«${field}» debe tener al menos ${min} caracteres.`);
  if (s.length > max) throw bad(`«${field}» admite hasta ${max} caracteres.`);
  return s;
}

function num(v: unknown, field: string, [lo, hi]: readonly [number, number]): number {
  if (typeof v !== 'number' || !Number.isFinite(v) || v < lo || v > hi) {
    throw bad(`«${field}» debe ser un número entre ${lo} y ${hi}.`);
  }
  return v;
}

export function clientRequestIdOf(v: unknown): string {
  if (typeof v !== 'string' || !/^[A-Za-z0-9_-]{8,64}$/.test(v)) {
    throw bad('«clientRequestId» debe tener entre 8 y 64 caracteres (letras, números, «-» o «_»). Usa un UUID por solicitud.');
  }
  return v;
}

/** requestId determinista: el mismo usuario y clientRequestId producen el mismo ID. */
export function requestIdFor(sub: string, clientRequestId: string): string {
  return 'req-' + createHash('sha256').update(`${sub}:${clientRequestId}`).digest('hex').slice(0, 24);
}

export function photoPrefix(sub: string, requestId: string): string {
  return `requests/${sub}/${requestId}/`;
}

export function contentTypeOf(v: unknown): string {
  const ct = typeof v === 'string' ? v.toLowerCase() : 'image/jpeg';
  if (!PHOTO_TYPES[ct]) throw bad('«contentType» debe ser image/jpeg, image/png o image/webp.');
  return ct;
}

export function requestTypeOf(v: unknown): RequestType {
  if (v !== 'alta' && v !== 'retiro') throw bad('«type» debe ser «alta» o «retiro».');
  return v;
}

export function altaOf(v: unknown): AltaPayload {
  if (!v || typeof v !== 'object') throw bad('Falta «alta» con los datos del incidente.');
  const o = v as Record<string, unknown>;
  const eventType = str(o.eventType, 'alta.eventType', 2, 40);
  if (!(EVENT_TYPES as readonly string[]).includes(eventType)) {
    throw bad(`«alta.eventType» debe ser uno de: ${EVENT_TYPES.join(', ')}.`);
  }
  const departamento = str(o.departamento, 'alta.departamento', 2, 40);
  if (!(DEPARTAMENTOS as readonly string[]).includes(departamento)) throw bad('«alta.departamento» no es un departamento del Perú.');
  return {
    eventType,
    description: str(o.description, 'alta.description', 10, 500),
    departamento,
    district: str(o.district, 'alta.district', 2, 80),
    lat: num(o.lat, 'alta.lat', LAT_RANGE),
    lng: num(o.lng, 'alta.lng', LNG_RANGE),
  };
}

export function retiroOf(v: unknown): RetiroPayload {
  if (!v || typeof v !== 'object') throw bad('Falta «retiro» con el ID del incidente y el motivo.');
  const o = v as Record<string, unknown>;
  const incidentId = str(o.incidentId, 'retiro.incidentId', 3, 120);
  if (!/^[A-Za-z0-9_-]+$/.test(incidentId)) throw bad('«retiro.incidentId» no es un ID válido.');
  return { incidentId, reason: str(o.reason, 'retiro.reason', 10, 500) };
}

export function statusOf(v: unknown): IncidentStatus {
  if (typeof v !== 'string' || !(INCIDENT_STATUSES as readonly string[]).includes(v)) {
    throw bad(`«status» debe ser uno de: ${INCIDENT_STATUSES.join(', ')}.`);
  }
  return v as IncidentStatus;
}

export function limitOf(v: string | undefined, def = 50, max = 100): number {
  const n = v ? parseInt(v, 10) : def;
  return Number.isFinite(n) && n > 0 ? Math.min(n, max) : def;
}

export function hashPayload(value: unknown): string {
  return createHash('sha256').update(JSON.stringify(value)).digest('hex');
}
