import { useState, useMemo, useEffect } from 'react';
import { MapContainer, TileLayer, CircleMarker, Popup, useMap } from 'react-leaflet';
import 'leaflet/dist/leaflet.css';
import {
  Incident,
  IncidentCategory,
  CATEGORY_LABEL,
  CATEGORY_COLOR,
  CATEGORY_BG,
  STATUS_LABEL,
  BACKING_LABEL,
  formatDate,
} from '../data/demoData';
import { useIncidents, IncidentApiError, API_CONFIGURED } from '../data/incidentsApi';
import { DEV_DEMO, demoCoveredDepartments } from '../data/devDemo';
import { getSession } from '../data/session';
import { WRITES_AVAILABLE } from '../data/contributions';
import SessionModal from '../components/SessionModal';
import ReportFlow from '../components/ReportFlow';
import SimulatedBadge from '../components/SimulatedBadge';
import ProvenanceBadge from '../components/ProvenanceBadge';
import ProvenanceToggles from '../components/ProvenanceToggles';
import ContextPanel from '../components/ContextPanel';

// ─── Colores de marca ─────────────────────────────────────────────────────────
const C = {
  bg: '#F5F7F3', ink: '#102F42', green: '#00685F', greenHover: '#00534C',
  greenLight: '#E6F2F1', greenBorder: '#B2D8D5', muted: '#5A7384', border: '#D6DDE2',
};

type Filter = 'all' | 'emergencia' | 'aviso' | 'pendiente';

interface Props {
  onSelectIncident: (id: string) => void;
  onOpenMonitor: (filter?: IncidentCategory) => void;
  initialFilter?: IncidentCategory | 'all';
}

// Centro Perú: zoom 6 muestra todo el país.
// Los marcadores de Lambayeque están en ~-6.7,-79.8 → visibles en zoom 6.
const PERU_CENTER: [number, number] = [-9.19, -75.0];
const PERU_ZOOM = 6;

// Departamentos del Perú
const DEPARTMENTS = [
  'Amazonas','Áncash','Apurímac','Arequipa','Ayacucho','Cajamarca',
  'Callao','Cusco','Huancavelica','Huánuco','Ica','Junín',
  'La Libertad','Lambayeque','Lima','Loreto','Madre de Dios',
  'Moquegua','Pasco','Piura','Puno','San Martín','Tacna','Tumbes','Ucayali',
];
// Solo para rotular el selector en modo demo; con API la cobertura sale de la respuesta.
const DEMO_COVERED_DEPTS = new Set(['Lambayeque']);

// Vuela a coordenadas al seleccionar departamento
function FlyTo({ lat, lng, zoom }: { lat: number; lng: number; zoom: number }) {
  const map = useMap();
  map.flyTo([lat, lng], zoom, { duration: 1.1 });
  return null;
}

const DEPT_COORDS: Record<string, { lat: number; lng: number; zoom: number }> = {
  Lambayeque: { lat: -6.7,  lng: -79.85, zoom: 9 },
  Lima:       { lat: -12.0, lng: -77.0,  zoom: 10 },
  Piura:      { lat: -5.2,  lng: -80.6,  zoom: 9 },
  'La Libertad': { lat: -8.1, lng: -78.5, zoom: 9 },
  Cajamarca:  { lat: -7.16, lng: -78.5,  zoom: 9 },
  Áncash:     { lat: -9.5,  lng: -77.5,  zoom: 9 },
};

