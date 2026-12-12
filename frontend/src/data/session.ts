/**
 * session.ts — sesión de ciudadano y administración.
 *
 * Modos (AUTH_MODE):
 *   'cognito' → VITE_API_URL + VITE_USER_POOL_ID + VITE_USER_POOL_CLIENT_ID.
 *               Inicia sesión contra Cognito (InitiateAuth USER_PASSWORD_AUTH, flujo
 *               habilitado en el cliente del CDK) y usa el access token en la API.
 *   'demo'    → demo de desarrollo (devDemo.ts), cuentas de prueba locales.
 *   'none'    → sin escrituras: el Perfil muestra que el acceso no está disponible.
 *
 * El rol que ve la interfaz sale del token solo para mostrar u ocultar opciones;
 * el servidor vuelve a comprobarlo en cada ruta.
 * Los tokens se guardan en sessionStorage (se borran al cerrar la pestaña).
 */
import { useSyncExternalStore } from 'react';
import {
  DEV_DEMO,
  signIn as demoSignIn,
  signOut as demoSignOut,
  getSession as demoGetSession,
  subscribe as demoSubscribe,
} from './devDemo';

const env = import.meta.env;
const API_BASE = (env.VITE_API_URL as string | undefined)?.replace(/\/$/, '');
const POOL_ID = env.VITE_USER_POOL_ID as string | undefined;
const CLIENT_ID = env.VITE_USER_POOL_CLIENT_ID as string | undefined;
export const ADMIN_GROUP = (env.VITE_ADMIN_GROUP as string | undefined) || 'trama-admin';

export const AUTH_MODE: 'cognito' | 'demo' | 'none' =
  API_BASE && POOL_ID && CLIENT_ID ? 'cognito' : DEV_DEMO ? 'demo' : 'none';

const REGION = (env.VITE_COGNITO_REGION as string | undefined) || POOL_ID?.split('_')[0] || 'us-east-2';
// VITE_COGNITO_ENDPOINT solo se usa para pruebas locales con un Cognito simulado.
const ENDPOINT = (env.VITE_COGNITO_ENDPOINT as string | undefined) || `https://cognito-idp.${REGION}.amazonaws.com/`;
const STORE_KEY = 'trama.session.v1';

export type Role = 'citizen' | 'admin';
export interface Session { user: string; role: Role }

interface Tokens { access: string; id: string; refresh?: string; exp: number; user: string; role: Role }

export class AuthError extends Error {
  constructor(message: string) { super(message); this.name = 'AuthError'; }
}

// ─── Estado ───────────────────────────────────────────────────────────────────
let tokens: Tokens | null = readTokens();
let version = 0;
const listeners = new Set<() => void>();
function emit() { version++; listeners.forEach((l) => l()); }

function readTokens(): Tokens | null {
  if (AUTH_MODE !== 'cognito') return null;
  try {
    const raw = sessionStorage.getItem(STORE_KEY);
    return raw ? (JSON.parse(raw) as Tokens) : null;
  } catch { return null; }
}
function saveTokens(t: Tokens | null) {
  tokens = t;
  if (t) sessionStorage.setItem(STORE_KEY, JSON.stringify(t)); else sessionStorage.removeItem(STORE_KEY);
  emit();
}

function subscribe(cb: () => void) {
  listeners.add(cb);
  const off = demoSubscribe(cb);
  return () => { listeners.delete(cb); off(); };
}

export function getSession(): Session | null {
  if (AUTH_MODE === 'cognito') return tokens ? { user: tokens.user, role: tokens.role } : null;
  if (AUTH_MODE === 'demo') return demoGetSession();
  return null;
}

let snapshotKey = '';
let snapshot: Session | null = null;
function getSnapshot(): Session | null {
  const s = getSession();
  const key = s ? `${s.user}|${s.role}` : '';
  if (key !== snapshotKey) { snapshotKey = key; snapshot = s; }
  return snapshot;
}

export function useSession(): Session | null {
  return useSyncExternalStore(subscribe, getSnapshot, () => null);
}

// ─── Cognito ──────────────────────────────────────────────────────────────────
function decodeJwt(token: string): Record<string, unknown> {
  const part = token.split('.')[1] ?? '';
  const b64 = part.replace(/-/g, '+').replace(/_/g, '/').padEnd(Math.ceil(part.length / 4) * 4, '=');
  try {
    const bytes = Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
    return JSON.parse(new TextDecoder().decode(bytes));
  } catch { return {}; }
}

