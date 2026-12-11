/**
 * trama-probeSinpad
 * Hace UNA consulta pequeña a SINPAD desde AWS y deja el resultado en CloudWatch
 * Logs (HTTP, tiempo, campos, cantidad). No escribe en DynamoDB todavía.
 *
 * La invoca un EventBridge Scheduler que se crea DESACTIVADO. Antes de activarlo:
 *   1) invocar esta Lambda a mano una vez y revisar el log,
 *   2) confirmar outcome = "ok" desde AWS.
 */
import { probeSinpad } from '../utils/sinpad';

export const handler = async () => {
  const r = await probeSinpad();
  // Solo metadatos y conteos en los logs (sin volcar el contenido de los registros).
  console.log(JSON.stringify({
    source: 'SINPAD',
    startedAt: r.startedAt,
    httpStatus: r.httpStatus,
    elapsedMs: r.elapsedMs,
    outcome: r.outcome,
    message: r.message,
    recordCount: r.recordCount,
    fieldNames: r.fieldNames,
  }));
  return { outcome: r.outcome, httpStatus: r.httpStatus, elapsedMs: r.elapsedMs, recordCount: r.recordCount };
};
