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
  constructor(public status: number, message: string) { super(message); this.name = 'ApiError'; }
}

async function readError(res: Response): Promise<string> {
  try {
    const j = (await res.json()) as { error?: unknown; message?: unknown };
    if (typeof j.error === 'string') return j.error;
    if (typeof j.message === 'string') return j.message;
  } catch { /* sin cuerpo JSON */ }
  return `El servidor respondió ${res.status}`;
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
  if (!res.ok) throw new ApiError(res.status, await readError(res));
  return (res.status === 204 ? undefined : await res.json()) as T;
}

export function errorText(e: unknown): string {
  if (e instanceof ApiError || e instanceof NetworkError) return e.message;
  return e instanceof Error ? e.message : 'Error desconocido';
}
