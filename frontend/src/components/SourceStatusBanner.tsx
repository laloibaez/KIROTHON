import { CircleCheck, TriangleAlert } from 'lucide-react';
import { timeAgo, formatDateTime } from '../lib/priority';

export interface SourceStatus {
  sourceId: string;
  label: string;
  lastAttemptAt: string | null;
  lastSuccessAt: string | null;
  outcome: string | null;
  message: string | null;
  recordCount: number | null;
  upserted: number | null;
}

/** Estado de la fuente oficial. Si la última consulta falló, lo dice y explica qué se muestra. */
export function SourceStatusBanner({ status }: { status: SourceStatus }) {
  const ok = status.outcome === 'ok';
  if (ok) {
    return (
      <p className="flex items-center gap-2 text-xs rounded-card px-3 py-2 mb-4 bg-verified-bg text-verified-fg border border-border">
        <CircleCheck size={14} aria-hidden="true" />
        {status.label}: última consulta correcta {timeAgo(status.lastSuccessAt)} ({status.recordCount ?? 0} registros).
      </p>
    );
  }
  return (
    <p role="status" className="flex items-start gap-2 text-xs rounded-card px-3 py-2 mb-4 bg-amber-bg text-amber-fg border border-amber">
      <TriangleAlert size={14} className="shrink-0 mt-0.5" aria-hidden="true" />
      <span>
        {status.label} no respondió en la última consulta ({formatDateTime(status.lastAttemptAt)}).
        {status.lastSuccessAt ? ` Se muestran los datos de la última consulta correcta (${formatDateTime(status.lastSuccessAt)}).` : ''}
        {' '}La ficha de Saña viene de la copia archivada del reporte COEN n.º 1222.
      </span>
    </p>
  );
}
