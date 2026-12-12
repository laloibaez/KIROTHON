/**
 * ÚNICA sesión de la app: ciudadanos, autoridades y administración (Cognito, flujo USER_PASSWORD_AUTH).
 * El rol sale del token solo para mostrar u ocultar opciones; el servidor lo comprueba en cada ruta.
 * Tokens en sessionStorage. El panel /autoridades (y /admin, que redirige ahí) usa esta misma sesión.
 */
import { useSyncExternalStore } from 'react';
import { ACCOUNTS_ENABLED, ADMIN_GROUP, AUTHORITY_GROUP, COGNITO_ENDPOINT, USER_POOL_CLIENT_ID } from '../config';

const STORE_KEY = 'trama.session.v1';

export type Role = 'citizen' | 'authority' | 'admin';

/** Permisos de la interfaz (el servidor vuelve a comprobarlos en cada ruta). */
export const isStaff = (role?: Role): boolean => role === 'authority' || role === 'admin';
export const isAdminRole = (role?: Role): boolean => role === 'admin';
export interface Session { user: string; role: Role }
interface Tokens { access: string; id: string; refresh?: string; exp: number; user: string; role: Role }

export class AuthError extends Error {
  constructor(message: string) { super(message); this.name = 'AuthError'; }
}

let tokens: Tokens | null = readTokens();
const listeners = new Set<() => void>();
const emit = () => listeners.forEach(l => l());

function readTokens(): Tokens | null {
  if (!ACCOUNTS_ENABLED) return null;
  try { const raw = sessionStorage.getItem(STORE_KEY); return raw ? (JSON.parse(raw) as Tokens) : null; } catch { return null; }
}
function saveTokens(t: Tokens | null) {
  tokens = t;
  try { if (t) sessionStorage.setItem(STORE_KEY, JSON.stringify(t)); else sessionStorage.removeItem(STORE_KEY); } catch { /* storage bloqueado */ }
  emit();
}
const subscribe = (cb: () => void) => { listeners.add(cb); return () => { listeners.delete(cb); }; };

export const getSession = (): Session | null => (tokens ? { user: tokens.user, role: tokens.role } : null);

let snapKey = '';
let snap: Session | null = null;
function getSnapshot(): Session | null {
  const s = getSession();
  const key = s ? `${s.user}|${s.role}` : '';
  if (key !== snapKey) { snapKey = key; snap = s; }
  return snap;
}
export const useSession = (): Session | null => useSyncExternalStore(subscribe, getSnapshot, () => null);

function decodeJwt(token: string): Record<string, unknown> {
  const part = token.split('.')[1] ?? '';
  const b64 = part.replace(/-/g, '+').replace(/_/g, '/').padEnd(Math.ceil(part.length / 4) * 4, '=');
  try { return JSON.parse(new TextDecoder().decode(Uint8Array.from(atob(b64), c => c.charCodeAt(0)))); } catch { return {}; }
}

const MESSAGES: Record<string, string> = {
  NotAuthorizedException: 'Correo o contraseña incorrectos.',
  UserNotFoundException: 'Correo o contraseña incorrectos.',
  UserNotConfirmedException: 'Confirma tu correo antes de iniciar sesión.',
  PasswordResetRequiredException: 'Debes restablecer tu contraseña antes de iniciar sesión.',
  TooManyRequestsException: 'Demasiados intentos. Espera un momento y vuelve a intentarlo.',
  LimitExceededException: 'Demasiados intentos. Espera un momento y vuelve a intentarlo.',
  UsernameExistsException: 'Ya existe una cuenta con ese correo.',
  InvalidPasswordException: 'Contraseña muy débil: mínimo 8 caracteres, con números y minúsculas.',
  InvalidParameterException: 'Revisa el correo y la contraseña (mínimo 8 caracteres, con números y minúsculas).',
  CodeMismatchException: 'El código no es correcto.',
  ExpiredCodeException: 'El código venció. Pide uno nuevo.',
};

type Json = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any
async function cognito(target: string, body: unknown): Promise<Json> {
  let res: Response;
  try {
    res = await fetch(COGNITO_ENDPOINT, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-amz-json-1.1', 'X-Amz-Target': `AWSCognitoIdentityProviderService.${target}` },
      body: JSON.stringify(body),
    });
  } catch { throw new AuthError('No se pudo conectar con el servicio de cuentas. Revisa tu conexión.'); }
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const type = String(data.__type ?? '').split('#').pop() ?? '';
    throw new AuthError(MESSAGES[type] ?? 'No se pudo completar la operación. Inténtalo de nuevo.');
  }
  return data;
}

