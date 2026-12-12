/**
 * GET /api/sources/status — PÚBLICO.
 * Estado mínimo de cada fuente: última consulta, última consulta correcta, resultado y conteos.
 * Los detalles de los fallos quedan en CloudWatch Logs.
 */
import { APIGatewayProxyResultV2 } from 'aws-lambda';
import { DynamoDBClient } from '@aws-sdk/client-dynamodb';
import { DynamoDBDocumentClient, ScanCommand } from '@aws-sdk/lib-dynamodb';
import { ok, error } from '../utils/response';

const ddb = DynamoDBDocumentClient.from(new DynamoDBClient({ region: process.env.REGION || 'us-east-2' }));
const STATUS = process.env.SOURCE_STATUS_TABLE_NAME ?? '';

const PUBLIC_MESSAGE: Record<string, string> = {
  ok: 'Consulta correcta',
  timeout: 'La fuente no respondió a tiempo',
  network_error: 'No se pudo conectar con la fuente',
  http_error: 'La fuente respondió con error',
  sinpad_error: 'La fuente rechazó la consulta',
  invalid_response: 'La fuente devolvió datos con un formato inesperado',
};

export function toPublicStatus(i: Record<string, unknown>) {
  const s = (v: unknown) => (typeof v === 'string' ? v : null);
  const n = (v: unknown) => (typeof v === 'number' ? v : null);
  const outcome = s(i.outcome);
  return {
    sourceId: s(i.sourceId), label: s(i.label),
    lastAttemptAt: s(i.lastAttemptAt), lastSuccessAt: s(i.lastSuccessAt),
    outcome, message: outcome ? PUBLIC_MESSAGE[outcome] ?? 'Estado desconocido' : null,
    recordCount: n(i.recordCount), upserted: n(i.upserted),
  };
}

export const handler = async (): Promise<APIGatewayProxyResultV2> => {
  try {
    const r = await ddb.send(new ScanCommand({ TableName: STATUS, Limit: 20 }));
    return ok({ items: (r.Items ?? []).map(toPublicStatus) });
  } catch (err) {
    console.error('getSourceStatus error:', err instanceof Error ? err.name : 'unknown');
    return error('Error interno del servidor', 500);
  }
};
