import { useRef, useState } from 'react';
import { Send, TriangleAlert, RotateCcw } from 'lucide-react';
import { SheetModal } from './SheetModal';
import { Button } from './Button';
import CameraCapture from './CameraCapture';
import { Field, StepTitle, inputCls } from './Field';
import { PhaseView, ResultSummary } from './RequestOutcome';
import { submitRequest, newClientRequestId, WriteError, AttemptState, Phase, RequestView, MIN_REASON } from '../lib/writes';
import { navigate } from '../router';

/** Solicitud de retiro: foto nueva con la cámara + motivo. Si se aprueba, la ficha pasa a «Incidente retirado» (410). */
export default function RemovalFlow({ incidentId, incidentTitle, onClose, onRetired }: { incidentId: string; incidentTitle: string; onClose: () => void; onRetired: () => void }) {
  const [step, setStep] = useState<'form' | 'working' | 'result' | 'failed'>('form');
  const [phase, setPhase] = useState<Phase>('uploading');
  const [photo, setPhoto] = useState<string | null>(null);
  const [reason, setReason] = useState('');
  const [result, setResult] = useState<RequestView | null>(null);
  const [failure, setFailure] = useState<WriteError | null>(null);
  const attempt = useRef<AttemptState | null>(null);
  const ready = Boolean(photo) && reason.trim().length >= MIN_REASON;

  async function send() {
    if (!photo || !ready) return;
    attempt.current ??= { clientRequestId: newClientRequestId(), uploaded: false };
    setStep('working'); setFailure(null);
    try {
      const r = await submitRequest({ clientRequestId: attempt.current.clientRequestId, photo, type: 'retiro', retiro: { incidentId, reason: reason.trim() } }, attempt.current, setPhase);
      setResult(r); setStep('result');
      if (!r.stillProcessing) attempt.current = null;
    } catch (e) {
      const err = e instanceof WriteError ? e : new WriteError(0, 'UNKNOWN', 'No se pudo enviar. Inténtalo de nuevo.');
      if (!err.retryable) attempt.current = null;
      setFailure(err); setStep('failed');
    }
  }
  const backToForm = () => { attempt.current = null; setStep('form'); };

  const footer = step === 'form' ? (
    <div className="grid gap-2">
      {!ready && <p className="text-xs text-text-soft">Falta: {[!photo && 'foto', reason.trim().length < MIN_REASON && `motivo (mín. ${MIN_REASON} caracteres)`].filter(Boolean).join(', ')}</p>}
      <Button size="lg" fullWidth onClick={send} disabled={!ready}><Send size={16} aria-hidden="true" />Enviar solicitud</Button>
    </div>
  ) : undefined;

  return (
    <SheetModal title="Solicitar retiro" subtitle={incidentTitle} onClose={onClose} closable={step !== 'working'} footer={footer}>
      {step === 'form' && (
        <div className="p-5 grid gap-6">
          <section>
            <StepTitle n={1}>Foto nueva del lugar</StepTitle>
            <p className="text-xs text-text-soft mb-2">Toma la foto ahora con la cámara. No se aceptan imágenes guardadas.</p>
            <CameraCapture photo={photo} onChange={setPhoto} />
          </section>
          <section>
            <StepTitle n={2}>Motivo del retiro</StepTitle>
            <Field label="¿Por qué debería retirarse?" hint={`${reason.trim().length}/500 · mínimo ${MIN_REASON} caracteres. El cambio se aplica solo si la foto lo respalda.`}>
              <textarea value={reason} onChange={e => setReason(e.target.value)} rows={3} maxLength={500} placeholder="Ej. El agua ya bajó y la vía está despejada desde esta mañana." className={`${inputCls} py-3`} />
            </Field>
          </section>
        </div>
      )}
      {step === 'working' && <PhaseView phase={phase} />}
      {step === 'failed' && failure && (
        <div className="p-6 flex flex-col items-center text-center gap-3" role="alert">
          <TriangleAlert size={32} className="text-high" aria-hidden="true" />
          <h3 className="text-lg font-bold text-text">No se pudo enviar</h3>
          <p className="text-sm text-text-soft">{failure.message}</p>
          {failure.retryable && <Button fullWidth size="lg" onClick={send}>Reintentar envío</Button>}
          <Button variant="ghost" onClick={backToForm}>Volver al formulario</Button>
        </div>
      )}
      {step === 'result' && result && (
        <div className="p-6 flex flex-col items-center text-center gap-4">
          <ResultSummary view={result} />
          {result.status === 'approved' ? <Button size="lg" fullWidth onClick={onRetired}>Ver el enlace del incidente</Button>
            : result.stillProcessing ? <Button size="lg" fullWidth onClick={() => { onClose(); navigate('/mis-solicitudes'); }}>Ver Mis solicitudes</Button>
            : (<><Button size="lg" fullWidth onClick={backToForm}><RotateCcw size={16} aria-hidden="true" />Corregir y volver a tomar la foto</Button><Button variant="ghost" onClick={onClose}>Cerrar</Button></>)}
        </div>
      )}
    </SheetModal>
  );
}
