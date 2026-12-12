import { useState } from 'react';
import {
  Incident,
  CATEGORY_LABEL,
  CATEGORY_BG,
  STATUS_LABEL,
  STATUS_COLOR,
  BACKING_LABEL,
  formatDate,
} from '../data/demoData';
import { getSession } from '../data/session';
import { WRITES_AVAILABLE } from '../data/contributions';
import SessionModal from '../components/SessionModal';
import ReportFlow from '../components/ReportFlow';
import SimulatedBadge from '../components/SimulatedBadge';
import ProvenanceBadge from '../components/ProvenanceBadge';

const C = {
  bg: '#F5F7F3', ink: '#102F42', green: '#00685F', greenHover: '#00534C',
  greenLight: '#E6F2F1', greenBorder: '#B2D8D5', muted: '#5A7384', border: '#D6DDE2',
};

interface Props {
  incident: Incident;
  onBack: () => void;
  onViewSheet: () => void;
}

function CitizenAccessNotice({ onClose }: { onClose: () => void }) {
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/40">
      <div className="bg-white rounded-2xl shadow-2xl w-full max-w-sm p-6">
        <div className="flex items-center gap-3 mb-3">
          <div className="bg-teal-100 rounded-full p-2">
            <svg width="20" height="20" fill="none" stroke="#0f766e" strokeWidth="2" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" d="M16 7a4 4 0 11-8 0 4 4 0 018 0zM12 14a7 7 0 00-7 7h14a7 7 0 00-7-7z" />
            </svg>
          </div>
          <h2 className="text-base font-semibold text-gray-900">Corroboración</h2>
        </div>
        <p className="text-sm text-gray-600 mb-5">
          La corroboración «Yo también lo veo» todavía no está disponible.
          Puedes agregar un incidente con «Reportar» o consultar las fichas como invitado.
        </p>
        <button
          onClick={onClose}
          className="w-full text-white font-semibold py-3 rounded-xl transition-colors focus:outline-none focus:ring-2 focus:ring-teal-500"
          style={{ background: C.green }}
        >
          Entendido
        </button>
      </div>
    </div>
  );
}

// Ilustración simulada de zona inundada
function FloodIllustration() {
  return (
    <svg viewBox="0 0 320 160" fill="none" xmlns="http://www.w3.org/2000/svg" className="w-full h-full" aria-label="Ilustración de zona con lluvia intensa">
      {/* Cielo */}
      <rect width="320" height="160" fill="#dbeafe" />
      {/* Nubes de lluvia */}
      <ellipse cx="80" cy="30" rx="35" ry="20" fill="#94a3b8" />
      <ellipse cx="100" cy="25" rx="30" ry="18" fill="#64748b" />
      <ellipse cx="210" cy="35" rx="40" ry="22" fill="#94a3b8" />
      <ellipse cx="235" cy="28" rx="30" ry="18" fill="#64748b" />
      {/* Lluvia */}
      {[70,80,90,100,110,195,205,215,225,235,245].map((x, i) => (
        <line key={i} x1={x} y1="45" x2={x - 4} y2="70" stroke="#bfdbfe" strokeWidth="1.5" strokeLinecap="round" />
      ))}
      {/* Tierra */}
      <rect x="0" y="110" width="320" height="50" fill="#a16207" />
      {/* Agua */}
      <path d="M0 115 Q40 110 80 118 Q120 126 160 118 Q200 110 240 118 Q280 126 320 118 L320 160 L0 160Z" fill="#3b82f6" fillOpacity="0.6" />
      {/* Casa afectada */}
      <rect x="140" y="80" width="50" height="38" fill="#f5f5f4" />
      <polygon points="140,80 165,58 190,80" fill="#78350f" />
      <rect x="155" y="98" width="12" height="20" fill="#a16207" />
      <rect x="145" y="88" width="10" height="10" fill="#bfdbfe" />
      <rect x="175" y="88" width="10" height="10" fill="#bfdbfe" />
      {/* Árbol */}
      <rect x="224" y="96" width="6" height="20" fill="#78350f" />
      <ellipse cx="227" cy="90" rx="14" ry="12" fill="#15803d" />
      {/* Poste caído */}
      <line x1="30" y1="75" x2="75" y2="112" stroke="#374151" strokeWidth="3" strokeLinecap="round" />
      <line x1="30" y1="75" x2="20" y2="60" stroke="#374151" strokeWidth="1.5" />
    </svg>
  );
}

