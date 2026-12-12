import { useRef, useState } from 'react';
import { MapContainer, TileLayer, CircleMarker, useMapEvents } from 'react-leaflet';
import CameraCapture from './CameraCapture';
import { PhaseView, ResultSummary } from './RequestOutcome';
import {
  submitRequest, SIMULATED_RULE, MIN_TEXT, WRITES_MODE, ApiError, AttemptState, Phase, RequestView,
} from '../data/contributions';
import { newClientRequestId } from '../data/writesApi';

const C = {
  bg: '#F5F7F3', ink: '#102F42', green: '#00685F', greenLight: '#E6F2F1',
  greenBorder: '#B2D8D5', muted: '#5A7384', border: '#D6DDE2',
};

const EVENT_TYPES = ['Inundación', 'Lluvia intensa', 'Huaico', 'Derrumbe', 'Vía bloqueada', 'Bache o vía dañada', 'Otro'];

const DEPARTMENTS = [
  'Amazonas','Áncash','Apurímac','Arequipa','Ayacucho','Cajamarca',
  'Callao','Cusco','Huancavelica','Huánuco','Ica','Junín',
  'La Libertad','Lambayeque','Lima','Loreto','Madre de Dios',
  'Moquegua','Pasco','Piura','Puno','San Martín','Tacna','Tumbes','Ucayali',
];

interface Props {
  onClose: () => void;
  /** Alta aprobada: ID del incidente creado o al que se vinculó la evidencia. */
  onApproved: (incidentId: string) => void;
}

function PickPoint({ onPick }: { onPick: (lat: number, lng: number) => void }) {
  useMapEvents({ click: (e) => onPick(e.latlng.lat, e.latlng.lng) });
  return null;
}

type Step = 'form' | 'working' | 'result' | 'failed';

