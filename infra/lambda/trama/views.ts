/**
 * Vistas de salida. La lectura pública usa una lista blanca de campos:
 * nunca expone photoKey, requestId, auditoría ni identificadores de cuenta.
 */
import type { IncidentRecord, IncidentRequest } from './types';
import { zoneFromCoords } from '../zones/zones';

const PUBLIC_FIELDS = [
  'incidentId', 'slug', 'category', 'title', 'district', 'province', 'departamento',
  'lat', 'lng', 'locationLabel', 'status', 'backing', 'summary', 'whatIsHappening',
  'eventDate', 'publishedAt', 'retrievedAt', 'sources', 'relatedIncidentIds', 'history',
  'coenRef', 'coenUrl', 'illustrationLabel', 'origin', 'eventType',
] as const;

export function publicIncident(rec: IncidentRecord): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const f of PUBLIC_FIELDS) if (rec[f] !== undefined) out[f] = rec[f];
  // Distrito por coordenadas, para filtrar por zona.
  out.zoneUbigeo = typeof rec.lat === 'number' && typeof rec.lng === 'number' ? zoneFromCoords(rec.lat, rec.lng)?.ubigeo ?? null : null;
  out.citizenObservations = (rec.citizenObservations ?? []).map((o) => ({
    id: o.id,
    author: o.author,
    date: o.date,
    text: o.text,
    isSimulated: o.isSimulated,
    hasPhoto: Boolean(o.photoKey), // la foto es privada; aún no hay derivada pública
  }));
  return out;
}

/** Respuesta del enlace de un incidente retirado (HTTP 410). */
export function retiredIncident(rec: IncidentRecord): Record<string, unknown> {
  return {
    incidentId: rec.incidentId,
    slug: rec.slug,
    title: rec.title,
    retired: true,
    retiredAt: rec.retiredAt,
    retirementReason: rec.retirementReason,
    history: rec.history ?? [],
  };
}

export function adminIncident(rec: IncidentRecord): Record<string, unknown> {
  return {
    ...publicIncident(rec),
    retired: Boolean(rec.retiredAt),
    retiredAt: rec.retiredAt,
    retirementReason: rec.retirementReason,
    version: rec.version ?? 0,
    updatedAt: rec.updatedAt,
    audit: rec.audit ?? [],
  };
}

/** Lo que el dueño ve de su solicitud. */
export function ownRequest(r: IncidentRequest): Record<string, unknown> {
  return {
    requestId: r.requestId,
    clientRequestId: r.clientRequestId,
    type: r.type,
    status: r.status,
    resultMessage: r.resultMessage,
    errorCode: r.errorCode,
    result: r.result,
    assessment: r.assessment
      ? {
          modelId: r.assessment.modelId,
          at: r.assessment.at,
          verdict: r.assessment.verdict,
          confidence: r.assessment.confidence,
          reasons: r.assessment.reasons,
        }
      : undefined,
    alta: r.alta,
    retiro: r.retiro,
    createdAt: r.createdAt,
    updatedAt: r.updatedAt,
  };
}
