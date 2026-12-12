/**
 * Configuración inyectada en el build por Vite. Sin valores por defecto: si
 * falta una variable, la app lo muestra en pantalla en vez de usar un valor falso.
 */
export const API_URL = (import.meta.env.VITE_API_URL ?? '').replace(/\/+$/, '');
export const USER_POOL_ID = import.meta.env.VITE_USER_POOL_ID ?? '';
export const USER_POOL_CLIENT_ID = import.meta.env.VITE_USER_POOL_CLIENT_ID ?? '';
/** WebSocket del panel de autoridades (opcional: sin él, el panel consulta cada 15 s). */
export const WS_URL = (import.meta.env.VITE_WS_URL ?? '').replace(/\/+$/, '');

export function missingCitizenEnv(): string[] {
  return API_URL ? [] : ['VITE_API_URL'];
}

export function missingAuthorityEnv(): string[] {
  const m = missingCitizenEnv();
  if (!USER_POOL_ID) m.push('VITE_USER_POOL_ID');
  if (!USER_POOL_CLIENT_ID) m.push('VITE_USER_POOL_CLIENT_ID');
  return m;
}

/** Grupo de Cognito con permisos de administración (solo decide qué opciones se muestran; el servidor lo vuelve a comprobar). */
export const ADMIN_GROUP = import.meta.env.VITE_ADMIN_GROUP || 'trama-admin';
/** Grupo de Cognito del personal de autoridades (reportes, estadísticas, historial y puntos de ayuda). */
export const AUTHORITY_GROUP = import.meta.env.VITE_AUTHORITY_GROUP || 'trama-autoridad';
export const COGNITO_REGION = import.meta.env.VITE_COGNITO_REGION || USER_POOL_ID.split('_')[0] || 'us-east-2';
/** Solo para pruebas locales con un Cognito simulado. */
export const COGNITO_ENDPOINT = import.meta.env.VITE_COGNITO_ENDPOINT || `https://cognito-idp.${COGNITO_REGION}.amazonaws.com/`;
/** Cuentas ciudadanas y administración: necesitan API y Cognito. */
export const ACCOUNTS_ENABLED = Boolean(API_URL && USER_POOL_ID && USER_POOL_CLIENT_ID);
