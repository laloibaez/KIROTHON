import { useState } from 'react';
import { MapContainer, TileLayer, CircleMarker, Tooltip } from 'react-leaflet';
import 'leaflet/dist/leaflet.css';
import {
  Incident,
  IncidentCategory,
  CATEGORY_LABEL,
  CATEGORY_BG,
  CATEGORY_COLOR,
  STATUS_LABEL,
  STATUS_COLOR,
  BACKING_LABEL,
  formatDate,
} from '../data/demoData';
import { useIncidents, IncidentApiError } from '../data/incidentsApi';
import SimulatedBadge from '../components/SimulatedBadge';
import ProvenanceBadge from '../components/ProvenanceBadge';

// ─── Colores de marca ─────────────────────────────────────────────────────────
const C = {
  bg: '#F5F7F3',
  ink: '#102F42',
  green: '#00685F',
  greenHover: '#00534C',
  greenLight: '#E6F2F1',
  greenBorder: '#B2D8D5',
  muted: '#5A7384',
  border: '#D6DDE2',
};

interface Props {
  onViewSheet: (id: string) => void;
  onBack: () => void;
  initialFilter?: IncidentCategory | 'all';
}

const LAMBAYEQUE_CENTER: [number, number] = [-6.7, -79.85];
const PERU_CENTER: [number, number] = [-9.19, -75.0];
const LAST_QUERY = 'Ejemplo';

const DEPARTMENTS = [
  'Amazonas','Áncash','Apurímac','Arequipa','Ayacucho','Cajamarca',
  'Callao','Cusco','Huancavelica','Huánuco','Ica','Junín',
  'La Libertad','Lambayeque','Lima','Loreto','Madre de Dios',
  'Moquegua','Pasco','Piura','Puno','San Martín','Tacna',
  'Tumbes','Ucayali',
];

// ─── Símbolo por categoría ────────────────────────────────────────────────────
function CategorySymbol({ category, size = 12 }: { category: IncidentCategory; size?: number }) {
  if (category === 'emergencia') {
    return (
      <svg width={size} height={size} viewBox="0 0 14 14" fill="none" aria-hidden="true">
        <polygon points="7,1 13,13 1,13" fill="#dc2626" />
        <text x="7" y="11.5" textAnchor="middle" fontSize="6.5" fill="white" fontWeight="bold">!</text>
      </svg>
    );
  }
  if (category === 'aviso') {
    return (
      <svg width={size} height={size} viewBox="0 0 14 14" fill="none" aria-hidden="true">
        <circle cx="7" cy="7" r="6" fill="#d97706" />
        <text x="7" y="10" textAnchor="middle" fontSize="7" fill="white" fontWeight="bold">▲</text>
      </svg>
    );
  }
  return (
    <svg width={size} height={size} viewBox="0 0 14 14" fill="none" aria-hidden="true">
      <circle cx="7" cy="7" r="6" fill="#9ca3af" />
      <line x1="7" y1="4" x2="7" y2="8" stroke="white" strokeWidth="1.5" strokeLinecap="round" />
      <circle cx="7" cy="10" r="0.8" fill="white" />
    </svg>
  );
}

