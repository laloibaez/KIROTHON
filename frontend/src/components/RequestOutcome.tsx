import { CircleCheck, CircleX, Clock, TriangleAlert, ScanSearch, Hourglass } from 'lucide-react';
import { Badge, BadgeVariant } from './Badge';
import { IconChip } from './IconChip';
import { STATUS_TEXT, RequestStatus, RequestView, Phase } from '../lib/writes';

const STATUS_VARIANT: Record<RequestStatus, BadgeVariant> = { pending: 'neutral', verifying: 'amber', approved: 'verified', insufficient: 'amber', rejected: 'high', error: 'high' };
const STATUS_ICON = { pending: Clock, verifying: ScanSearch, approved: CircleCheck, insufficient: TriangleAlert, rejected: CircleX, error: CircleX } as const;

/** Estado de una solicitud: ícono y texto, nunca solo color. */
export function StatusBadge({ status }: { status: RequestStatus }) {
  const Icon = STATUS_ICON[status];
  return <Badge variant={STATUS_VARIANT[status]}><Icon size={12} aria-hidden="true" />{STATUS_TEXT[status]}</Badge>;
}

const PHASE_TEXT: Record<Phase, { title: string; detail: string }> = {
  uploading: { title: 'Subiendo foto…', detail: 'Enviando la foto al almacenamiento privado.' },
  sending: { title: 'Enviando solicitud…', detail: 'Guardando la solicitud antes de analizarla.' },
  pending: { title: 'Pendiente', detail: 'La solicitud está en cola para la verificación.' },
  verifying: { title: 'En verificación', detail: 'Revisando la foto y el contexto con IA. Puede tardar unos segundos.' },
};

export function PhaseView({ phase }: { phase: Phase }) {
  const p = PHASE_TEXT[phase];
  return (
    <div className="p-8 flex flex-col items-center text-center gap-3" role="status" aria-live="polite">
      <div className="w-12 h-12 rounded-full border-4 border-primary-soft border-t-primary animate-spin" aria-hidden="true" />
      <h3 className="text-base font-bold text-text">{p.title}</h3>
      <p className="text-sm text-text-soft max-w-xs">{p.detail}</p>
    </div>
  );
}

/** Resultado tal como lo devolvió el servidor. */
export function ResultSummary({ view }: { view: RequestView }) {
  const title = view.stillProcessing ? 'Sigue en verificación'
    : view.status === 'approved' ? (view.result?.action === 'retired' ? 'Incidente retirado' : view.result?.action === 'linked' ? 'Evidencia vinculada' : 'Incidente agregado')
    : STATUS_TEXT[view.status];
  const tone = view.status === 'approved' ? 'verified' : view.status === 'insufficient' || view.stillProcessing ? 'amber' : 'high';
  const Icon = view.status === 'approved' ? CircleCheck : view.stillProcessing ? Hourglass : view.status === 'insufficient' ? TriangleAlert : CircleX;
  return (
    <div className="flex flex-col items-center text-center gap-2">
      <IconChip tone={tone} size="lg"><Icon size={28} /></IconChip>
      <StatusBadge status={view.status} />
      <h3 className="text-lg font-bold text-text">{title}</h3>
      <p className="text-sm text-text-soft">{view.stillProcessing ? 'La verificación tarda más de lo habitual. El resultado aparecerá en «Mis solicitudes».' : view.resultMessage}</p>
      {view.assessment && view.status !== 'approved' && view.assessment.reasons.length > 0 && !view.resultMessage?.includes(view.assessment.reasons[0]) && (
        <ul className="text-xs text-left list-disc pl-5 text-text-soft">{view.assessment.reasons.map((r, i) => <li key={i}>{r}</li>)}</ul>
      )}
      {view.assessment && <p className="text-xs text-text-soft">Verificado por {view.assessment.modelId} · confianza {Math.round(view.assessment.confidence * 100)} %</p>}
    </div>
  );
}
