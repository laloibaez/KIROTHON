/**
 * Identidad del llamador a partir del token ya verificado por el autorizador JWT
 * del API Gateway (firma, emisor, expiración y audiencia/client_id).
 * Nunca se toma el usuario ni el rol del cuerpo de la petición.
 */
import type { APIGatewayProxyEventV2 } from 'aws-lambda';
import type { Caller } from './types';
import { HttpError } from './errors';

export const ADMIN_GROUP = process.env.ADMIN_GROUP || 'trama-admin';
/** Cuentas del panel /autoridades. Con registro ciudadano abierto, el JWT solo ya no basta. */
export const AUTHORITY_GROUP = process.env.AUTHORITY_GROUP || 'trama-autoridad';

type JwtClaims = Record<string, string | number | boolean | string[]>;

/**
 * cognito:groups llega como arreglo, como texto «[a b]» (HTTP API) o como JSON.
 */
export function parseGroups(raw: unknown): string[] {
  if (Array.isArray(raw)) return raw.map(String).filter(Boolean);
  if (typeof raw !== 'string' || !raw.trim()) return [];
  const s = raw.trim();
  if (s.startsWith('[') && s.endsWith(']')) {
    const inner = s.slice(1, -1).trim();
    if (!inner) return [];
    try {
      const parsed = JSON.parse(s);
      if (Array.isArray(parsed)) return parsed.map(String);
    } catch {
      /* formato «[a b]» */
    }
    return inner.split(/[\s,]+/).map((g) => g.replace(/^"|"$/g, '')).filter(Boolean);
  }
  return s.split(/[\s,]+/).filter(Boolean);
}

export function getCaller(event: APIGatewayProxyEventV2): Caller | null {
  const ctx = event.requestContext as unknown as { authorizer?: { jwt?: { claims?: JwtClaims } } } | undefined;
  const claims = ctx?.authorizer?.jwt?.claims;
  if (!claims || typeof claims.sub !== 'string' || !claims.sub) return null;
  const groups = parseGroups(claims['cognito:groups']);
  const username = String(claims['cognito:username'] ?? claims.username ?? claims.email ?? claims.sub);
  return { sub: claims.sub, username, groups, isAdmin: groups.includes(ADMIN_GROUP) };
}

/**
 * Nombre legible de quien llama, para historiales: el correo del ID token si viene;
 * si no (access token), el usuario de Cognito.
 */
export function callerName(event: APIGatewayProxyEventV2, c: Caller): string {
  const ctx = event.requestContext as unknown as { authorizer?: { jwt?: { claims?: JwtClaims } } } | undefined;
  const email = ctx?.authorizer?.jwt?.claims?.email;
  return typeof email === 'string' && email ? email : c.username;
}
export function requireCaller(event: APIGatewayProxyEventV2): Caller {
  const c = getCaller(event);
  if (!c) throw new HttpError(401, 'Necesitas iniciar sesión.', 'UNAUTHENTICATED');
  return c;
}

export function requireAdmin(event: APIGatewayProxyEventV2): Caller {
  const c = requireCaller(event);
  if (!c.isAdmin) throw new HttpError(403, 'Tu cuenta no tiene permisos de administración.', 'FORBIDDEN');
  return c;
}

/** Personal autorizado en rutas heredadas de autoridades. */
export function isStaff(c: Caller): boolean {
  return c.isAdmin || c.groups.includes(AUTHORITY_GROUP);
}