// ─── Tarjeta de indicador ─────────────────────────────────────────────────────
function StatCard({
  label,
  sublabel,
  count,
  category,
  onClick,
  active,
}: {
  label: string;
  sublabel: string;
  count: number;
  category: IncidentCategory;
  onClick: () => void;
  active: boolean;
}) {
  const styles: Record<IncidentCategory, { bg: string; border: string; num: string; text: string }> = {
    emergencia: { bg: '#FEF2F2', border: '#FECACA', num: '#B91C1C', text: '#DC2626' },
    aviso:      { bg: '#FFFBEB', border: '#FDE68A', num: '#B45309', text: '#D97706' },
    pendiente:  { bg: C.bg,     border: C.border,  num: C.muted,   text: C.muted  },
  };
  const s = styles[category];

  return (
    <button
      onClick={onClick}
      className="flex flex-col rounded-2xl border p-5 transition-all text-left focus:outline-none"
      style={{
        background: s.bg,
        borderColor: active ? C.green : s.border,
        boxShadow: active ? `0 0 0 2px ${C.green}` : undefined,
      }}
      onMouseOver={(e) => { if (!active) e.currentTarget.style.borderColor = C.muted; }}
      onMouseOut={(e) => { if (!active) e.currentTarget.style.borderColor = s.border; }}
    >
      <div className="flex items-center gap-2 mb-2">
        <CategorySymbol category={category} size={14} />
        <span className="text-xs font-semibold uppercase tracking-wide" style={{ color: s.text }}>{label}</span>
      </div>
      <span className="text-4xl font-bold tabular-nums leading-none" style={{ color: s.num }}>{count}</span>
      <span className="text-xs mt-1.5" style={{ color: C.muted }}>{sublabel}</span>
    </button>
  );
}

