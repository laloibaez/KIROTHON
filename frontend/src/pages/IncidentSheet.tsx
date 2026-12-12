import { useState } from 'react';
import {
  Incident,
  CATEGORY_LABEL,
  CATEGORY_BG,
  STATUS_LABEL,
  STATUS_COLOR,
  BACKING_LABEL,
  formatDate,
  formatDateTime,
} from '../data/demoData';
import { getSession } from '../data/session';
import { WRITES_AVAILABLE } from '../data/contributions';
import SessionModal from '../components/SessionModal';
import RemovalFlow from '../components/RemovalFlow';
import SimulatedBadge from '../components/SimulatedBadge';
import ProvenanceBadge from '../components/ProvenanceBadge';
import OfficialDetails from '../components/OfficialDetails';

interface Props {
  incident: Incident;
  onBack: () => void;
}

function ShareModal({ incident, onClose }: { incident: Incident; onClose: () => void }) {
  const url = `${window.location.origin}${window.location.pathname}#/incidentes/${encodeURIComponent(incident.id)}`;
  const [copied, setCopied] = useState(false);

  function handleCopy() {
    navigator.clipboard.writeText(url).then(() => {
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    });
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/40">
      <div className="bg-white rounded-2xl shadow-2xl w-full max-w-sm p-6">
        <div className="flex items-center justify-between mb-4">
          <h2 className="text-base font-semibold text-gray-900">Compartir ficha</h2>
          <button
            onClick={onClose}
            className="text-gray-400 hover:text-gray-600 p-1 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-500"
            aria-label="Cerrar"
          >
            <svg width="20" height="20" fill="none" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" d="M6 18L18 6M6 6l12 12" />
            </svg>
          </button>
        </div>

        <p className="text-sm text-gray-600 mb-4">
          Este enlace abre la ficha directamente como invitado, sin necesidad de iniciar sesión.
        </p>

        {/* Tarjeta previa */}
        <div className="bg-gray-50 rounded-xl border border-gray-200 p-3 mb-4">
          <div className="flex items-center gap-2 mb-1">
            <span className={`text-[11px] font-medium px-2 py-0.5 rounded-full border ${CATEGORY_BG[incident.category]}`}>
              {CATEGORY_LABEL[incident.category]}
            </span>
          </div>
          <p className="text-sm font-semibold text-gray-900 leading-snug">{incident.title}</p>
          <p className="text-xs text-gray-500 mt-0.5">{incident.district} · {formatDate(incident.eventDate)}</p>
        </div>

        {/* URL */}
        <div className="flex gap-2 mb-2">
          <input
            readOnly
            value={url}
            className="flex-1 border border-gray-200 rounded-xl px-3 py-2.5 text-xs bg-white text-gray-700 font-mono focus:outline-none"
            onClick={(e) => (e.target as HTMLInputElement).select()}
            aria-label="URL de la ficha"
          />
          <button
            onClick={handleCopy}
            className={`px-3 py-2.5 rounded-xl text-xs font-semibold transition-all focus:outline-none focus:ring-2 focus:ring-teal-500 ${
              copied
                ? 'bg-green-100 text-green-700 border border-green-200'
                : 'bg-teal-700 text-white hover:bg-teal-800'
            }`}
          >
            {copied ? '✓ Copiado' : 'Copiar'}
          </button>
        </div>

        {incident.category === 'emergencia' && incident.sources.some((s) => s.isSimulated) && (
          <p className="text-[10px] text-amber-600 bg-amber-50 border border-amber-100 rounded-lg px-2 py-1 mt-2">
            ⚠ Las observaciones ciudadanas en esta ficha son simuladas y están identificadas como tal.
          </p>
        )}
        {incident.category !== 'emergencia' && (
          <p className="text-[10px] text-amber-600 bg-amber-50 border border-amber-100 rounded-lg px-2 py-1 mt-2">
            ⚠ Esta ficha contiene datos de ejemplo para la demo de Trama.
          </p>
        )}
      </div>
    </div>
  );
}

