import { useRef, useState } from 'react';
import { CircleMarker, useMapEvents } from 'react-leaflet';
import { LocateFixed, Send, TriangleAlert, RotateCcw } from 'lucide-react';
import { SheetModal } from './SheetModal';
import { Button } from './Button';
import CameraCapture from './CameraCapture';
import { Field, StepTitle, inputCls } from './Field';
import { PhaseView, ResultSummary } from './RequestOutcome';
import { MapView } from './MapView';
import {
  submitRequest, newClientRequestId, WriteError, AttemptState, Phase, RequestView,
  EVENT_TYPES, DEPARTAMENTOS, MIN_DESCRIPTION,
} from '../lib/writes';
import { navigate } from '../router';

function PickPoint({ onPick }: { onPick: (lat: number, lng: number) => void }) {
  useMapEvents({ click: e => onPick(e.latlng.lat, e.latlng.lng) });
  return null;
}
type Step = 'form' | 'working' | 'result' | 'failed';

/** Alta ciudadana: foto tomada en Trama + categoría + descripción + ubicación. Se publica tras la verificación con IA. */
export default function AddIncidentFlow({ onClose, onApproved }: { onClose: () => void; onApproved: (incidentId: string) => void }) {
  const [step, setStep] = useState<Step>('form');
  const [phase, setPhase] = useState<Phase>('uploading');
  const [photo, setPhoto] = useState<string | null>(null);
  const [eventType, setEventType] = useState('');
  const [description, setDescription] = useState('');
  const [departamento, setDepartamento] = useState('Lambayeque');
  const [district, setDistrict] = useState('');
  const [point, setPoint] = useState<{ lat: number; lng: number } | null>(null);
  const [geoMsg, setGeoMsg] = useState('');
  const [result, setResult] = useState<RequestView | null>(null);
  const [failure, setFailure] = useState<WriteError | null>(null);
  const attempt = useRef<AttemptState | null>(null);

  const missing = [!photo && 'foto', !eventType && 'categoría', description.trim().length < MIN_DESCRIPTION && `descripción (mín. ${MIN_DESCRIPTION} caracteres)`, district.trim().length < 2 && 'distrito', !point && 'ubicación'].filter(Boolean);
  const ready = missing.length === 0;

  function useMyLocation() {
    if (!navigator.geolocation) { setGeoMsg('Este navegador no permite obtener la ubicación. Marca el punto en el mapa.'); return; }
    setGeoMsg('Obteniendo ubicación…');
    navigator.geolocation.getCurrentPosition(
      p => { setPoint({ lat: p.coords.latitude, lng: p.coords.longitude }); setGeoMsg(`Ubicación obtenida (precisión aprox. ${Math.round(p.coords.accuracy)} m).`); },
      () => setGeoMsg('No se pudo obtener la ubicación. Marca el punto en el mapa.'),
      { enableHighAccuracy: true, timeout: 10000 },
    );
  }

  async function send() {
    if (!ready || !photo || !point) return;
    attempt.current ??= { clientRequestId: newClientRequestId(), uploaded: false };
    setStep('working'); setFailure(null);
    try {
      const r = await submitRequest({ clientRequestId: attempt.current.clientRequestId, photo, type: 'alta',
        alta: { eventType, description: description.trim(), departamento, district: district.trim(), lat: point.lat, lng: point.lng } }, attempt.current, setPhase);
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
      {!ready && <p className="text-xs text-text-soft">Falta: {missing.join(', ')}</p>}
      <Button size="lg" fullWidth onClick={send} disabled={!ready}><Send size={16} aria-hidden="true" />Enviar a verificación</Button>
    </div>
  ) : undefined;

  return (
    <SheetModal title="Agregar incidente" subtitle="Se publica después de verificar la foto con IA" onClose={onClose} closable={step !== 'working'} size="lg" footer={footer}>
      {step === 'form' && (
        <div className="p-5 grid gap-6">
          <section><StepTitle n={1}>Foto tomada ahora</StepTitle><CameraCapture photo={photo} onChange={setPhoto} /></section>
          <section className="grid gap-3">
            <StepTitle n={2}>Qué observas</StepTitle>
            <Field label="Categoría">
              <select value={eventType} onChange={e => setEventType(e.target.value)} className={inputCls}>
                <option value="">Selecciona una categoría</option>
                {EVENT_TYPES.map(t => <option key={t} value={t}>{t}</option>)}
              </select>
            </Field>
            <Field label="Descripción" hint={`${description.trim().length}/500 · mínimo ${MIN_DESCRIPTION} caracteres`}>
              <textarea value={description} onChange={e => setDescription(e.target.value)} rows={3} maxLength={500} placeholder="Ej. El agua cubre la calle principal y no pasan los autos." className={`${inputCls} py-3`} />
            </Field>
          </section>
          <section className="grid gap-3">
            <StepTitle n={3}>Ubicación</StepTitle>
            <div className="grid grid-cols-2 gap-2">
              <Field label="Departamento">
                <select value={departamento} onChange={e => setDepartamento(e.target.value)} className={inputCls}>{DEPARTAMENTOS.map(d => <option key={d} value={d}>{d}</option>)}</select>
              </Field>
              <Field label="Distrito o referencia"><input value={district} onChange={e => setDistrict(e.target.value)} placeholder="Ej. Monsefú" className={inputCls} /></Field>
            </div>
            <Button variant="secondary" fullWidth onClick={useMyLocation}><LocateFixed size={16} aria-hidden="true" />Usar mi ubicación</Button>
            <div className="rounded-card overflow-hidden border border-border h-44">
              <MapView zoom={8} flyTo={point ? [point.lat, point.lng] : undefined}>
                <PickPoint onPick={(lat, lng) => { setPoint({ lat, lng }); setGeoMsg('Punto marcado en el mapa.'); }} />
                {point && <CircleMarker center={[point.lat, point.lng]} radius={9} pathOptions={{ color: '#FFFFFF', weight: 2, fillColor: '#007D71', fillOpacity: 0.95 }} />}
              </MapView>
            </div>
            <p className="text-xs text-text-soft" aria-live="polite">{geoMsg || 'Toca el mapa para marcar el punto o usa tu ubicación.'}{point && ` · ${point.lat.toFixed(4)}, ${point.lng.toFixed(4)}`}</p>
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
          {result.status === 'approved' && result.result ? <Button size="lg" fullWidth onClick={() => onApproved(result.result!.incidentId)}>Ver en el mapa</Button>
            : result.stillProcessing ? <Button size="lg" fullWidth onClick={() => { onClose(); navigate('/mis-solicitudes'); }}>Ver Mis solicitudes</Button>
            : (<><Button size="lg" fullWidth onClick={backToForm}><RotateCcw size={16} aria-hidden="true" />Corregir y volver a tomar la foto</Button><Button variant="ghost" onClick={onClose}>Cancelar</Button></>)}
        </div>
      )}
    </SheetModal>
  );
}
