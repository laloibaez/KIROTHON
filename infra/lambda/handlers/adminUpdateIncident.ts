/** PATCH /api/admin/incidents/{id} — corrección, retiro o restauración directa, sin IA. */
import { appDeps, http } from '../trama/runtime';
import { adminPatch } from '../trama/app';

export const handler = http((event) => adminPatch(appDeps(), event));
