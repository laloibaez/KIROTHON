/** GET /api/admin/incidents — todos los incidentes, incluidos los retirados (solo administración). */
import { appDeps, http } from '../trama/runtime';
import { adminList } from '../trama/app';

export const handler = http((event) => adminList(appDeps(), event));
