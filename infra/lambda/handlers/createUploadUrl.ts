/** POST /api/uploads — URL prefirmada para subir la foto de una solicitud (autenticado). */
import { appDeps, http } from '../trama/runtime';
import { createUpload } from '../trama/app';

export const handler = http((event) => createUpload(appDeps(), event));