export default function Monitor({ onViewSheet, onBack, initialFilter }: Props) {
  const [filter, setFilter] = useState<IncidentCategory | 'all'>(initialFilter ?? 'all');
  const [selectedDept, setSelectedDept] = useState('Lambayeque');

  const { incidents, loading, error: loadError, source, reload } = useIncidents(
    selectedDept !== '' ? selectedDept : undefined
  );

  const hasError = loadError !== IncidentApiError.NONE;
  // Zona sin cobertura: la consulta terminó sin error y no trae registros.
  const noData = selectedDept !== '' && !loading && !hasError && incidents.length === 0;

  const emergencias = incidents.filter(i => i.category === 'emergencia');
  const avisos      = incidents.filter(i => i.category === 'aviso');
  const pendientes  = incidents.filter(i => i.category === 'pendiente');

  const displayed: Incident[] = noData
    ? []
    : filter === 'all'
      ? incidents
      : incidents.filter((i) => i.category === filter);

  const mapCenter = selectedDept === 'Lambayeque' ? LAMBAYEQUE_CENTER : PERU_CENTER;
  const mapZoom   = selectedDept === 'Lambayeque' ? 9 : 5;

  return (
    <div
      className="min-h-screen flex flex-col"
      style={{ background: C.bg, fontFamily: "'Inter', system-ui, sans-serif" }}
    >
      {/* ── Header ── */}
      <header
        className="sticky top-0 z-10"
        style={{ background: '#fff', borderBottom: `1px solid ${C.border}` }}
      >
        <div
          className="max-w-7xl mx-auto px-4 sm:px-6 py-3 flex items-center gap-4"
        >
          <button
            onClick={onBack}
            className="p-2 rounded-xl transition-colors focus:outline-none focus:ring-2 flex-shrink-0"
            style={{ color: C.muted }}
            onMouseOver={(e) => { e.currentTarget.style.background = C.bg; }}
            onMouseOut={(e) => { e.currentTarget.style.background = 'transparent'; }}
            aria-label="Volver"
          >
            <svg width="18" height="18" fill="none" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" d="M10 19l-7-7m0 0l7-7m-7 7h18" />
            </svg>
          </button>

          <img src="/brand/trama-logo.png" alt="Trama" style={{ height: 26, width: 'auto' }} />
          <div className="h-5 w-px flex-shrink-0" style={{ background: C.border }} />

          <div className="flex-1 min-w-0">
            <h1 className="text-sm font-semibold leading-none" style={{ color: C.ink }}>
              Monitor de incidentes
            </h1>
            <p className="text-xs mt-0.5" style={{ color: C.muted }}>Vista pública</p>
          </div>

          {/* Selector de departamento */}
          <select
            value={selectedDept}
            onChange={(e) => setSelectedDept(e.target.value)}
            className="border rounded-xl px-3 py-2 text-sm bg-white focus:outline-none focus:ring-2 hidden sm:block"
            style={{ borderColor: C.border, color: C.ink, minWidth: 160 }}
            aria-label="Filtrar por departamento"
          >
            <option value="">Departamento (todos)</option>
            {DEPARTMENTS.map((d) => (
              <option key={d} value={d}>{d}</option>
            ))}
          </select>

          {/* Badge fuente + Última consulta */}
          {source === 'api' && (
            <span
              className="hidden sm:inline text-[11px] font-medium px-2 py-0.5 rounded-full border"
              style={{ background: C.greenLight, color: C.green, borderColor: C.greenBorder }}
            >
              En vivo
            </span>
          )}
          <div
            className="hidden md:flex items-center gap-1.5 rounded-full px-3 py-1.5"
            style={{ background: C.bg, border: `1px solid ${C.border}` }}
          >
            <svg width="11" height="11" viewBox="0 0 12 12" fill="none" aria-hidden="true">
              <circle cx="6" cy="6" r="5" stroke={C.muted} strokeWidth="1.5" />
              <path d="M6 3.5v2.5l1.8 1.8" stroke={C.muted} strokeWidth="1.5" strokeLinecap="round" />
            </svg>
            <span className="text-[11px]" style={{ color: C.muted }}>
              Última consulta: <strong style={{ color: C.ink }}>{LAST_QUERY}</strong>
            </span>
          </div>
        </div>
      </header>

      <main
        className="flex-1 max-w-7xl w-full mx-auto px-4 sm:px-6 py-5 space-y-5"
      >
        {/* Error de API */}
        {hasError && (
          <div
            role="alert"
            className="rounded-xl px-4 py-2.5 flex items-center gap-2 text-xs"
            style={{ background: '#FEF2F2', border: '1px solid #FECACA', color: '#991B1B' }}
          >
            <svg width="14" height="14" fill="none" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77 1.333.192 3 1.732 3z" />
            </svg>
            {loadError === IncidentApiError.NETWORK
              ? 'No se pudo conectar con el servicio de datos.'
              : 'El servicio de datos respondió con un error.'}
            <button onClick={reload} className="ml-2 font-semibold underline">Reintentar</button>
          </div>
        )}
        {/* Etiqueta de demo */}
        {selectedDept === 'Lambayeque' && source === 'demo' && !hasError && (
          <div className="flex items-center gap-2">
            <span
              className="text-xs font-medium px-2.5 py-1 rounded-full border"
              style={{ background: C.greenLight, color: C.green, borderColor: C.greenBorder }}
            >
              Datos de demostración · Lambayeque
            </span>
          </div>
        )}

        {/* Estado sin cobertura */}
        {noData ? (
          <div
            className="rounded-2xl p-8 text-center border"
            style={{ background: '#fff', borderColor: C.border }}
          >
            <p className="text-base font-semibold mb-2" style={{ color: C.ink }}>
              Sin datos disponibles para esta zona
            </p>
            <p className="text-sm mb-4" style={{ color: C.muted }}>
              {selectedDept} no tiene cobertura en el piloto actual.
              Trama está expandiendo su alcance a más departamentos.
            </p>
            <button
              onClick={() => setSelectedDept('Lambayeque')}
              className="text-sm font-semibold px-4 py-2 rounded-xl transition-colors"
              style={{ background: C.greenLight, color: C.green, border: `1px solid ${C.greenBorder}` }}
            >
              Ver piloto de Lambayeque
            </button>
          </div>
        ) : (
          <>
            {/* ── Tres indicadores ── */}
            <div className="grid grid-cols-3 gap-3 sm:gap-4">
              <StatCard
                label="Emergencias"
                sublabel={`${emergencias.length} incidente${emergencias.length !== 1 ? 's' : ''}`}
                count={emergencias.length}
                category="emergencia"
                onClick={() => setFilter(filter === 'emergencia' ? 'all' : 'emergencia')}
                active={filter === 'emergencia'}
              />
              <StatCard
                label="Avisos"
                sublabel={`${avisos.length} preventivo${avisos.length !== 1 ? 's' : ''}`}
                count={avisos.length}
                category="aviso"
                onClick={() => setFilter(filter === 'aviso' ? 'all' : 'aviso')}
                active={filter === 'aviso'}
              />
              <StatCard
                label="Aportes pendientes"
                sublabel={`${pendientes.length} sin corroborar`}
                count={pendientes.length}
                category="pendiente"
                onClick={() => setFilter(filter === 'pendiente' ? 'all' : 'pendiente')}
                active={filter === 'pendiente'}
              />
            </div>

            {/* Filtro activo */}
            {filter !== 'all' && (
              <div className="flex items-center gap-2">
                <span className="text-xs" style={{ color: C.muted }}>Mostrando:</span>
                <span className={`flex items-center gap-1.5 text-xs font-medium px-2.5 py-1 rounded-full border ${CATEGORY_BG[filter]}`}>
                  <CategorySymbol category={filter} size={10} />
                  {CATEGORY_LABEL[filter]}
                </span>
                <button
                  onClick={() => setFilter('all')}
                  className="text-xs font-medium underline-offset-2 hover:underline focus:outline-none"
                  style={{ color: C.green }}
                >
                  Quitar filtro
                </button>
              </div>
            )}

            {/* ── Mapa + lista ── */}
            <div className="flex flex-col lg:flex-row gap-4 lg:gap-5">
              {/* Mapa */}
              <div
                className="flex-1 rounded-2xl overflow-hidden border"
                style={{ minHeight: 360, height: 420, borderColor: C.border, boxShadow: '0 1px 4px rgba(0,0,0,0.06)' }}
              >
                <MapContainer
                  center={mapCenter}
                  zoom={mapZoom}
                  style={{ width: '100%', height: '100%' }}
                  zoomControl
                >
                  <TileLayer
                    url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
                    attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'
                  />
                  {displayed.filter((inc) => Number.isFinite(inc.lat) && Number.isFinite(inc.lng)).map((inc) => (
                    <CircleMarker
                      key={inc.id}
                      center={[inc.lat, inc.lng]}
                      radius={inc.category === 'emergencia' ? 14 : 10}
                      pathOptions={{
                        color: 'white', weight: 2,
                        fillColor: CATEGORY_COLOR[inc.category],
                        fillOpacity: 0.9,
                      }}
                      eventHandlers={{ click: () => onViewSheet(inc.id) }}
                    >
                      <Tooltip direction="top" offset={[0, -8]} opacity={0.95}>
                        <span style={{ fontSize: 12, fontWeight: 600, fontFamily: 'Inter, sans-serif' }}>
                          {inc.title}
                        </span>
                      </Tooltip>
                    </CircleMarker>
                  ))}
                </MapContainer>
              </div>

              {/* Lista */}
              <div
                className="lg:w-72 xl:w-80 flex flex-col gap-2 lg:max-h-[420px] lg:overflow-y-auto"
              >
                {displayed.length === 0 && (
                  <div
                    className="rounded-2xl border p-8 text-center flex-1"
                    style={{ background: '#fff', borderColor: C.border }}
                  >
                    <p className="text-sm" style={{ color: C.muted }}>Sin incidentes para este filtro.</p>
                  </div>
                )}
                {displayed.map((inc) => (
                  <div
                    key={inc.id}
                    className="rounded-2xl border p-4"
                    style={{ background: '#fff', borderColor: C.border }}
                  >
                    <div className="flex items-start gap-2 mb-2">
                      <span className="mt-0.5 flex-shrink-0">
                        <CategorySymbol category={inc.category} size={14} />
                      </span>
                      <div className="flex-1 min-w-0">
                        <p className="text-sm font-semibold leading-snug" style={{ color: C.ink }}>
                          {inc.title}
                        </p>
                        <p className="text-xs mt-0.5" style={{ color: C.muted }}>
                          {inc.district} · {formatDate(inc.eventDate)}
                        </p>
                      </div>
                    </div>
                    <div className="flex flex-wrap gap-1.5 mb-2.5">
                      <span className={`text-[11px] font-medium px-2 py-0.5 rounded-full border leading-none ${CATEGORY_BG[inc.category]}`}>
                        {CATEGORY_LABEL[inc.category]}
                      </span>
                      <span className={`text-[11px] font-medium px-2 py-0.5 rounded-full leading-none ${STATUS_COLOR[inc.status]}`}>
                        {STATUS_LABEL[inc.status]}
                      </span>
                    </div>
                    <p className="text-[11px] mb-3" style={{ color: C.muted }}>
                      {BACKING_LABEL[inc.backing]}
                    </p>
                    {inc.simulatedVerification && <div className="-mt-2 mb-3"><SimulatedBadge small /></div>}
              <div className="-mt-2 mb-3"><ProvenanceBadge incident={inc} small /></div>
                    <button
                      onClick={() => onViewSheet(inc.id)}
                      className="w-full text-xs font-semibold rounded-xl py-2 transition-colors focus:outline-none focus:ring-2 border"
                      style={{ color: C.green, borderColor: C.greenBorder, background: C.greenLight }}
                      onMouseOver={(e) => { e.currentTarget.style.background = '#C8E6E4'; }}
                      onMouseOut={(e) => { e.currentTarget.style.background = C.greenLight; }}
                    >
                      Ver evidencia →
                    </button>
                  </div>
                ))}
              </div>
            </div>

            {/* ── Resumen por categoría ── */}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              {[
                { items: emergencias, cat: 'emergencia' as IncidentCategory, label: 'Emergencias' },
                { items: avisos, cat: 'aviso' as IncidentCategory, label: 'Avisos preventivos' },
                { items: pendientes, cat: 'pendiente' as IncidentCategory, label: 'Aportes pendientes' },
              ].map(({ items, cat, label }) => (
                <div
                  key={cat}
                  className="rounded-2xl border p-4"
                  style={{ background: '#fff', borderColor: C.border }}
                >
                  <div className="flex items-center gap-2 mb-3">
                    <CategorySymbol category={cat} size={14} />
                    <h3 className="text-xs font-semibold uppercase tracking-wide" style={{ color: C.muted }}>
                      {label}
                    </h3>
                  </div>
                  {items.length === 0 ? (
                    <p className="text-xs" style={{ color: C.muted }}>Sin registros.</p>
                  ) : (
                    <ul className="space-y-2.5">
                      {items.map((inc) => (
                        <li key={inc.id}>
                          <button
                            onClick={() => onViewSheet(inc.id)}
                            className="w-full text-left group focus:outline-none"
                          >
                            <p className="text-xs font-medium leading-snug group-hover:underline" style={{ color: C.ink }}>
                              {inc.title}
                            </p>
                            <p className="text-[11px] mt-0.5" style={{ color: C.muted }}>
                              {inc.district} · {formatDate(inc.eventDate)}
                            </p>
                          </button>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              ))}
            </div>
          </>
        )}

        {/* ── Nota de demo (solo en modo demo local) ── */}
        {source === 'demo' && <div
          className="rounded-2xl px-4 py-3 text-xs flex gap-2 border"
          style={{ background: '#FFFBEB', borderColor: '#FDE68A', color: '#92400e' }}
        >
          <span className="flex-shrink-0 mt-0.5">⚠</span>
          <p>
            <span className="font-semibold">Datos de demostración · Lambayeque.</span>{' '}
            Saña corresponde al reporte COEN-INDECI n.º&nbsp;1222 del 7 de diciembre de 2026.
            Pimentel (aviso) y Jayanca (aporte pendiente) son ejemplos simulados.
            Fuera de Lambayeque: <em>sin datos disponibles para esta zona</em>.
            Última consulta a fuente oficial: <strong>{LAST_QUERY}</strong>.
          </p>
        </div>}

      </main>
    </div>
  );
}
