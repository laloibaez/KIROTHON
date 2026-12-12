/**
 * PATCH /reports/{id} — PRIVADO (JWT + grupo trama-autoridad o trama-admin, comprobado aquí).
 *
 * Cuerpo: { createdAt, status?, type?, urgency?, description?, expectedUpdatedAt? }
 *   status: classified (por atender) · attended · resolved · discarded (falso: se oculta del mapa público, no se borra)
 *
 * Cada cambio queda en `history` (quién, cuándo, valor anterior y nuevo). Los campos editados a mano
 * se anotan en `manualFields` para que la clasificación automática no los pise.
 * Con `expectedUpdatedAt` la edición falla con 409 si otra persona cambió el reporte entretanto.
 */
import { APIGatewayProxyEventV2, APIGatewayProxyResultV2 } from 'aws-lambda';
import { GetCommand, UpdateCommand } from '@aws-sdk/lib-dynamodb';
import { ddb, TABLE_NAME } from '../utils/dynamo';
import { ok, error } from '../utils/response';
import { getCaller, isStaff, callerName } from '../trama/auth';
import { REPORT_TYPES } from '../utils/reportPublic';

export const EDITABLE_STATUSES = ['classified', 'attended', 'resolved', 'discarded'] as const;
/** Campos que, editados a mano, la clasificación automática ya no cambia. */
export const MANUAL_FIELDS = ['type', 'urgency', 'description'] as const;
const MAX_HISTORY = 100;

type Rec = Record<string, unknown>;
export interface HistoryEntry { at: string; by: string; action: 'create' | 'edit'; changes: Record<string, { from: unknown; to: unknown }> }

/** Valida el cuerpo y devuelve solo los campos que cambian. Lanza un mensaje en español si algo es inválido. */
export function parseEdit(body: Rec, current: Rec): Record<string, unknown> {
  const next: Record<string, unknown> = {};
  if (body.status !== undefined) {
    if (!(EDITABLE_STATUSES as readonly unknown[]).includes(body.status)) throw new Error(`status debe ser uno de: ${EDITABLE_STATUSES.join(', ')}`);
    next.status = body.status;
  }
  if (body.type !== undefined) {
    if (!(REPORT_TYPES as readonly unknown[]).includes(body.type)) throw new Error(`type debe ser uno de: ${REPORT_TYPES.join(', ')}`);
    next.type = body.type;
  }
  if (body.urgency !== undefined) {
    if (typeof body.urgency !== 'number' || !Number.isInteger(body.urgency) || body.urgency < 1 || body.urgency > 5) throw new Error('urgency debe ser un entero de 1 a 5');
    next.urgency = body.urgency;
  }
  if (body.description !== undefined) {
    if (typeof body.description !== 'string' || !body.description.trim() || body.description.length > 500) throw new Error('description debe tener entre 1 y 500 caracteres');
    next.description = body.description.trim();
  }
  for (const k of Object.keys(next)) if (current[k] === next[k]) delete next[k];
  return next;
}

export const handler = async (event: APIGatewayProxyEventV2): Promise<APIGatewayProxyResultV2> => {
  try {
    const caller = getCaller(event);
    if (!caller) return error('Necesitas iniciar sesión.', 401);
    if (!isStaff(caller)) return error('Tu cuenta no tiene permisos para esta acción.', 403);
    const reportId = event.pathParameters?.id;
    if (!reportId) return error('reportId es requerido', 400);
    let body: Rec;
    try { body = JSON.parse(event.body || '{}'); } catch { return error('Body JSON inválido', 400); }
    const { createdAt, expectedUpdatedAt } = body as { createdAt?: unknown; expectedUpdatedAt?: unknown };
    // createdAt es el Sort Key de DynamoDB — es obligatorio para identificar el ítem
    if (!createdAt || typeof createdAt !== 'string') return error('createdAt es requerido para identificar el reporte', 400);
    if (body.status === undefined && body.type === undefined && body.urgency === undefined && body.description === undefined) {
      return error('Indica al menos un campo a cambiar: status, type, urgency o description', 400);
    }

    const current = (await ddb.send(new GetCommand({ TableName: TABLE_NAME, Key: { reportId, createdAt } }))).Item as Rec | undefined;
    if (!current) return error('Reporte no encontrado', 404);
    if (expectedUpdatedAt !== undefined && expectedUpdatedAt !== current.updatedAt) {
      return error('Otra persona cambió este reporte mientras lo editabas. Recarga y vuelve a intentarlo.', 409);
    }
    let next: Record<string, unknown>;
    try { next = parseEdit(body, current); } catch (e) { return error((e as Error).message, 400); }
    const safeOut = (it: Rec) => { const { authorId: _a, ...s } = it; return s; };
    if (!Object.keys(next).length) return ok(safeOut(current));

    const now = new Date().toISOString();
    const entry: HistoryEntry = {
      at: now, by: callerName(event, caller), action: 'edit',
      changes: Object.fromEntries(Object.entries(next).map(([k, v]) => [k, { from: current[k] ?? null, to: v }])),
    };
    const manual = [...new Set([...((current.manualFields as string[] | undefined) ?? []), ...Object.keys(next).filter(k => (MANUAL_FIELDS as readonly string[]).includes(k))])];
    const history = [...((current.history as HistoryEntry[] | undefined) ?? []), entry].slice(-MAX_HISTORY);

    const names: Record<string, string> = {};
    const values: Record<string, unknown> = { ':u': now, ':h': history, ':m': manual, ':prev': current.updatedAt ?? '' };
    const sets = ['updatedAt = :u', 'history = :h', 'manualFields = :m', 'editedBy = :by', 'editedAt = :u'];
    values[':by'] = callerName(event, caller);
    Object.entries(next).forEach(([k, v], i) => { names[`#f${i}`] = k; values[`:f${i}`] = v; sets.push(`#f${i} = :f${i}`); });
    const result = await ddb.send(new UpdateCommand({
      TableName: TABLE_NAME,
      Key: { reportId, createdAt },
      // Escritura optimista: si alguien (persona o clasificador) lo cambió desde la lectura, no se pisa.
      ConditionExpression: 'attribute_exists(reportId) AND (updatedAt = :prev OR attribute_not_exists(updatedAt))',
      UpdateExpression: `SET ${sets.join(', ')}`,
      ExpressionAttributeNames: Object.keys(names).length ? names : undefined,
      ExpressionAttributeValues: values,
      ReturnValues: 'ALL_NEW',
    }));
    return ok(safeOut((result.Attributes ?? {}) as Rec));
  } catch (err: unknown) {
    if (err instanceof Error && err.name === 'ConditionalCheckFailedException') {
      return error('El reporte cambió mientras se guardaba. Recarga y vuelve a intentarlo.', 409);
    }
    console.error('updateReport error:', err instanceof Error ? `${err.name}: ${err.message}` : 'unknown');
    return error('Error interno del servidor', 500);
  }
};
