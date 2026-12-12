import SimulatedBadge from './SimulatedBadge';
import { STATUS_TEXT, RequestStatus, RequestView, Phase } from '../data/contributions';

const C = { ink: '#102F42', green: '#00685F', greenLight: '#E6F2F1', muted: '#5A7384' };

const STATUS_STYLE: Record<RequestStatus, { bg: string; fg: string; border: string }> = {
  pending:      { bg: '#F1F5F9', fg: '#334155', border: '#CBD5E1' },
  verifying:    { bg: '#EFF6FF', fg: '#1D4ED8', border: '#BFDBFE' },
  approved:     { bg: '#ECFDF5', fg: '#047857', border: '#A7F3D0' },
  insufficient: { bg: '#FFFBEB', fg: '#B45309', border: '#FDE68A' },
  rejected:     { bg: '#FEF2F2', fg: '#B91C1C', border: '#FECACA' },
  error:        { bg: '#FEF2F2', fg: '#991B1B', border: '#FECACA' },
};

export function StatusBadge({ status }: { status: RequestStatus }) {
  const s = STATUS_STYLE[status];
  return (
    <span
      className="inline-flex items-center text-[11px] font-semibold px-2 py-0.5 rounded-full border leading-none"
      style={{ background: s.bg, color: s.fg, borderColor: s.border }}
      data-status={status}
    >
      {STATUS_TEXT[status]}
    </span>
  );
}

const PHASE_TEXT: Record<Phase, { title: string; detail: string }> = {
  uploading: { title: 'Subiendo foto…', detail: 'Enviando la foto al almacenamiento privado.' },
  sending:   { title: 'Enviando solicitud…', detail: 'Guardando la solicitud antes de analizarla.' },
  pending:   { title: 'Pendiente', detail: 'La solicitud está en cola para la verificación.' },
  verifying: { title: 'En verificación', detail: 'Revisando la foto y el contexto.' },
};

export function PhaseView({ phase, simulated }: { phase: Phase; simulated: boolean }) {
  const p = PHASE_TEXT[phase];
  return (
    <div className="p-8 flex flex-col items-center text-center gap-3" role="status" aria-live="polite">
      <div className="w-10 h-10 rounded-full border-4 animate-spin" style={{ borderColor: C.greenLight, borderTopColor: C.green }} />
      <h3 className="text-base font-semibold" style={{ color: C.ink }}>{p.title}</h3>
      <p className="text-sm" style={{ color: C.muted }}>{p.detail}</p>
      {simulated && phase === 'verifying' && <SimulatedBadge />}
    </div>
  );
}

/** Resultado tal como lo devolvió el servidor (o la demo). */
export function ResultSummary({ view }: { view: RequestView }) {
  const title =
    view.stillProcessing ? 'Sigue en verificación'
      : view.status === 'approved'
        ? (view.result?.action === 'retired' ? 'Incidente retirado' : view.result?.action === 'linked' ? 'Evidencia agregada' : 'Incidente agregado')
        : STATUS_TEXT[view.status];
  const color = view.status === 'approved' ? '#047857' : view.status === 'insufficient' ? '#B45309' : view.stillProcessing ? C.ink : '#B91C1C';
  return (
    <div className="flex flex-col items-center text-center gap-2">
      <StatusBadge status={view.status} />
      <h3 className="text-base font-semibold" style={{ color }}>{title}</h3>
      <p className="text-sm" style={{ color: C.muted }}>
        {view.stillProcessing
          ? 'La verificación tarda más de lo habitual. El resultado aparecerá en «Mis solicitudes».'
          : view.resultMessage}
      </p>
      {view.assessment && view.status !== 'approved' && view.assessment.reasons.length > 0 && !view.resultMessage?.includes(view.assessment.reasons[0]) && (
        <ul className="text-xs text-left list-disc pl-5" style={{ color: C.muted }}>
          {view.assessment.reasons.map((r, i) => <li key={i}>{r}</li>)}
        </ul>
      )}
      {view.simulated
        ? <SimulatedBadge />
        : view.assessment && (
          <p className="text-[11px]" style={{ color: C.muted }}>
            Verificado por {view.assessment.modelId} · confianza {Math.round(view.assessment.confidence * 100)} %
          </p>
        )}
    </div>
  );
}
