/** Llamadas a la API con la sesión de la persona (token vigente, renovado si hace falta). */
import { request } from './api';
import { getAccessToken } from './session';

export async function authed<T>(path: string, init: RequestInit & { timeoutMs?: number } = {}): Promise<T> {
  const token = await getAccessToken();
  const headers = { ...(init.body ? { 'Content-Type': 'application/json' } : {}), ...(init.headers as Record<string, string> | undefined) };
  return request<T>(path, { ...init, headers, token });
}

/** Sube un archivo con la URL firmada que devolvió la API. */
export async function putToStorage(uploadUrl: string, file: Blob): Promise<void> {
  let res: Response;
  try { res = await fetch(uploadUrl, { method: 'PUT', body: file, headers: { 'Content-Type': file.type }, signal: AbortSignal.timeout(60000) }); }
  catch { throw new Error('No se pudo subir el archivo: sin conexión.'); }
  if (!res.ok) throw new Error(`El almacenamiento rechazó el archivo (${res.status}).`);
}

export const IMAGE_TYPES = ['image/jpeg', 'image/png', 'image/webp'];
/** Valida formato y tamaño antes de subir (el servidor lo vuelve a comprobar). Devuelve el mensaje de error o null. */
export function checkImage(file: File, maxBytes: number): string | null {
  if (!IMAGE_TYPES.includes(file.type)) return 'Formato no permitido. Usa una imagen JPG, PNG o WebP.';
  if (file.size > maxBytes) return `La imagen pesa ${(file.size / 1024 / 1024).toFixed(1)} MB y el máximo es ${Math.round(maxBytes / 1024 / 1024)} MB.`;
  if (file.size < 16) return 'La imagen está vacía.';
  return null;
}
