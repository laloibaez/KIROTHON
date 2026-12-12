/** POST /api/incident-requests — guarda una solicitud de alta o retiro y lanza su verificación. */
import { appDeps, http } from '../trama/runtime';
import { createRequest } from '../trama/app';

export const handler = http((event) => createRequest(appDeps(), event));
