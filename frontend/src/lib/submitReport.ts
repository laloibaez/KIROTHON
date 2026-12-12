/**
 * Envío de reportes.
 *  - Error de RED (sin respuesta): va a la cola offline y se reintenta con espera
 *    creciente (30 s, 1, 2, 4, 8 min), máximo 5 intentos.
 *  - Respuesta 4xx/5xx: NO va a la cola; se muestra el mensaje real del servidor.
 */
import { request, ApiError, NetworkError, errorText } from './api';
import { enqueue, listPending, removePending, savePending, PendingReport } from './offlineQueue';
import type { DeclaredPhotoMeta } from './photoMeta';
import type { PhotoCheck } from '../types';
import { getSession, getAccessToken } from './session';

export const MAX_ATTEMPTS = 5;
const BASE_DELAY_MS = 30_000;
export const backoffMs = (attempts: number) => BASE_DELAY_MS * 2 ** Math.max(0, attempts - 1);

export interface ReportDraft {
  description: string;
  latitude: number;
  longitude: number;
  /** Punto A: desde dónde se crea el reporte (ya redondeado a ~110 m en el dispositivo). */
  reporterLatitude?: number;
  reporterLongitude?: number;
  reporterAccuracy?: number;
  photo?: Blob;
  photoName?: string;
  photoMeta?: DeclaredPhotoMeta;
}

export interface SendResult { reportId: string; createdAt?: string; status?: string; photo: (PhotoCheck & { message?: string }) | null; zone?: { distrito: string; provincia: string; departamento: string } | null }

async function uploadPhoto(photo: Blob, name: string): Promise<string> {
  const type = photo.type || 'image/jpeg';
  const q = new URLSearchParams({ filename: name || 'foto.jpg', contentType: type });
  const { uploadUrl, photoKey } = await request<{ uploadUrl: string; photoKey: string }>(`/presigned-url?${q}`);
  let res: Response;
  try {
    res = await fetch(uploadUrl, { method: 'PUT', body: photo, headers: { 'Content-Type': type }, signal: AbortSignal.timeout(60000) });
  } catch {
    throw new NetworkError('No se pudo subir la foto: sin conexión');
  }
  if (!res.ok) throw new ApiError(res.status, `El almacenamiento rechazó la foto (${res.status})`);
  return photoKey;
}

export async function sendReport(d: ReportDraft): Promise<SendResult> {
  const photoKey = d.photo ? await uploadPhoto(d.photo, d.photoName ?? 'foto.jpg') : null;
  // Con sesión, el reporte va por la ruta autenticada (guarda la cuenta solo para poder anonimizarlo al eliminarla).
  let token: string | undefined;
  if (getSession()) { try { token = await getAccessToken(); } catch { token = undefined; } }
  return request<SendResult>(token ? '/api/reports' : '/reports', {
    token,
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      description: d.description, latitude: d.latitude, longitude: d.longitude, photoKey, photoMeta: d.photoMeta ?? null,
      ...(d.reporterLatitude !== undefined && d.reporterLongitude !== undefined
        ? { reporterLatitude: d.reporterLatitude, reporterLongitude: d.reporterLongitude, reporterAccuracy: d.reporterAccuracy ?? null }
        : {}),
    }),
  });
}

export type SubmitOutcome =
  | { kind: 'sent'; result: SendResult }
  | { kind: 'queued'; reason: string }
  | { kind: 'error'; message: string; status?: number };

export async function submitOrQueue(d: ReportDraft): Promise<SubmitOutcome> {
  try {
    return { kind: 'sent', result: await sendReport(d) };
  } catch (e) {
    if (e instanceof NetworkError) {
      await enqueue({ ...d, attempts: 1, nextAttemptAt: new Date(Date.now() + backoffMs(1)).toISOString(), lastError: e.message });
      return { kind: 'queued', reason: e.message };
    }
    return { kind: 'error', message: errorText(e), status: e instanceof ApiError ? e.status : undefined };
  }
}

/** Reintenta los pendientes que ya tocan (o todos con force). */
export async function flushQueue(opts: { force?: boolean } = {}): Promise<{ sent: number; failedMessages: string[] }> {
  let sent = 0;
  const failedMessages: string[] = [];
  const now = Date.now();
  const items: PendingReport[] = await listPending();
  for (const it of items) {
    if (it.attempts >= MAX_ATTEMPTS && !opts.force) continue;
    if (!opts.force && it.nextAttemptAt && new Date(it.nextAttemptAt).getTime() > now) continue;
    try {
      await sendReport(it);
      await removePending(it.id);
      sent++;
    } catch (e) {
      const attempts = it.attempts + 1;
      if (e instanceof NetworkError) {
        await savePending({ ...it, attempts, lastError: e.message, nextAttemptAt: attempts >= MAX_ATTEMPTS ? null : new Date(now + backoffMs(attempts)).toISOString() });
      } else {
        // El servidor respondió con error: reintentar no lo arregla. Queda para "Descartar".
        failedMessages.push(errorText(e));
        await savePending({ ...it, attempts: MAX_ATTEMPTS, lastError: errorText(e), nextAttemptAt: null });
      }
    }
  }
  return { sent, failedMessages };
}