function tokensFrom(result: Json, prevRefresh?: string): Tokens {
  const access = String(result.AccessToken ?? '');
  const id = String(result.IdToken ?? '');
  if (!access || !id) throw new AuthError('El servicio de cuentas no devolvió una sesión válida.');
  const claims = decodeJwt(id);
  const ac = decodeJwt(access);
  const raw = claims['cognito:groups'] ?? ac['cognito:groups'];
  const groups = Array.isArray(raw) ? raw.map(String) : [];
  const exp = Number(ac.exp ?? 0) * 1000 || Date.now() + Number(result.ExpiresIn ?? 3600) * 1000;
  return { access, id, refresh: (result.RefreshToken as string | undefined) ?? prevRefresh, exp,
    user: String(claims.email ?? claims['cognito:username'] ?? 'cuenta'), role: groups.includes(ADMIN_GROUP) ? 'admin' : groups.includes(AUTHORITY_GROUP) ? 'authority' : 'citizen' };
}

export async function signIn(user: string, password: string): Promise<Session> {
  if (!ACCOUNTS_ENABLED) throw new AuthError('El acceso con cuenta aún no está disponible.');
  if (!user.trim() || !password) throw new AuthError('Escribe tu correo y tu contraseña.');
  const data = await cognito('InitiateAuth', { AuthFlow: 'USER_PASSWORD_AUTH', ClientId: USER_POOL_CLIENT_ID, AuthParameters: { USERNAME: user.trim(), PASSWORD: password } });
  if (!data.AuthenticationResult) {
    throw new AuthError(data.ChallengeName === 'NEW_PASSWORD_REQUIRED' ? 'Tu cuenta requiere cambiar la contraseña. Pídelo a un administrador.' : 'Tu cuenta requiere un paso adicional que esta versión aún no admite.');
  }
  const t = tokensFrom(data.AuthenticationResult);
  saveTokens(t);
  return { user: t.user, role: t.role };
}

/** Crea una cuenta ciudadana; Cognito envía un código al correo (confirmSignUp). */
export async function signUp(email: string, password: string): Promise<void> {
  if (!ACCOUNTS_ENABLED) throw new AuthError('El registro aún no está disponible.');
  if (!email.trim() || !password) throw new AuthError('Escribe tu correo y una contraseña.');
  await cognito('SignUp', { ClientId: USER_POOL_CLIENT_ID, Username: email.trim(), Password: password, UserAttributes: [{ Name: 'email', Value: email.trim() }] });
}
export async function confirmSignUp(email: string, code: string): Promise<void> {
  if (!code.trim()) throw new AuthError('Escribe el código que llegó a tu correo.');
  await cognito('ConfirmSignUp', { ClientId: USER_POOL_CLIENT_ID, Username: email.trim(), ConfirmationCode: code.trim() });
}
export async function resendCode(email: string): Promise<void> {
  await cognito('ResendConfirmationCode', { ClientId: USER_POOL_CLIENT_ID, Username: email.trim() });
}
export function signOut() { saveTokens(null); }
/** ID token vigente (lo renueva junto con el access token). Lo usa el WebSocket, que valida ID tokens. */
export async function getIdToken(): Promise<string> {
  await getAccessToken();
  return tokens!.id;
}

/** Access token vigente; lo renueva si vence en menos de un minuto. */
export async function getAccessToken(): Promise<string> {
  if (!tokens) throw new AuthError('Necesitas iniciar sesión.');
  if (tokens.exp - Date.now() > 60_000) return tokens.access;
  if (!tokens.refresh) { saveTokens(null); throw new AuthError('Tu sesión venció. Inicia sesión otra vez.'); }
  try {
    const data = await cognito('InitiateAuth', { AuthFlow: 'REFRESH_TOKEN_AUTH', ClientId: USER_POOL_CLIENT_ID, AuthParameters: { REFRESH_TOKEN: tokens.refresh } });
    const t = tokensFrom(data.AuthenticationResult ?? {}, tokens.refresh);
    saveTokens(t);
    return t.access;
  } catch { saveTokens(null); throw new AuthError('Tu sesión venció. Inicia sesión otra vez.'); }
}