export default function ReportFlow({ onClose, onApproved }: Props) {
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
  const [failure, setFailure] = useState<ApiError | null>(null);
  // Mismo clientRequestId mientras se reintenta el mismo envío
  const attempt = useRef<AttemptState | null>(null);

  const ready = Boolean(photo && eventType && description.trim() && district.trim() && point);

  function useMyLocation() {
    if (!navigator.geolocation) { setGeoMsg('Este navegador no permite obtener la ubicación.'); return; }
    setGeoMsg('Obteniendo ubicación…');
    navigator.geolocation.getCurrentPosition(
      (p) => {
        setPoint({ lat: p.coords.latitude, lng: p.coords.longitude });
        setGeoMsg(`Ubicación obtenida (precisión aprox. ${Math.round(p.coords.accuracy)} m).`);
      },
      () => setGeoMsg('No se pudo obtener la ubicación. Marca el punto en el mapa.'),
      { enableHighAccuracy: true, timeout: 10000 },
    );
  }

  async function send() {
    if (!ready || !photo || !point) return;
    attempt.current ??= { clientRequestId: newClientRequestId(), uploaded: false };
    setStep('working');
    setFailure(null);
    try {
      const r = await submitRequest({
        clientRequestId: attempt.current.clientRequestId, photo, type: 'alta',
        alta: { eventType, description: description.trim(), departamento, district: district.trim(), lat: point.lat, lng: point.lng },
      }, attempt.current, setPhase);
      setResult(r);
      setStep('result');
      // Con veredicto del servidor, un nuevo envío es una solicitud nueva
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
      aria-label="Agregar incidente"
    >
      <div
        className="w-full sm:max-w-lg flex flex-col rounded-t-2xl sm:rounded-2xl shadow-2xl bg-white overflow-hidden"
        style={{ fontFamily: "'Inter', system-ui, sans-serif", maxHeight: '100dvh' }}
      >
        <div className="flex-shrink-0 px-5 py-4 flex items-center justify-between border-b" style={{ borderColor: C.border }}>
          <h2 className="text-base font-semibold" style={{ color: C.ink }}>Agregar incidente</h2>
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
                <h3 className="text-sm font-semibold" style={{ color: C.ink }}>1. Foto desde Trama</h3>
                <CameraCapture photo={photo} onChange={setPhoto} />
              </section>

              <section className="space-y-3">
                <h3 className="text-sm font-semibold" style={{ color: C.ink }}>2. Qué observas</h3>
                <label className="block text-xs font-medium" style={{ color: C.muted }}>
                  Categoría
                  <select
                    value={eventType}
                    onChange={(e) => setEventType(e.target.value)}
                    className="mt-1 w-full border rounded-xl px-3 py-2.5 text-base sm:text-sm bg-white focus:outline-none focus:ring-2"
                    style={{ borderColor: C.border, color: C.ink }}
                  >
                    <option value="">Selecciona una categoría</option>
                    {EVENT_TYPES.map((t) => <option key={t} value={t}>{t}</option>)}
                  </select>
                </label>
                <label className="block text-xs font-medium" style={{ color: C.muted }}>
                  Descripción
                  <textarea
                    value={description}
                    onChange={(e) => setDescription(e.target.value)}
                    rows={3}
                    maxLength={500}
                    placeholder="Ej. El agua cubre la calle principal y no pasan los autos."
                    className="mt-1 w-full border rounded-xl px-3 py-2.5 text-base sm:text-sm focus:outline-none focus:ring-2"
                    style={{ borderColor: C.border, color: C.ink }}
                  />
                  {WRITES_MODE === 'demo' && (
                    <span className="block mt-1 text-[11px]" style={{ color: C.muted }}>
                      {description.trim().length}/{MIN_TEXT} caracteres mínimos para la verificación simulada
                    </span>
                  )}
                </label>
              </section>

              <section className="space-y-3">
                <h3 className="text-sm font-semibold" style={{ color: C.ink }}>3. Ubicación</h3>
                <div className="grid grid-cols-2 gap-2">
                  <label className="block text-xs font-medium" style={{ color: C.muted }}>
                    Departamento
                    <select
                      value={departamento}
                      onChange={(e) => setDepartamento(e.target.value)}
                      className="mt-1 w-full border rounded-xl px-3 py-2.5 text-base sm:text-sm bg-white focus:outline-none focus:ring-2"
                      style={{ borderColor: C.border, color: C.ink }}
                    >
                      {DEPARTMENTS.map((d) => <option key={d} value={d}>{d}</option>)}
                    </select>
                  </label>
                  <label className="block text-xs font-medium" style={{ color: C.muted }}>
                    Distrito o referencia
                    <input
                      value={district}
                      onChange={(e) => setDistrict(e.target.value)}
                      placeholder="Ej. Monsefú"
                      className="mt-1 w-full border rounded-xl px-3 py-2.5 text-base sm:text-sm focus:outline-none focus:ring-2"
                      style={{ borderColor: C.border, color: C.ink }}
                    />
                  </label>
                </div>
                <button
                  type="button"
                  onClick={useMyLocation}
                  className="w-full text-sm font-semibold py-2.5 rounded-xl border focus:outline-none focus:ring-2"
                  style={{ color: C.green, borderColor: C.greenBorder, background: C.greenLight }}
                >
                  Usar mi ubicación
                </button>
                <div className="rounded-xl overflow-hidden border" style={{ borderColor: C.border, height: 170 }}>
                  <MapContainer center={[-6.7, -79.85]} zoom={8} style={{ width: '100%', height: '100%' }}>
                    <TileLayer
                      url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
                      attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'
                    />
                    <PickPoint onPick={(lat, lng) => { setPoint({ lat, lng }); setGeoMsg('Punto marcado en el mapa.'); }} />
                    {point && (
                      <CircleMarker center={[point.lat, point.lng]} radius={9} pathOptions={{ color: 'white', weight: 2, fillColor: C.green, fillOpacity: 0.9 }} />
                    )}
                  </MapContainer>
                </div>
                <p className="text-[11px]" style={{ color: C.muted }} aria-live="polite">
                  {geoMsg || 'Toca el mapa para marcar el punto o usa tu ubicación.'}
                  {point && ` · ${point.lat.toFixed(4)}, ${point.lng.toFixed(4)}`}
                </p>
              </section>

              {WRITES_MODE === 'demo' && <p className="text-[11px] leading-snug" style={{ color: '#6B21A8' }}>{SIMULATED_RULE}</p>}
            </div>

            {/* Pie fijo: el botón queda visible aunque el contenido o el teclado ocupen la pantalla */}
            <div className="flex-shrink-0 px-5 py-3 border-t bg-white" style={{ borderColor: C.border, paddingBottom: 'max(0.75rem, env(safe-area-inset-bottom))' }}>
              {!ready && (
                <p className="text-[11px] mb-2" style={{ color: C.muted }}>
                  Falta: {[!photo && 'foto', !eventType && 'categoría', !description.trim() && 'descripción', !district.trim() && 'distrito', !point && 'ubicación'].filter(Boolean).join(', ')}
                </p>
              )}
              <button
                onClick={send}
                disabled={!ready}
                className="w-full text-white font-semibold py-3 rounded-xl text-sm transition-opacity focus:outline-none focus:ring-2 disabled:opacity-40 disabled:cursor-not-allowed"
                style={{ background: C.green }}
              >
                Enviar a verificación
              </button>
            </div>
          </>
        )}

        {step === 'working' && <PhaseView phase={phase} simulated={WRITES_MODE === 'demo'} />}

        {step === 'failed' && failure && (
          <div className="p-6 flex flex-col items-center text-center gap-3" role="alert">
            <h3 className="text-base font-semibold" style={{ color: '#B91C1C' }}>No se pudo enviar</h3>
            <p className="text-sm" style={{ color: C.muted }}>{failure.message}</p>
            {failure.retryable ? (
              <button onClick={send} className="mt-2 w-full text-white font-semibold py-3 rounded-xl text-sm" style={{ background: C.green }}>
                Reintentar envío
              </button>
            ) : null}
            <button onClick={backToForm} className="text-sm font-medium" style={{ color: C.green }}>Volver al formulario</button>
          </div>
        )}

        {step === 'result' && result && (
          <div className="p-6 flex flex-col items-center text-center gap-3 overflow-y-auto">
            <ResultSummary view={result} />
            {result.status === 'approved' && result.result ? (
              <button
                onClick={() => onApproved(result.result!.incidentId)}
                className="mt-2 w-full text-white font-semibold py-3 rounded-xl text-sm focus:outline-none focus:ring-2"
                style={{ background: C.green }}
              >
                Ver en el mapa
              </button>
            ) : result.stillProcessing ? (
              <button onClick={() => { onClose(); window.location.hash = '#/mis-solicitudes'; }} className="mt-2 w-full text-white font-semibold py-3 rounded-xl text-sm" style={{ background: C.green }}>
                Ver Mis solicitudes
              </button>
            ) : (
              <>
                <button onClick={backToForm} className="mt-2 w-full text-white font-semibold py-3 rounded-xl text-sm" style={{ background: C.green }}>
                  Corregir y reenviar
                </button>
                <button onClick={onClose} className="text-sm font-medium" style={{ color: C.muted }}>Cancelar</button>
              </>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