// ─── Símbolo por categoría ────────────────────────────────────────────────────
function CategorySymbol({ category, size = 14 }: { category: IncidentCategory; size?: number }) {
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

export default function PublicMap({ onSelectIncident, onOpenMonitor, initialFilter }: Props) {
  const [filter, setFilter] = useState<Filter>(
    initialFilter && initialFilter !== 'all' ? initialFilter : 'all'
  );
  const [search, setSearch] = useState('');
  const [selectedDept, setSelectedDept] = useState('');
  const [flyTarget, setFlyTarget] = useState<{ lat: number; lng: number; zoom: number } | null>(null);
  const [selected, setSelected] = useState<Incident | null>(null);
  // Flujo de alta: 'session' pide sesión; 'report' abre la cámara y el formulario.
  const [flow, setFlow] = useState<null | 'profile' | 'session' | 'report'>(null);

  function startReport() {
    setFlow(WRITES_AVAILABLE && getSession() ? 'report' : 'session');
  }

  // Alta aprobada: se selecciona cuando aparece en la lista recargada
  const [pendingSelect, setPendingSelect] = useState<string | null>(null);
  function onIncidentApproved(incidentId: string) {
    setFlow(null);
    setSelectedDept('');
    setFilter('all');
    setSearch('');
    setPendingSelect(incidentId);
  }

  // ── Carga de datos: una sola capa (API si hay VITE_API_URL; si no, demo) ──
  const { incidents, loading, error: loadError, source, reload } = useIncidents(selectedDept || undefined);

  // Zona sin cobertura: la consulta por departamento terminó sin error y no trae registros.
  const hasError = loadError !== IncidentApiError.NONE;

  useEffect(() => {
    if (!pendingSelect) return;
    const inc = incidents.find((i) => i.id === pendingSelect);
    if (!inc) return;
    setPendingSelect(null);
    setSelected(inc);
    if (Number.isFinite(inc.lat) && Number.isFinite(inc.lng)) setFlyTarget({ lat: inc.lat, lng: inc.lng, zoom: 11 });
  }, [incidents, pendingSelect]);
  const noDataForDept = selectedDept !== '' && !loading && !hasError && incidents.length === 0;

  const filtered = useMemo(() => {
    return incidents.filter((inc) => {
      if (filter !== 'all' && inc.category !== filter) return false;
      if (search) {
        const q = search.toLowerCase();
        return (
          inc.district.toLowerCase().includes(q) ||
          inc.title.toLowerCase().includes(q) ||
          inc.province.toLowerCase().includes(q)
        );
      }
      return true;
    });
  }, [incidents, filter, search]);

  function handleDeptChange(e: React.ChangeEvent<HTMLSelectElement>) {
    const dept = e.target.value;
    setSelectedDept(dept);
    if (dept && DEPT_COORDS[dept]) {
      setFlyTarget(DEPT_COORDS[dept]);
    } else if (!dept) {
      setFlyTarget({ lat: PERU_CENTER[0], lng: PERU_CENTER[1], zoom: PERU_ZOOM });
    }
  }

  return (
    <div
      className="flex flex-col h-screen"
      style={{ background: C.bg, fontFamily: "'Inter', system-ui, sans-serif" }}
    >
      {/* ── Header ── */}
      <header
        className="flex-shrink-0 px-4 py-2.5 flex items-center gap-3 z-10"
        style={{ background: '#fff', borderBottom: `1px solid ${C.border}` }}
      >
        <img src="/brand/trama-logo.png" alt="Trama" style={{ height: 28, width: 'auto' }} />
        <div className="h-5 w-px" style={{ background: C.border }} aria-hidden="true" />
        <span className="text-sm font-medium hidden sm:inline" style={{ color: C.muted }}>
          Mapa público
        </span>

        <div className="ml-auto flex items-center gap-2">
          <ProvenanceToggles />
          <ContextPanel />
          {/* Badge fuente de datos */}
          {source === 'api' && (
            <span
              className="hidden sm:inline text-[11px] font-medium px-2 py-0.5 rounded-full border"
              style={{ background: C.greenLight, color: C.green, borderColor: C.greenBorder }}
            >
              Datos de la API
            </span>
          )}
          {source === 'demo' && (
            <span
              className="hidden sm:inline text-[11px] font-medium px-2 py-0.5 rounded-full border"
              style={{ background: '#FFF7ED', color: '#92400e', borderColor: '#FDE68A' }}
            >
              Demo local
            </span>
          )}
          <button
            onClick={() => onOpenMonitor('aviso')}
            className="flex items-center gap-1.5 text-xs font-semibold rounded-full px-3 py-1.5 transition-colors focus:outline-none"
            style={{ background: '#FEF3C7', color: '#92400e', border: '1px solid #FDE68A' }}
            onMouseOver={(e) => { e.currentTarget.style.background = '#FDE68A'; }}
            onMouseOut={(e) => { e.currentTarget.style.background = '#FEF3C7'; }}
          >
            <svg width="11" height="11" viewBox="0 0 12 12" fill="none" aria-hidden="true">
              <circle cx="6" cy="6" r="5" fill="#d97706" />
            </svg>
            Alertas
          </button>
          <button
            onClick={() => setFlow('profile')}
            className="flex items-center gap-1.5 text-xs font-semibold rounded-full px-3 py-1.5 border transition-colors focus:outline-none focus:ring-2"
            style={{ background: '#fff', color: C.ink, borderColor: C.border }}
          >
            <svg width="12" height="12" fill="none" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24" aria-hidden="true">
              <path strokeLinecap="round" strokeLinejoin="round" d="M16 7a4 4 0 11-8 0 4 4 0 018 0zM12 14a7 7 0 00-7 7h14a7 7 0 00-7-7z" />
            </svg>
            Perfil
          </button>
        </div>
      </header>

      {/* ── Barra de controles ── */}
      <div
        className="flex-shrink-0 px-4 py-2 flex flex-wrap gap-2 items-center z-10"
        style={{ background: '#fff', borderBottom: `1px solid ${C.border}` }}
      >
        {/* Selector departamento */}
        <select
          value={selectedDept}
          onChange={handleDeptChange}
          className="border rounded-xl px-3 py-2 text-sm bg-white focus:outline-none focus:ring-2"
          style={{ borderColor: C.border, minWidth: 160, color: C.ink }}
          aria-label="Filtrar por departamento"
        >
          <option value="">Todo el Perú</option>
          {DEPARTMENTS.map((d) => (
            <option key={d} value={d}>{d}{!API_CONFIGURED && !(DEV_DEMO ? demoCoveredDepartments() : DEMO_COVERED_DEPTS).has(d) ? ' (sin datos)' : ''}</option>
          ))}
        </select>

        {/* Búsqueda */}
        <input
          type="search"
          placeholder="Buscar incidente…"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          className="border rounded-xl px-3 py-2 text-sm bg-white focus:outline-none focus:ring-2"
          style={{ borderColor: C.border, width: 150, color: C.ink }}
        />

        {/* Filtros */}
        <div className="flex gap-1" role="group" aria-label="Filtrar por tipo">
          {(['all', 'emergencia', 'aviso', 'pendiente'] as Filter[]).map((f) => (
            <button
              key={f}
              onClick={() => setFilter(f)}
              className="flex items-center gap-1 px-2.5 py-1.5 rounded-full text-xs font-medium border transition-all focus:outline-none"
              style={
                filter === f
                  ? { background: C.green, color: '#fff', borderColor: C.green }
                  : { background: '#fff', color: C.muted, borderColor: C.border }
              }
              aria-pressed={filter === f}
            >
              {f === 'all' ? 'Todos' : (
                <><CategorySymbol category={f as IncidentCategory} size={10} />{CATEGORY_LABEL[f as IncidentCategory]}</>
              )}
            </button>
          ))}
        </div>

        <span className="text-xs ml-auto tabular-nums" style={{ color: C.muted }}>
          {loading ? 'Cargando…' : noDataForDept ? '—' : `${filtered.length} resultado${filtered.length !== 1 ? 's' : ''}`}
        </span>
      </div>

      {/* ── Error de API ── */}
      {hasError && (
        <div
          className="flex-shrink-0 px-4 py-2 flex items-center gap-2 text-xs"
          style={{ background: '#FEF2F2', borderBottom: '1px solid #FECACA', color: '#991B1B' }}
        >
          <svg width="14" height="14" fill="none" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77 1.333.192 3 1.732 3z" />
          </svg>
          <span role="alert">
            {loadError === IncidentApiError.NETWORK
              ? 'No se pudo conectar con el servicio de datos.'
              : 'El servicio de datos respondió con un error.'}
          </span>
          <button onClick={reload} className="ml-2 font-semibold underline">Reintentar</button>
        </div>
      )}

      {/* ── Mapa + panel lateral ── */}
      <div className="flex flex-1 overflow-hidden relative">
        <div className="flex-1 relative z-0">
          <MapContainer
            center={PERU_CENTER}
            zoom={PERU_ZOOM}
            style={{ width: '100%', height: '100%' }}
            zoomControl
          >
            <TileLayer
              url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
              attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'
            />
            {flyTarget && <FlyTo lat={flyTarget.lat} lng={flyTarget.lng} zoom={flyTarget.zoom} />}

            {/* Marcadores siempre renderizados — visibles al hacer zoom */}
            {/* Sin coordenadas (aviso, nombre de lugar) no hay marcador: se ve en la lista. */}
            {!noDataForDept && filtered.filter((inc) => Number.isFinite(inc.lat) && Number.isFinite(inc.lng)).map((inc) => (
              <CircleMarker
                key={inc.id}
                center={[inc.lat, inc.lng]}
                radius={inc.category === 'emergencia' ? 14 : 10}
                pathOptions={{
                  color: 'white', weight: 2,
                  fillColor: CATEGORY_COLOR[inc.category],
                  fillOpacity: 0.9,
                }}
                eventHandlers={{ click: () => setSelected(inc) }}
              >
                <Popup>
                  <div style={{ minWidth: 200, padding: '4px 2px', fontFamily: 'Inter, sans-serif' }}>
                    <span style={{
                      fontSize: 10, fontWeight: 600,
                      padding: '2px 7px', borderRadius: 20, display: 'inline-block', marginBottom: 6,
                      background: inc.category === 'emergencia' ? '#fee2e2' : inc.category === 'aviso' ? '#fef3c7' : '#f3f4f6',
                      color: inc.category === 'emergencia' ? '#991b1b' : inc.category === 'aviso' ? '#92400e' : '#374151',
                    }}>
                      {CATEGORY_LABEL[inc.category]}
                    </span>
                    <p style={{ fontWeight: 600, fontSize: 13, color: C.ink, margin: '0 0 3px' }}>{inc.title}</p>
                    <p style={{ fontSize: 11, color: C.muted, margin: '0 0 10px' }}>
                      {inc.district} · {formatDate(inc.eventDate)}
                    </p>
                    <button
                      onClick={() => onSelectIncident(inc.id)}
                      style={{ width: '100%', background: C.green, color: 'white', fontSize: 12, fontWeight: 600, padding: '7px 12px', borderRadius: 8, border: 'none', cursor: 'pointer' }}
                    >
                      Ver detalle →
                    </button>
                  </div>
                </Popup>
              </CircleMarker>
            ))}
          </MapContainer>

          {/* Loading spinner sobre el mapa */}
          {loading && (
            <div className="absolute inset-0 flex items-center justify-center z-[400] pointer-events-none">
              <div
                className="rounded-2xl px-5 py-3 text-sm font-medium shadow-lg pointer-events-auto"
                style={{ background: 'rgba(255,255,255,0.95)', color: C.ink, border: `1px solid ${C.border}` }}
              >
                Cargando incidentes…
              </div>
            </div>
          )}

          {/* Sin datos para departamento */}
          {noDataForDept && !loading && (
            <div className="absolute inset-0 flex items-center justify-center z-[400] pointer-events-none">
              <div
                className="rounded-2xl px-6 py-4 text-center shadow-lg max-w-xs pointer-events-auto"
                style={{ background: 'rgba(255,255,255,0.95)', border: `1px solid ${C.border}` }}
              >
                <p className="text-sm font-semibold mb-1" style={{ color: C.ink }}>
                  Sin datos disponibles para esta zona
                </p>
                <p className="text-xs mb-3" style={{ color: C.muted }}>
                  {selectedDept} no tiene cobertura en el piloto actual.
                </p>
                <button
                  onClick={() => { setSelectedDept(''); setFlyTarget({ lat: PERU_CENTER[0], lng: PERU_CENTER[1], zoom: PERU_ZOOM }); }}
                  className="text-xs font-semibold px-3 py-1.5 rounded-lg"
                  style={{ background: C.greenLight, color: C.green, border: `1px solid ${C.greenBorder}` }}
                >
                  Ver todo el Perú
                </button>
              </div>
            </div>
          )}

          {/* Sin resultados de búsqueda (diferente de sin cobertura) */}
          {!noDataForDept && !loading && filtered.length === 0 && incidents.length > 0 && (
            <div className="absolute top-4 left-1/2 -translate-x-1/2 z-[400] pointer-events-none">
              <div
                className="rounded-xl px-4 py-2 text-xs shadow pointer-events-auto"
                style={{ background: 'rgba(255,255,255,0.95)', color: C.muted, border: `1px solid ${C.border}` }}
              >
                Sin incidentes que coincidan con la búsqueda
              </div>
            </div>
          )}

          {/* Agregar incidente */}
          <button
            onClick={startReport}
            className="absolute bottom-6 right-4 z-[500] flex items-center gap-2 text-white text-sm font-semibold px-4 py-3 rounded-2xl shadow-lg transition-colors focus:outline-none focus:ring-2 focus:ring-offset-2"
            style={{ background: C.green }}
            onMouseOver={(e) => { e.currentTarget.style.background = C.greenHover; }}
            onMouseOut={(e) => { e.currentTarget.style.background = C.green; }}
          >
            <svg width="16" height="16" fill="none" stroke="currentColor" strokeWidth="2.5" viewBox="0 0 24 24" aria-hidden="true">
              <path strokeLinecap="round" strokeLinejoin="round" d="M12 4v16m8-8H4" />
            </svg>
            Agregar incidente
          </button>

          {/* Leyenda flotante */}
          <div
            className="absolute bottom-4 left-4 rounded-xl border shadow-md p-3 z-[500] text-xs space-y-1.5"
            style={{ background: 'rgba(255,255,255,0.95)', borderColor: C.border }}
          >
            <p className="font-semibold mb-1.5 uppercase tracking-wide text-[10px]" style={{ color: C.muted }}>Leyenda</p>
            {(['emergencia', 'aviso', 'pendiente'] as IncidentCategory[]).map((cat) => (
              <div key={cat} className="flex items-center gap-2">
                <CategorySymbol category={cat} size={12} />
                <span style={{ color: C.ink }}>{CATEGORY_LABEL[cat]}</span>
              </div>
            ))}
            <p className="text-[9px] pt-1.5 border-t mt-1" style={{ color: C.muted, borderColor: C.border }}>
              © OpenStreetMap contributors
            </p>
          </div>
        </div>

        {/* Panel lateral escritorio */}
        <div
          className="hidden lg:flex flex-col w-72 xl:w-80 overflow-y-auto"
          style={{ borderLeft: `1px solid ${C.border}`, background: '#fff' }}
        >
          <div
            className="px-4 py-3 flex items-center justify-between"
            style={{ borderBottom: `1px solid ${C.border}` }}
          >
            <h2 className="text-xs font-semibold uppercase tracking-wide" style={{ color: C.muted }}>
              Incidentes recientes
            </h2>
            <span className="text-xs tabular-nums" style={{ color: C.muted }}>{filtered.length}</span>
          </div>

          {selected ? (
            <IncidentCard
              incident={selected}
              onViewDetail={() => onSelectIncident(selected.id)}
              onClose={() => setSelected(null)}
            />
          ) : noDataForDept ? (
            <div className="px-4 py-8 text-center">
              <p className="text-sm" style={{ color: C.muted }}>Sin datos para {selectedDept}.</p>
            </div>
          ) : (
            <div className="divide-y" style={{ borderColor: C.border }}>
              {filtered.map((inc) => (
                <button
                  key={inc.id}
                  onClick={() => setSelected(inc)}
                  className="w-full text-left px-4 py-3 transition-colors focus:outline-none"
                  style={{ background: 'transparent' }}
                  onMouseOver={(e) => { e.currentTarget.style.background = C.bg; }}
                  onMouseOut={(e) => { e.currentTarget.style.background = 'transparent'; }}
                >
                  <div className="flex items-start gap-2.5">
                    <span className="mt-0.5 flex-shrink-0"><CategorySymbol category={inc.category} size={13} /></span>
                    <div className="flex-1 min-w-0">
                      <p className="text-sm font-medium truncate leading-snug" style={{ color: C.ink }}>{inc.title}</p>
                      <p className="text-xs mt-0.5" style={{ color: C.muted }}>{inc.district} · {formatDate(inc.eventDate)}</p>
                      <div className="flex items-center gap-1.5 mt-1.5 flex-wrap">
                        <span className={`text-[10px] font-medium px-1.5 py-0.5 rounded-full border leading-none ${CATEGORY_BG[inc.category]}`}>
                          {CATEGORY_LABEL[inc.category]}
                        </span>
                        <span className="text-[10px] leading-none" style={{ color: C.muted }}>
                          {BACKING_LABEL[inc.backing]}
                        </span>
                        {inc.simulatedVerification && <SimulatedBadge small />}
                  <ProvenanceBadge incident={inc} small />
                      </div>
                    </div>
                  </div>
                </button>
              ))}
              {filtered.length === 0 && !loading && (
                <p className="px-4 py-8 text-sm text-center" style={{ color: C.muted }}>Sin resultados.</p>
              )}
            </div>
          )}
        </div>
      </div>

      {/* Perfil y sesión */}
      {flow === 'profile' && <SessionModal onClose={() => setFlow(null)} />}
      {flow === 'session' && (
        <SessionModal
          purpose="Para agregar un incidente inicia sesión. Tomarás una foto desde Trama."
          onClose={() => setFlow(null)}
          onSignedIn={() => setFlow('report')}
        />
      )}
      {flow === 'report' && <ReportFlow onClose={() => setFlow(null)} onApproved={onIncidentApproved} />}

      {/* Bottom-sheet móvil */}
      {selected && (
        <div
          className="lg:hidden fixed bottom-0 left-0 right-0 z-[1000] rounded-t-2xl shadow-2xl max-h-[70vh] overflow-y-auto"
          style={{ background: '#fff', borderTop: `1px solid ${C.border}` }}
        >
          <div className="flex justify-center pt-2.5 pb-1">
            <div className="w-8 h-1 rounded-full bg-gray-200" />
          </div>
          <IncidentCard
            incident={selected}
            onViewDetail={() => onSelectIncident(selected.id)}
            onClose={() => setSelected(null)}
          />
        </div>
      )}
    </div>
  );
}

function IncidentCard({ incident, onViewDetail, onClose }: {
  incident: Incident; onViewDetail: () => void; onClose: () => void;
}) {
  return (
    <div className="p-4">
      <div className="flex items-start justify-between mb-3">
        <div className="flex items-center gap-2 flex-1 min-w-0">
          <CategorySymbol category={incident.category} size={16} />
          <h3 className="text-sm font-semibold truncate leading-snug" style={{ color: C.ink }}>{incident.title}</h3>
        </div>
        <button onClick={onClose} className="ml-2 flex-shrink-0 p-1 rounded focus:outline-none" style={{ color: C.muted }} aria-label="Cerrar">
          <svg width="16" height="16" fill="none" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" d="M6 18L18 6M6 6l12 12" />
          </svg>
        </button>
      </div>
      <div className="space-y-1 text-xs mb-3" style={{ color: C.muted }}>
        <div className="flex items-center gap-1.5">
          <svg width="11" height="11" fill="none" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" d="M17.657 16.657L13.414 20.9a1.998 1.998 0 01-2.827 0l-4.244-4.243a8 8 0 1111.314 0z" />
            <path strokeLinecap="round" strokeLinejoin="round" d="M15 11a3 3 0 11-6 0 3 3 0 016 0z" />
          </svg>
          <span className="truncate">{incident.locationLabel}</span>
        </div>
        <div className="flex items-center gap-1.5">
          <svg width="11" height="11" fill="none" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" d="M8 7V3m8 4V3m-9 8h10M5 21h14a2 2 0 002-2V7a2 2 0 00-2-2H5a2 2 0 00-2 2v12a2 2 0 002 2z" />
          </svg>
          <span>{formatDate(incident.eventDate)}</span>
        </div>
      </div>
      <div className="flex flex-wrap gap-1.5 mb-3">
        <span className={`text-[11px] font-medium px-2 py-0.5 rounded-full border leading-none ${CATEGORY_BG[incident.category]}`}>
          {CATEGORY_LABEL[incident.category]}
        </span>
        <span className="text-[11px] px-2 py-0.5 rounded-full leading-none bg-gray-100 text-gray-600">
          {STATUS_LABEL[incident.status]}
        </span>
        <span className="text-[11px] px-2 py-0.5 rounded-full leading-none bg-gray-100 text-gray-600">
          {BACKING_LABEL[incident.backing]}
        </span>
        {incident.simulatedVerification && <SimulatedBadge />}
                <ProvenanceBadge incident={incident} />
      </div>
      <p className="text-xs mb-4 leading-relaxed line-clamp-3" style={{ color: C.muted }}>{incident.summary}</p>
      <button
        onClick={onViewDetail}
        className="w-full text-white text-sm font-semibold py-2.5 rounded-xl transition-colors focus:outline-none focus:ring-2"
        style={{ background: C.green }}
        onMouseOver={(e) => { e.currentTarget.style.background = C.greenHover; }}
        onMouseOut={(e) => { e.currentTarget.style.background = C.green; }}
      >
        Ver detalle
      </button>
    </div>
  );
}
