/**
 * Token del panel: sale de la ÚNICA sesión de la app (lib/session.ts), que lo renueva solo.
 * Las rutas del panel de reportes y el WebSocket validan el ID token. Si la sesión venció,
 * se lanza ApiError 401 y las pantallas vuelven al inicio de sesión.
 */
import { ApiError } from '../lib/api';
import { AuthError, getIdToken } from '../lib/session';

export async function idToken(): Promise<string> {
  try { return await getIdToken(); }
  catch (e) { throw new ApiError(401, e instanceof AuthError ? e.message : 'Tu sesión venció. Inicia sesión otra vez.'); }
}