export default function IncidentSheet({ incident, onBack }: Props) {
  const [showShare, setShowShare] = useState(false);
  const [removal, setRemoval] = useState<null | 'session' | 'form'>(null);

  function startRemoval() {
    setRemoval(WRITES_AVAILABLE && getSession() ? 'form' : 'session');
  }

  return (
    <div className="min-h-screen bg-gray-50 pb-12" style={{ fontFamily: "'Inter', system-ui, sans-serif" }}>
      {showShare && <ShareModal incident={incident} onClose={() => setShowShare(false)} />}
      {removal === 'session' && (
        <SessionModal
          purpose="Para solicitar el retiro inicia sesión. Tomarás una foto nueva desde Trama."
          onClose={() => setRemoval(null)}
          onSignedIn={() => setRemoval('form')}
        />
      )}
      {removal === 'form' && (
        <RemovalFlow incidentId={incident.id} incidentTitle={incident.title} onClose={() => setRemoval(null)} />
      )}

      {/* Header */}
      <header className="bg-white border-b border-gray-100 sticky top-0 z-10">
        <div className="max-w-4xl mx-auto px-4 py-3 flex items-center gap-3">
          <button
            onClick={onBack}
            className="p-2 rounded-xl hover:bg-gray-100 transition-colors focus:outline-none focus:ring-2 focus:ring-teal-400 flex-shrink-0"
            aria-label="Volver"
          >
            <svg width="18" height="18" fill="none" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" d="M10 19l-7-7m0 0l7-7m-7 7h18" />
            </svg>
          </button>

          {/* Logo */}
          <img src="/brand/trama-logo.png" alt="Trama" style={{ height: 24, width: 'auto' }} className="hidden sm:block" />
          <div className="hidden sm:block h-4 w-px bg-gray-200" aria-hidden="true" />

          <div className="flex-1 min-w-0">
            <h1 className="text-sm font-semibold text-gray-900 truncate leading-tight">{incident.title}</h1>
            <p className="text-xs text-gray-400">Evidencia y fuentes</p>
          </div>
          <button
            onClick={() => setShowShare(true)}
            className="flex-shrink-0 flex items-center gap-1.5 px-3 py-2 bg-teal-700 hover:bg-teal-800 text-white text-xs font-semibold rounded-xl transition-colors focus:outline-none focus:ring-2 focus:ring-teal-500"
          >
            <svg width="13" height="13" fill="none" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24" aria-hidden="true">
              <path strokeLinecap="round" strokeLinejoin="round" d="M8.684 13.342C8.886 12.938 9 12.482 9 12c0-.482-.114-.938-.316-1.342m0 2.684a3 3 0 110-2.684m0 2.684l6.632 3.316m-6.632-6l6.632-3.316m0 0a3 3 0 105.367-2.684 3 3 0 00-5.367 2.684zm0 9.316a3 3 0 105.368 2.684 3 3 0 00-5.368-2.684z" />
            </svg>
            Compartir ficha
          </button>
        </div>
      </header>

      <main className="max-w-4xl mx-auto px-4 pt-5">
        {/* Layout de dos columnas en escritorio */}
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
          {/* Columna principal (2/3) */}
          <div className="lg:col-span-2 space-y-5">
            {/* Cabecera del incidente */}
            <div className="bg-white rounded-2xl border border-gray-200 p-5">
              <div className="flex flex-wrap gap-2 mb-3">
                <span className={`text-xs font-medium px-2.5 py-1 rounded-full border ${CATEGORY_BG[incident.category]}`}>
                  {CATEGORY_LABEL[incident.category]}
                </span>
                <span className={`text-xs font-medium px-2.5 py-1 rounded-full ${STATUS_COLOR[incident.status]}`}>
                  {STATUS_LABEL[incident.status]}
                </span>
                {(incident.sources.some((s) => s.isSimulated) ||
                  incident.citizenObservations.some((o) => o.isSimulated) ||
                  incident.category !== 'emergencia') && (
                  <span className="text-xs font-medium px-2.5 py-1 rounded-full bg-amber-50 text-amber-700 border border-amber-200">
                    ⚠ Incluye datos simulados
                  </span>
                )}
                {incident.simulatedVerification && <SimulatedBadge />}
                <ProvenanceBadge incident={incident} />
              </div>
              <h2 className="text-xl font-bold text-gray-900 mb-1">{incident.title}</h2>
              <p className="text-sm text-gray-500 mb-4">{incident.locationLabel}</p>

              {/* Fechas separadas */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
                <div className="bg-gray-50 rounded-xl p-3">
                  <p className="text-gray-400 mb-0.5 uppercase tracking-wide text-[10px]">Fecha del evento</p>
                  <p className="font-semibold text-gray-800">{formatDate(incident.eventDate)}</p>
                </div>
                <div className="bg-gray-50 rounded-xl p-3">
                  <p className="text-gray-400 mb-0.5 uppercase tracking-wide text-[10px]">Publicación en Trama</p>
                  <p className="font-semibold text-gray-800">{formatDate(incident.publishedAt)}</p>
                </div>
                <div className="bg-gray-50 rounded-xl p-3">
                  <p className="text-gray-400 mb-0.5 uppercase tracking-wide text-[10px]">Última consulta</p>
                  <p className="font-semibold text-gray-800">{formatDate(incident.retrievedAt)}</p>
                </div>
              </div>
            </div>

            {/* Resumen */}
            <div className="bg-white rounded-2xl border border-gray-200 p-5">
              <h3 className="text-sm font-semibold text-gray-900 mb-2">Resumen</h3>
              <p className="text-sm text-gray-700 leading-relaxed">{incident.summary}</p>
            </div>

            {/* ¿Qué está sucediendo? */}
            <div className="bg-white rounded-2xl border border-gray-200 p-5">
              <h3 className="text-sm font-semibold text-gray-900 mb-2">¿Qué está sucediendo?</h3>
              <p className="text-sm text-gray-700 leading-relaxed">{incident.whatIsHappening}</p>
            </div>

            <OfficialDetails incident={incident} />

            {/* Fuentes oficiales */}
            <div className="bg-white rounded-2xl border border-gray-200 p-5">
              <h3 className="text-sm font-semibold text-gray-900 mb-3">
                Fuentes
                <span className="ml-2 text-xs font-normal text-gray-400">
                  ({incident.sources.filter((s) => s.recordType !== 'prensa').length} oficiales
                  {incident.sources.some((s) => s.recordType === 'prensa') ? ` · ${incident.sources.filter((s) => s.recordType === 'prensa').length} de prensa` : ''})
                </span>
              </h3>
              {incident.sources.length === 0 ? (
                <p className="text-sm text-gray-400">Sin fuentes oficiales registradas.</p>
              ) : (
                <div className="space-y-3">
                  {incident.sources.map((src) => (
                    <div key={src.id} className="border border-gray-100 rounded-xl p-4 bg-gray-50">
                      <div className="flex items-start justify-between gap-2 mb-2">
                        <div>
                          <p className="text-xs font-semibold text-gray-800">{src.institution}</p>
                          <p className="text-sm font-medium text-gray-900 mt-0.5">{src.title}</p>
                        </div>
                        {src.isSimulated && (
                          <span className="flex-shrink-0 text-[10px] bg-amber-50 text-amber-600 border border-amber-200 px-1.5 py-0.5 rounded-full">
                            Simulado
                          </span>
                        )}
                        {src.recordType === 'prensa' && (
                          <span className="flex-shrink-0 text-[10px] px-1.5 py-0.5 rounded-full border" style={{ background: '#FFF7ED', color: '#9A3412', borderColor: '#FED7AA' }}>
                            Prensa · no oficial
                          </span>
                        )}
                      </div>
                      <p className="text-xs text-gray-600 mb-3 leading-relaxed">{src.description}</p>
                      <div className="grid grid-cols-3 gap-2 text-[11px] text-gray-500 mb-3">
                        <div>
                          <span className="text-gray-400 block">Evento</span>
                          <span className="font-medium text-gray-700">{formatDate(src.date)}</span>
                        </div>
                        <div>
                          <span className="text-gray-400 block">Publicación</span>
                          <span className="font-medium text-gray-700">{formatDate(src.publishedAt)}</span>
                        </div>
                        <div>
                          <span className="text-gray-400 block">Consulta</span>
                          <span className="font-medium text-gray-700">{formatDate(src.retrievedAt)}</span>
                        </div>
                      </div>
                      <a
                        href={src.url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 text-xs text-teal-600 hover:underline font-medium"
                      >
                        Abrir fuente original →
                        <svg width="10" height="10" fill="none" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24">
                          <path strokeLinecap="round" strokeLinejoin="round" d="M10 6H6a2 2 0 00-2 2v10a2 2 0 002 2h10a2 2 0 002-2v-4M14 4h6m0 0v6m0-6L10 14" />
                        </svg>
                      </a>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* Evidencia ciudadana */}
            <div className="bg-white rounded-2xl border border-gray-200 p-5">
              <h3 className="text-sm font-semibold text-gray-900 mb-3">
                Evidencia ciudadana
                <span className="ml-2 text-xs font-normal text-gray-400">({incident.citizenObservations.length})</span>
              </h3>
              {incident.citizenObservations.length === 0 ? (
                <p className="text-sm text-gray-400">Sin evidencia ciudadana registrada.</p>
              ) : (
                <div className="space-y-3">
                  {incident.citizenObservations.map((obs) => (
                    <div key={obs.id} className="flex gap-3 items-start">
                      <div className="bg-gray-200 rounded-full h-8 w-8 flex items-center justify-center flex-shrink-0 text-xs font-semibold text-gray-600">
                        {obs.author.charAt(0).toUpperCase()}
                      </div>
                      <div className="flex-1 min-w-0">
                        <div className="flex items-center gap-2 flex-wrap mb-1">
                          <span className="text-xs font-medium text-gray-700">{obs.author}</span>
                          <span className="text-xs text-gray-400">{formatDateTime(obs.date)}</span>
                          {obs.isSimulated && (
                            <span className="text-[10px] bg-amber-50 text-amber-600 border border-amber-200 px-1.5 py-0.5 rounded-full">
                              Simulado
                            </span>
                          )}
                        </div>
                        <p className="text-sm text-gray-700 leading-relaxed">{obs.text}</p>
                        {obs.photo && (
                          <img src={obs.photo} alt="Foto tomada en Trama" className="mt-2 rounded-xl max-h-48 border border-gray-200" />
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* Historial */}
            <div className="bg-white rounded-2xl border border-gray-200 p-5">
              <h3 className="text-sm font-semibold text-gray-900 mb-3">Historial</h3>
              <ol className="relative border-l border-gray-200 space-y-4 ml-3">
                {incident.history.map((entry, i) => (
                  <li key={i} className="ml-4">
                    <span className="absolute -left-1.5 mt-1.5 h-3 w-3 rounded-full bg-teal-500 border-2 border-white" />
                    <p className="text-xs text-gray-400 mb-0.5">{formatDateTime(entry.date)}</p>
                    <p className="text-sm text-gray-700">{entry.event}</p>
                  </li>
                ))}
              </ol>
            </div>
          </div>

          {/* Columna lateral (1/3) */}
          <div className="space-y-5">
            {/* Respaldo y estado */}
            <div className="bg-white rounded-2xl border border-gray-200 p-5">
              <h3 className="text-sm font-semibold text-gray-900 mb-3">Estado y respaldo</h3>
              <div className="space-y-3">
                <div>
                  <p className="text-xs text-gray-400 mb-1">Estado actual</p>
                  <span className={`text-xs font-medium px-2.5 py-1 rounded-full ${STATUS_COLOR[incident.status]}`}>
                    {STATUS_LABEL[incident.status]}
                  </span>
                </div>
                <div>
                  <p className="text-xs text-gray-400 mb-1">Respaldo</p>
                  <p className="text-sm font-medium text-gray-800">{BACKING_LABEL[incident.backing]}</p>
                </div>
                <div>
                  <p className="text-xs text-gray-400 mb-1">Fuentes oficiales</p>
                  <p className="text-sm font-medium text-gray-800">{incident.sources.filter((s) => s.recordType !== 'prensa').length}</p>
                </div>
                {incident.sources.some((s) => s.recordType === 'prensa') && (
                  <div>
                    <p className="text-xs text-gray-400 mb-1">Prensa (no oficial)</p>
                    <p className="text-sm font-medium text-gray-800">{incident.sources.filter((s) => s.recordType === 'prensa').length}</p>
                  </div>
                )}
                <div>
                  <p className="text-xs text-gray-400 mb-1">Observaciones ciudadanas</p>
                  <p className="text-sm font-medium text-gray-800">{incident.citizenObservations.length}</p>
                </div>
              </div>
            </div>

            {/* Por qué aparecen juntos */}
            <div className="bg-white rounded-2xl border border-gray-200 p-5">
              <h3 className="text-sm font-semibold text-gray-900 mb-2">Por qué aparecen juntos</h3>
              <p className="text-xs text-gray-600 leading-relaxed">
                Trama reúne en una sola ficha los registros que coinciden en distrito,
                fecha del evento y categoría. Cada registro conserva su fuente original
                e identificador propio. Las observaciones ciudadanas se mantienen separadas
                de los registros oficiales y se etiquetan de forma individual.
              </p>
              {incident.sources.length > 0 && (
                <div className="mt-3 space-y-1">
                  {incident.sources.map((s) => (
                    <div key={s.id} className="flex items-center gap-2 text-xs text-gray-500">
                      <span className="h-1.5 w-1.5 rounded-full bg-teal-500 flex-shrink-0" />
                      <span>{s.institution}: mismo distrito, misma fecha</span>
                    </div>
                  ))}
                  {incident.citizenObservations.map((o) => (
                    <div key={o.id} className="flex items-center gap-2 text-xs text-gray-500">
                      <span className="h-1.5 w-1.5 rounded-full bg-amber-400 flex-shrink-0" />
                      <span>{o.author}: observación ciudadana compatible{o.isSimulated ? ' (simulada)' : ''}</span>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* ID compartible */}
            <div className="bg-teal-50 rounded-2xl border border-teal-200 p-4">
              <p className="text-xs font-semibold text-teal-700 mb-1">ID del incidente</p>
              <p className="font-mono text-xs text-teal-800 break-all">{incident.id}</p>
              <p className="text-[10px] text-teal-600 mt-2">
                Este ID es estable y aparece en la URL compartida.
              </p>
            </div>

            {/* Compartir */}
            <button
              onClick={() => setShowShare(true)}
              className="w-full flex items-center justify-center gap-2 bg-teal-700 hover:bg-teal-800 active:scale-[0.98] text-white font-semibold py-3 rounded-2xl transition-all text-sm focus:outline-none focus:ring-2 focus:ring-teal-500"
            >
              <svg width="16" height="16" fill="none" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24" aria-hidden="true">
                <path strokeLinecap="round" strokeLinejoin="round" d="M8.684 13.342C8.886 12.938 9 12.482 9 12c0-.482-.114-.938-.316-1.342m0 2.684a3 3 0 110-2.684m0 2.684l6.632 3.316m-6.632-6l6.632-3.316m0 0a3 3 0 105.367-2.684 3 3 0 00-5.367 2.684zm0 9.316a3 3 0 105.368 2.684 3 3 0 00-5.368-2.684z" />
              </svg>
              Compartir ficha
            </button>

            {/* Solicitar retiro */}
            <button
              onClick={startRemoval}
              className="w-full flex items-center justify-center gap-2 bg-white hover:bg-gray-50 text-gray-700 border border-gray-200 font-semibold py-3 rounded-2xl transition-all text-sm focus:outline-none focus:ring-2 focus:ring-gray-300"
            >
              <svg width="16" height="16" fill="none" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24" aria-hidden="true">
                <path strokeLinecap="round" strokeLinejoin="round" d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16" />
              </svg>
              Solicitar retiro
            </button>
          </div>
        </div>
      </main>
    </div>
  );
}