const COGNITO_MESSAGES: Record<string, string> = {
  NotAuthorizedException: 'Usuario o contraseña incorrectos.',
  UserNotFoundException: 'Usuario o contraseña incorrectos.',
  UserNotConfirmedException: 'Confirma tu correo antes de iniciar sesión.',
  PasswordResetRequiredException: 'Debes restablecer tu contraseña antes de iniciar sesión.',
  TooManyRequestsException: 'Demasiados intentos. Espera un momento y vuelve a intentarlo.',
  LimitExceededException: 'Demasiados intentos. Espera un momento y vuelve a intentarlo.',
};

async function cognito(target: string, body: unknown): Promise<Record<string, any>> {
  let res: Response;
  try {
    res = await fetch(ENDPOINT, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/x-amz-json-1.1',
        'X-Amz-Target': `AWSCognitoIdentityProviderService.${target}`,
      },
      body: JSON.stringify(body),
    });
  } catch {
    throw new AuthError('No se pudo conectar con el servicio de cuentas. Revisa tu conexión.');
  }
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const type = String(data.__type ?? '').split('#').pop() ?? '';
    throw new AuthError(COGNITO_MESSAGES[type] ?? 'No se pudo iniciar sesión. Inténtalo de nuevo.');
  }
  return data;
}

function tokensFrom(result: Record<string, any>, prevRefresh?: string): Tokens {
  const access = String(result.AccessToken ?? '');
  const id = String(result.IdToken ?? '');
  if (!access || !id) throw new AuthError('El servicio de cuentas no devolvió una sesión válida.');
  const claims = decodeJwt(id);
  const accessClaims = decodeJwt(access);
  const raw = claims['cognito:groups'] ?? accessClaims['cognito:groups'];
  const groups = Array.isArray(raw) ? raw.map(String) : [];
  const exp = Number(accessClaims.exp ?? 0) * 1000 || Date.now() + Number(result.ExpiresIn ?? 3600) * 1000;
  return {
    access, id,
    refresh: (result.RefreshToken as string | undefined) ?? prevRefresh,
    exp,
    user: String(claims.email ?? claims['cognito:username'] ?? 'cuenta'),
    role: groups.includes(ADMIN_GROUP) ? 'admin' : 'citizen',
  };
}

// ─── API pública ──────────────────────────────────────────────────────────────
/** Inicia sesión. Lanza AuthError con un mensaje mostrable. */
export async function signIn(user: string, password: string): Promise<Session> {
  if (AUTH_MODE === 'demo') {
    const s = demoSignIn(user, password);
    if (!s) throw new AuthError('Usuario o contraseña incorrectos.');
    return s;
  }
  if (AUTH_MODE !== 'cognito') throw new AuthError('El acceso con cuenta aún no está disponible.');
  if (!user.trim() || !password) throw new AuthError('Escribe tu correo y tu contraseña.');
  const data = await cognito('InitiateAuth', {
    AuthFlow: 'USER_PASSWORD_AUTH',
    ClientId: CLIENT_ID,
    AuthParameters: { USERNAME: user.trim(), PASSWORD: password },
  });
  if (!data.AuthenticationResult) {
    throw new AuthError(data.ChallengeName === 'NEW_PASSWORD_REQUIRED'
      ? 'Tu cuenta requiere cambiar la contraseña. Hazlo desde la consola de Cognito o con un administrador.'
      : 'Tu cuenta requiere un paso adicional que esta versión aún no admite.');
  }
  const t = tokensFrom(data.AuthenticationResult);
  saveTokens(t);
  return { user: t.user, role: t.role };
}

export function signOut() {
  if (AUTH_MODE === 'demo') demoSignOut();
  saveTokens(null);
}

/** Access token vigente; lo renueva si vence en menos de un minuto. */
export async function getAccessToken(): Promise<string> {
  if (!tokens) throw new AuthError('Necesitas iniciar sesión.');
  if (tokens.exp - Date.now() > 60_000) return tokens.access;
  if (!tokens.refresh) { saveTokens(null); throw new AuthError('Tu sesión venció. Inicia sesión otra vez.'); }
  try {
    const data = await cognito('InitiateAuth', {
      AuthFlow: 'REFRESH_TOKEN_AUTH', ClientId: CLIENT_ID, AuthParameters: { REFRESH_TOKEN: tokens.refresh },
    });
    const t = tokensFrom(data.AuthenticationResult ?? {}, tokens.refresh);
    saveTokens(t);
    return t.access;
  } catch {
    saveTokens(null);
    throw new AuthError('Tu sesión venció. Inicia sesión otra vez.');
  }
}

/** Para el marcador de versión de los hooks. */
export function sessionVersion() { return version; }
