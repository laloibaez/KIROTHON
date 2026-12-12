/**
 * Invocación asíncrona { requestId }: verifica la foto con Bedrock y aplica el cambio
 * solo si se aprueba. Es idempotente: una segunda invocación no repite el proceso.
 */
import { verificationDeps } from '../trama/runtime';
import { processRequest } from '../trama/verification';

export const handler = async (event: { requestId?: string }) => {
  if (!event?.requestId || typeof event.requestId !== 'string') return { status: 'skipped' };
  const status = await processRequest(verificationDeps(), event.requestId);
  console.log(JSON.stringify({ msg: 'verificación terminada', requestId: event.requestId, status }));
  return { status };
};
