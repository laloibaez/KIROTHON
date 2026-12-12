/** GET /api/admin/users : usuarios registrados. Solo el grupo trama-admin (se valida aquí, no solo en la interfaz). */
import { http } from '../trama/runtime';
import { accountDeps } from '../accounts/aws';
import { listUsers } from '../accounts/useCases';

export const handler = http((event) => listUsers(accountDeps(), event));