export default function IncidentDetail({ incident, onBack, onViewSheet }: Props) {
  const [showNotice, setShowNotice] = useState(false);
  const [flow, setFlow] = useState<null | 'profile' | 'session' | 'report'>(null);
  const photo = incident.citizenObservations.find((o) => o.photo)?.photo;

  function startReport() {
    setFlow(WRITES_AVAILABLE && getSession() ? 'report' : 'session');
  }

  return (
    <div className="min-h-screen pb-10" style={{ background: C.bg, fontFamily: "'Inter', system-ui, sans-serif" }}>
      {showNotice && <CitizenAccessNotice onClose={() => setShowNotice(false)} />}
      {flow === 'profile' && <SessionModal onClose={() => setFlow(null)} />}
      {flow === 'session' && (
        <SessionModal
          purpose="Para reportar un incidente inicia sesión. Tomarás una foto desde Trama."
          onClose={() => setFlow(null)}
          onSignedIn={() => setFlow('report')}
        />
      )}
      {flow === 'report' && (
        <ReportFlow
          onClose={() => setFlow(null)}
          onApproved={(id) => { setFlow(null); window.location.hash = '#/incidentes/' + encodeURIComponent(id); }}
        />
      )}

      {/* Header */}
      <header className="sticky top-0 z-10" style={{ background: '#fff', borderBottom: `1px solid ${C.border}` }}>
        <div className="max-w-2xl mx-auto px-4 py-3 flex items-center gap-3">
          <button
            onClick={onBack}
            className="p-2 rounded-xl transition-colors focus:outline-none focus:ring-2 flex-shrink-0"
            style={{ color: C.muted }}
            aria-label="Volver al mapa"
          >
            <svg width="18" height="18" fill="none" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" d="M10 19l-7-7m0 0l7-7m-7 7h18" />
            </svg>
          </button>
          <img src="/brand/trama-logo.png" alt="Trama" style={{ height: 24, width: 'auto' }} className="hidden sm:block" />
          <div className="hidden sm:block h-4 w-px" style={{ background: C.border }} aria-hidden="true" />
          <div>
            <h1 className="text-sm font-semibold leading-tight" style={{ color: C.ink }}>{incident.title}</h1>
            <p className="text-xs" style={{ color: C.muted }}>{incident.district} · {incident.province}</p>
          </div>
        </div>
      </header>

      <main className="max-w-2xl mx-auto px-4 pt-5 space-y-5">
        {/* Ilustración con etiqueta simulada */}
        <div className="relative rounded-2xl overflow-hidden border border-gray-200 shadow-sm h-48">
          {photo ? (
            <img src={photo} alt="Foto del aporte ciudadano" className="w-full h-full object-cover" />
          ) : (
            <FloodIllustration />
          )}
          {incident.illustrationLabel && (
            <div className="absolute bottom-2 right-2 bg-black/60 text-white text-[10px] px-2 py-0.5 rounded-full">
              {incident.illustrationLabel}
            </div>
          )}
        </div>

        {/* Metadatos principales */}
        <div className="bg-white rounded-2xl border border-gray-200 p-4 space-y-3">
          {/* Categoría + estado */}
          <div className="flex flex-wrap gap-2">
            <span className={`text-xs font-medium px-2.5 py-1 rounded-full border ${CATEGORY_BG[incident.category]}`}>
              {CATEGORY_LABEL[incident.category]}
            </span>
            <span className={`text-xs font-medium px-2.5 py-1 rounded-full ${STATUS_COLOR[incident.status]}`}>
              {STATUS_LABEL[incident.status]}
            </span>
            {incident.simulatedVerification && <SimulatedBadge />}
              <ProvenanceBadge incident={incident} />
          </div>

          {/* Ubicación */}
          <div className="flex items-start gap-2 text-sm text-gray-700">
            <svg width="16" height="16" fill="none" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24" className="mt-0.5 flex-shrink-0 text-teal-600" aria-hidden="true">
              <path strokeLinecap="round" strokeLinejoin="round" d="M17.657 16.657L13.414 20.9a1.998 1.998 0 01-2.827 0l-4.244-4.243a8 8 0 1111.314 0z" />
              <path strokeLinecap="round" strokeLinejoin="round" d="M15 11a3 3 0 11-6 0 3 3 0 016 0z" />
            </svg>
            <span>{incident.locationLabel}</span>
          </div>

          {/* Fecha evento */}
          <div className="flex items-center gap-2 text-sm text-gray-600">
            <svg width="16" height="16" fill="none" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24" className="text-teal-600" aria-hidden="true">
              <path strokeLinecap="round" strokeLinejoin="round" d="M8 7V3m8 4V3m-9 8h10M5 21h14a2 2 0 002-2V7a2 2 0 00-2-2H5a2 2 0 00-2 2v12a2 2 0 002 2z" />
            </svg>
            <span>Evento: <span className="font-medium text-gray-800">{formatDate(incident.eventDate)}</span></span>
          </div>

          {/* Respaldo */}
          <div className="flex items-center gap-2 text-sm text-gray-600">
            <svg width="16" height="16" fill="none" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24" className="text-teal-600" aria-hidden="true">
              <path strokeLinecap="round" strokeLinejoin="round" d="M9 12l2 2 4-4m5.618-4.016A11.955 11.955 0 0112 2.944a11.955 11.955 0 01-8.618 3.04A12.02 12.02 0 003 9c0 5.591 3.824 10.29 9 11.622 5.176-1.332 9-6.03 9-11.622 0-1.042-.133-2.052-.382-3.016z" />
            </svg>
            <span>Respaldo: <span className="font-medium text-gray-800">{BACKING_LABEL[incident.backing]}</span></span>
          </div>

          {/* Referencia COEN si existe */}
          {incident.coenRef && (
            <div className="bg-blue-50 border border-blue-200 rounded-xl p-3">
              <p className="text-xs font-semibold text-blue-700 mb-1">{incident.coenRef}</p>
              {incident.coenUrl && (
                <a
                  href={incident.coenUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-xs text-blue-600 hover:underline inline-flex items-center gap-1"
                >
                  Ver reporte original →
                  <svg width="10" height="10" fill="none" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" d="M10 6H6a2 2 0 00-2 2v10a2 2 0 002 2h10a2 2 0 002-2v-4M14 4h6m0 0v6m0-6L10 14" />
                  </svg>
                </a>
              )}
            </div>
          )}
        </div>

        {/* Resumen */}
        <div className="bg-white rounded-2xl border border-gray-200 p-4">
          <h2 className="text-sm font-semibold text-gray-900 mb-2">Resumen</h2>
          <p className="text-sm text-gray-700 leading-relaxed">{incident.summary}</p>
        </div>

        {/* Qué está sucediendo */}
        <div className="bg-white rounded-2xl border border-gray-200 p-4">
          <h2 className="text-sm font-semibold text-gray-900 mb-2">¿Qué está sucediendo?</h2>
          <p className="text-sm text-gray-700 leading-relaxed">{incident.whatIsHappening}</p>
        </div>

        {/* Acciones ciudadanas */}
        <div className="bg-white rounded-2xl border border-gray-200 p-4">
          <h2 className="text-sm font-semibold text-gray-900 mb-3">Aportar observación</h2>
          <div className="flex flex-wrap gap-2">
            <button
              onClick={() => setShowNotice(true)}
              className="flex items-center gap-1.5 px-4 py-2 bg-teal-50 hover:bg-teal-100 text-teal-700 text-sm font-medium rounded-xl border border-teal-200 transition-colors focus:outline-none focus:ring-2 focus:ring-teal-400"
            >
              <svg width="14" height="14" fill="none" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24" aria-hidden="true">
                <path strokeLinecap="round" strokeLinejoin="round" d="M15 12a3 3 0 11-6 0 3 3 0 016 0z" />
                <path strokeLinecap="round" strokeLinejoin="round" d="M2.458 12C3.732 7.943 7.523 5 12 5c4.478 0 8.268 2.943 9.542 7-1.274 4.057-5.064 7-9.542 7-4.477 0-8.268-2.943-9.542-7z" />
              </svg>
              Yo también lo veo
            </button>
            <button
              onClick={startReport}
              className="flex items-center gap-1.5 px-4 py-2 bg-orange-50 hover:bg-orange-100 text-orange-700 text-sm font-medium rounded-xl border border-orange-200 transition-colors focus:outline-none focus:ring-2 focus:ring-orange-400"
            >
              <svg width="14" height="14" fill="none" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24" aria-hidden="true">
                <path strokeLinecap="round" strokeLinejoin="round" d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77 1.333.192 3 1.732 3z" />
              </svg>
              Reportar
            </button>
            <button
              onClick={() => setFlow('profile')}
              className="flex items-center gap-1.5 px-4 py-2 bg-gray-50 hover:bg-gray-100 text-gray-700 text-sm font-medium rounded-xl border border-gray-200 transition-colors focus:outline-none focus:ring-2 focus:ring-gray-400"
            >
              <svg width="14" height="14" fill="none" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24" aria-hidden="true">
                <path strokeLinecap="round" strokeLinejoin="round" d="M16 7a4 4 0 11-8 0 4 4 0 018 0zM12 14a7 7 0 00-7 7h14a7 7 0 00-7-7z" />
              </svg>
              Perfil
            </button>
          </div>
        </div>

        {/* Botón ficha completa */}
        <button
          onClick={onViewSheet}
          className="w-full active:scale-[0.98] text-white font-semibold py-4 rounded-2xl transition-all text-sm focus:outline-none focus:ring-2 shadow-sm"
          style={{ background: C.green }}
          onMouseOver={(e) => { e.currentTarget.style.background = C.greenHover; }}
          onMouseOut={(e) => { e.currentTarget.style.background = C.green; }}
        >
          Ver evidencia y fuentes →
        </button>
      </main>
    </div>
  );
}
