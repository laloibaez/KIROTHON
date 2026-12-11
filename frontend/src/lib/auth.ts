import { CognitoUserPool, CognitoUser, AuthenticationDetails } from 'amazon-cognito-identity-js';
import { USER_POOL_ID, USER_POOL_CLIENT_ID, missingAuthorityEnv } from '../config';

const KEY = 'trama-authority-token';

/** ID token de Cognito. No existe modo demo: sin configuración, falla. */
export function signIn(email: string, password: string): Promise<string> {
  return new Promise((resolve, reject) => {
    if (missingAuthorityEnv().length) { reject(new Error('Falta la configuración de acceso')); return; }
    const pool = new CognitoUserPool({ UserPoolId: USER_POOL_ID, ClientId: USER_POOL_CLIENT_ID });
    const user = new CognitoUser({ Username: email, Pool: pool });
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

export function saveToken(t: string | null) {
  try { if (t) sessionStorage.setItem(KEY, t); else sessionStorage.removeItem(KEY); } catch { /* storage bloqueado */ }
}
