import { useRef, useState } from 'react';
import CameraCapture from './CameraCapture';
import { PhaseView, ResultSummary } from './RequestOutcome';
import {
  submitRequest, SIMULATED_RULE, MIN_TEXT, WRITES_MODE, ApiError, AttemptState, Phase, RequestView,
} from '../data/contributions';
import { newClientRequestId } from '../data/writesApi';

const C = { ink: '#102F42', green: '#00685F', muted: '#5A7384', border: '#D6DDE2' };

interface Props {
  incidentId: string;
  incidentTitle: string;
  onClose: () => void;
}

/**
 * Solicitud de retiro: foto nueva desde la cámara + motivo.
 * Si se aprueba, la ruta del incidente recarga y muestra «Incidente retirado»
 * (410 del servidor). Si no, el incidente sigue visible y se muestra el motivo.
 */
export default function RemovalFlow({ incidentId, incidentTitle, onClose }: Props) {
  const [step, setStep] = useState<'form' | 'working' | 'result' | 'failed'>('form');
  const [phase, setPhase] = useState<Phase>('uploading');
  const [photo, setPhoto] = useState<string | null>(null);
  const [reason, setReason] = useState('');
  const [result, setResult] = useState<RequestView | null>(null);
  const [failure, setFailure] = useState<ApiError | null>(null);
  const attempt = useRef<AttemptState | null>(null);

  async function send() {
    if (!photo || !reason.trim()) return;
    attempt.current ??= { clientRequestId: newClientRequestId(), uploaded: false };
    setStep('working');
    setFailure(null);
    try {
      const r = await submitRequest(
        { clientRequestId: attempt.current.clientRequestId, photo, type: 'retiro', retiro: { incidentId, reason: reason.trim() } },
        attempt.current, setPhase,
      );
      // Aprobado: la ruta pasa a «Incidente retirado» y este modal se desmonta.
      setResult(r);
      setStep('result');
      if (!r.stillProcessing) attempt.current = null;
    } catch (e) {
      const err = e instanceof ApiError ? e : new ApiError(0, 'UNKNOWN', 'No se pudo enviar. Inténtalo de nuevo.');
      if (!err.retryable) attempt.current = null;
      setFailure(err);
      setStep('failed');
    }
  }

  function backToForm() {
    attempt.current = null;
    setStep('form');
  }

  return (
    <div
      className="fixed inset-0 z-[2000] flex items-end sm:items-center justify-center bg-black/40 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-label="Solicitar retiro"
    >
      <div
        className="w-full sm:max-w-md flex flex-col rounded-t-2xl sm:rounded-2xl shadow-2xl bg-white overflow-hidden"
        style={{ fontFamily: "'Inter', system-ui, sans-serif", maxHeight: '100dvh' }}
      >
        <div className="flex-shrink-0 px-5 py-4 flex items-center justify-between border-b" style={{ borderColor: C.border }}>
          <div className="min-w-0">
            <h2 className="text-base font-semibold" style={{ color: C.ink }}>Solicitar retiro</h2>
            <p className="text-xs truncate" style={{ color: C.muted }}>{incidentTitle}</p>
          </div>
          {step !== 'working' && (
            <button onClick={onClose} aria-label="Cerrar" className="p-1.5 rounded-lg hover:bg-gray-100" style={{ color: C.muted }}>
              <svg width="18" height="18" fill="none" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" d="M6 18L18 6M6 6l12 12" />
              </svg>
            </button>
          )}
        </div>

        {step === 'form' && (
          <>
            <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain p-5 space-y-5" data-scroll-body>
              <section className="space-y-2">
                <h3 className="text-sm font-semibold" style={{ color: C.ink }}>1. Foto nueva del lugar</h3>
                <p className="text-xs" style={{ color: C.muted }}>Toma la foto ahora con la cámara. No se aceptan imágenes guardadas.</p>
                <CameraCapture photo={photo} onChange={setPhoto} />
              </section>
              <label className="block text-sm font-semibold" style={{ color: C.ink }}>
                2. Motivo del retiro
                <textarea
                  value={reason}
                  onChange={(e) => setReason(e.target.value)}
                  rows={3}
                  maxLength={500}
                  placeholder="Ej. El agua ya bajó y la vía está despejada desde esta mañana."
                  className="mt-1 w-full border rounded-xl px-3 py-2.5 text-base sm:text-sm font-normal focus:outline-none focus:ring-2"
                  style={{ borderColor: C.border, color: C.ink }}
                />
                {WRITES_MODE === 'demo' && (
                  <span className="block mt-1 text-[11px] font-normal" style={{ color: C.muted }}>
                    {reason.trim().length}/{MIN_TEXT} caracteres mínimos para la verificación simulada
                  </span>
                )}
              </label>
              {WRITES_MODE === 'demo' && <p className="text-[11px] leading-snug" style={{ color: '#6B21A8' }}>{SIMULATED_RULE}</p>}
            </div>
            <div className="flex-shrink-0 px-5 py-3 border-t bg-white" style={{ borderColor: C.border, paddingBottom: 'max(0.75rem, env(safe-area-inset-bottom))' }}>
              <button
                onClick={send}
                disabled={!photo || !reason.trim()}
                className="w-full text-white font-semibold py-3 rounded-xl text-sm focus:outline-none focus:ring-2 disabled:opacity-40 disabled:cursor-not-allowed"
                style={{ background: C.green }}
              >
                Enviar solicitud
              </button>
            </div>
          </>
        )}

        {step === 'working' && <PhaseView phase={phase} simulated={WRITES_MODE === 'demo'} />}

        {step === 'failed' && failure && (
          <div className="p-6 flex flex-col items-center text-center gap-3" role="alert">
            <h3 className="text-base font-semibold" style={{ color: '#B91C1C' }}>No se pudo enviar</h3>
            <p className="text-sm" style={{ color: C.muted }}>{failure.message}</p>
            {failure.retryable && (
              <button onClick={send} className="mt-2 w-full text-white font-semibold py-3 rounded-xl text-sm" style={{ background: C.green }}>
                Reintentar envío
              </button>
            )}
            <button onClick={backToForm} className="text-sm font-medium" style={{ color: C.green }}>Volver al formulario</button>
          </div>
        )}

        {step === 'result' && result && (
          <div className="p-6 flex flex-col items-center text-center gap-3 overflow-y-auto">
            <ResultSummary view={result} />
            {result.stillProcessing ? (
              <button onClick={() => { onClose(); window.location.hash = '#/mis-solicitudes'; }} className="mt-2 w-full text-white font-semibold py-3 rounded-xl text-sm" style={{ background: C.green }}>
                Ver Mis solicitudes
              </button>
            ) : result.status !== 'approved' && (
              <>
                <button onClick={backToForm} className="mt-2 w-full text-white font-semibold py-3 rounded-xl text-sm" style={{ background: C.green }}>
                  Corregir y reenviar
                </button>
                <button onClick={onClose} className="text-sm font-medium" style={{ color: C.muted }}>Cerrar</button>
              </>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
