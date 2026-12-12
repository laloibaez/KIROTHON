import { CognitoUserPool, CognitoUser, AuthenticationDetails } from 'amazon-cognito-identity-js';
import { USER_POOL_ID, USER_POOL_CLIENT_ID, missingAuthorityEnv } from '../config';

const KEY = 'trama-authority-token';
/** Las sesiones de Cognito (incluido el token de renovación) viven solo en esta pestaña. */
const storage = (): Storage | undefined => { try { return window.sessionStorage; } catch { return undefined; } };
const makePool = () => new CognitoUserPool({ UserPoolId: USER_POOL_ID, ClientId: USER_POOL_CLIENT_ID, Storage: storage() });

/** ID token de Cognito. No existe modo demo: sin configuración, falla. */
export function signIn(email: string, password: string): Promise<string> {
  return new Promise((resolve, reject) => {
    if (missingAuthorityEnv().length) { reject(new Error('Falta la configuración de acceso')); return; }
    const pool = makePool();
    const user = new CognitoUser({ Username: email, Pool: pool, Storage: storage() });
    user.authenticateUser(new AuthenticationDetails({ Username: email, Password: password }), {
      onSuccess: r => resolve(r.getIdToken().getJwtToken()),
      onFailure: (e: { message?: string; code?: string }) =>
        reject(new Error(e.code === 'NotAuthorizedException' ? 'Correo o contraseña incorrectos' : e.message || 'No se pudo ingresar')),
      newPasswordRequired: () => reject(new Error('Debes cambiar tu contraseña temporal antes de entrar')),
    });
  });
}

/** El token vive solo en esta pestaña (sessionStorage) y se descarta si venció. */
export function readToken(): string | null {
  try {
    const t = sessionStorage.getItem(KEY);
    if (!t) return null;
    const payload = JSON.parse(atob(t.split('.')[1].replace(/-/g, '+').replace(/_/g, '/'))) as { exp?: number };
    if (!payload.exp || payload.exp * 1000 < Date.now()) { sessionStorage.removeItem(KEY); return null; }
    return t;
  } catch { return null; }
}

function isValid(t: string): boolean {
  try {
    const exp = (JSON.parse(atob(t.split('.')[1].replace(/-/g, '+').replace(/_/g, '/'))) as { exp?: number }).exp;
    return Boolean(exp && exp * 1000 > Date.now() + 10_000);
  } catch { return false; }
}
/**
 * ID token vigente. Si el guardado venció, Cognito lo renueva con el token de renovación de la
 * sesión de esta pestaña. Sin sesión de Cognito (sesiones anteriores a este cambio) devuelve el
 * token recibido mientras siga vigente. null = hay que volver a iniciar sesión.
 */
export function freshToken(current: string | null): Promise<string | null> {
  return new Promise(resolve => {
    if (missingAuthorityEnv().length) { resolve(current); return; }
    const user = makePool().getCurrentUser();
    if (!user) { resolve(current && isValid(current) ? current : null); return; }
    user.getSession((err: Error | null, session: { getIdToken(): { getJwtToken(): string } } | null) => {
      if (err || !session) { resolve(current && isValid(current) ? current : null); return; }
      const t = session.getIdToken().getJwtToken();
      saveToken(t);
      resolve(t);
    });
  });
}
/** Cierra la sesión de Cognito de esta pestaña y descarta el token guardado. */
export function signOut() {
  try { if (!missingAuthorityEnv().length) makePool().getCurrentUser()?.signOut(); } catch { /* sin sesión */ }
  saveToken(null);
}
export function saveToken(t: string | null) {
  try { if (t) sessionStorage.setItem(KEY, t); else sessionStorage.removeItem(KEY); } catch { /* storage bloqueado */ }
}
