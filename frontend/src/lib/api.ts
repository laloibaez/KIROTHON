/**
 * Cliente HTTP con errores tipados:
 *  - NetworkError: no hubo respuesta (sin conexión, DNS, CORS bloqueado, timeout).
 *    Es el ÚNICO caso que va a la cola offline.
 *  - ApiError: el servidor respondió 4xx/5xx; se muestra su mensaje real.
 */
import { API_URL } from '../config';

export class NetworkError extends Error {
  constructor(message = 'Sin conexión con el servidor') { super(message); this.name = 'NetworkError'; }
}

export class ApiError extends Error {
  constructor(public status: number, message: string, public body?: Record<string, unknown>) { super(message); this.name = 'ApiError'; }
}

async function readError(res: Response): Promise<{ message: string; body?: Record<string, unknown> }> {
  try {
    const j = (await res.json()) as Record<string, unknown>;
    if (typeof j.error === 'string') return { message: j.error, body: j };
    if (typeof j.message === 'string') return { message: j.message, body: j };
    return { message: `El servidor respondió ${res.status}`, body: j };
  } catch { /* sin cuerpo JSON */ }
  return { message: `El servidor respondió ${res.status}` };
}

export async function request<T>(path: string, init: RequestInit & { token?: string; timeoutMs?: number } = {}): Promise<T> {
  const { token, timeoutMs = 20000, headers, ...rest } = init;
  let res: Response;
  try {
    res = await fetch(path.startsWith('http') ? path : `${API_URL}${path}`, {
      ...rest,
      headers: { ...(headers ?? {}), ...(token ? { Authorization: `Bearer ${token}` } : {}) },
      signal: AbortSignal.timeout(timeoutMs),
    });
  } catch (e) {
    const msg = e instanceof Error && e.name === 'TimeoutError' ? 'El servidor no respondió a tiempo' : 'Sin conexión con el servidor';
    throw new NetworkError(msg);
  }
  if (!res.ok) { const e = await readError(res); throw new ApiError(res.status, e.message, e.body); }
  return (res.status === 204 ? undefined : await res.json()) as T;
}

export function errorText(e: unknown): string {
  if (e instanceof ApiError || e instanceof NetworkError) return e.message;
  return e instanceof Error ? e.message : 'Error desconocido';
}
