/** GET /api/incident-requests/{id} — estado y resultado de una solicitud propia. */
import { appDeps, http } from '../trama/runtime';
import { getRequest } from '../trama/app';

export const handler = http((event) => getRequest(appDeps(), event));
