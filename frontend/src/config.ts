/**
 * Configuración inyectada en el build por Vite. Sin valores por defecto: si
 * falta una variable, la app lo muestra en pantalla en vez de usar un valor falso.
 */
export const API_URL = (import.meta.env.VITE_API_URL ?? '').replace(/\/+$/, '');
export const USER_POOL_ID = import.meta.env.VITE_USER_POOL_ID ?? '';
export const USER_POOL_CLIENT_ID = import.meta.env.VITE_USER_POOL_CLIENT_ID ?? '';

export function missingCitizenEnv(): string[] {
  return API_URL ? [] : ['VITE_API_URL'];
}

export function missingAuthorityEnv(): string[] {
  const m = missingCitizenEnv();
  if (!USER_POOL_ID) m.push('VITE_USER_POOL_ID');
  if (!USER_POOL_CLIENT_ID) m.push('VITE_USER_POOL_CLIENT_ID');
  return m;
}
