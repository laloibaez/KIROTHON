/** Usuarios registrados (solo administración). Lee el pool de Cognito: correo, estado, fecha de alta y si es admin. */
import type { APIGatewayProxyEventV2 } from 'aws-lambda';
import { requireAdmin, ADMIN_GROUP, AUTHORITY_GROUP } from '../trama/auth';
import { HttpError } from '../trama/errors';

export interface UserRow { username: string; email: string | null; status: string; enabled: boolean; createdAt: string | null; lastModifiedAt: string | null; role: 'admin' | 'autoridad' | 'ciudadano' }
export interface UsersPort {
  list(limit: number, token?: string): Promise<{ users: Omit<UserRow, 'role'>[]; nextToken?: string }>;
  membersOf(group: string): Promise<Set<string>>;
}
export interface Result { status: number; body: unknown }

export async function listUsers(port: UsersPort, event: APIGatewayProxyEventV2): Promise<Result> {
  requireAdmin(event);
  const q = event.queryStringParameters ?? {};
  const limit = Math.min(60, Math.max(1, Number(q.limit ?? 60) || 60));
  const token = q.nextToken;
  if (token !== undefined && (token.length > 2048 || !/^[A-Za-z0-9_\-+/=.]+$/.test(token))) throw new HttpError(400, 'nextToken inválido.', 'VALIDATION');
  const [page, admins, authorities] = await Promise.all([port.list(limit, token), port.membersOf(ADMIN_GROUP), port.membersOf(AUTHORITY_GROUP)]);
  const items: UserRow[] = page.users.map((u) => ({ ...u, role: admins.has(u.username) ? 'admin' : authorities.has(u.username) ? 'autoridad' : 'ciudadano' }));
  return { status: 200, body: { items, count: items.length, nextToken: page.nextToken ?? null } };
}
