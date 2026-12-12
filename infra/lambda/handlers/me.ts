/** /api/me: perfil propio (GET, PUT), eliminación de la propia cuenta (DELETE) y subida de la foto de perfil. JWT obligatorio. */
import { http } from '../trama/runtime';
import { HttpError } from '../trama/errors';
import { accountDeps } from '../accounts/aws';
import { deleteMe, getMe, photoUploadUrl, updateMe } from '../accounts/useCases';

export const handler = http(async (event) => {
  const d = accountDeps();
  switch (event.routeKey) {
    case 'GET /api/me': return getMe(d, event);
    case 'PUT /api/me': return updateMe(d, event);
    case 'DELETE /api/me': return deleteMe(d, event);
    case 'POST /api/me/photo-upload': return photoUploadUrl(d, event);
    default: throw new HttpError(404, 'Ruta no encontrada.', 'NOT_FOUND');
  }
});
