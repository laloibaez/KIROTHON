/** Alertas de la administración: lista, alta, baja y subida de imagen. Solo el grupo trama-admin (se valida aquí, no solo en la interfaz). */
import { http } from '../trama/runtime';
import { HttpError } from '../trama/errors';
import { accountDeps } from '../accounts/aws';
import { alertImageUploadUrl, createAlert, deleteAlert, listAdminAlerts } from '../accounts/useCases';

export const handler = http(async (event) => {
  const d = accountDeps();
  switch (event.routeKey) {
    case 'GET /api/admin/alerts': return listAdminAlerts(d, event);
    case 'POST /api/admin/alerts': return createAlert(d, event);
    case 'DELETE /api/admin/alerts/{id}': return deleteAlert(d, event);
    case 'POST /api/admin/alerts/upload-url': return alertImageUploadUrl(d, event);
    default: throw new HttpError(404, 'Ruta no encontrada.', 'NOT_FOUND');
  }
});
