/**
 * GET /api/incidents/{id} — ficha pública (sin sesión).
 *
 * {id} puede ser incidentId o slug.
 *   200 → ficha con fuentes, evidencias publicables e historial
 *   404 → no existe
 *   410 → retirado: { incidentId, slug, title, retired: true, retiredAt, retirementReason, history }
 *
 * Solo devuelve campos de una lista blanca (trama/views.ts): nunca fotos privadas,
 * identificadores de cuenta ni auditoría.
 */
import { http, publicIncidentsRepo } from '../trama/runtime';
import { publicGet } from '../trama/app';
import { HttpError } from '../trama/errors';

export const handler = http(async (event) => {
  const raw = event.pathParameters?.id;
  if (!raw) throw new HttpError(400, 'ID requerido', 'VALIDATION');
  const repo = publicIncidentsRepo();
  return publicGet({ incidents: repo }, decodeURIComponent(raw), (slug) => repo.getBySlug(slug));
});
