/** GET /api/incident-requests — solicitudes propias del usuario autenticado. */
import { appDeps, http } from '../trama/runtime';
import { listRequests } from '../trama/app';

export const handler = http((event) => listRequests(appDeps(), event));
