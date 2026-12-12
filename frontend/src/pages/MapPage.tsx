import { useState, useEffect, useMemo } from 'react';
import { ChevronRight, Navigation, X, TriangleAlert, ExternalLink, Pencil, Globe, MapPin, List } from 'lucide-react';
import { Card } from '../components/Card';
import { Badge } from '../components/Badge';
import { PriorityBadge } from '../components/PriorityBadge';
import { MapView, PERU_VIEW, LAMBAYEQUE_VIEW } from '../components/MapView';
import { useLiveAlerts } from '../lib/liveFeeds';
import { useScope, setScope, alertInScope, incidentInScope } from '../hooks/useScope';
import { ZoneFilter } from '../components/ZoneSelect';
import { MapLegend } from '../components/MapShell';
import { LiveAlertList } from '../components/LiveAlertsPanel';
import { useZoneFilter, useZones, zoneView } from '../lib/zones';
import { ReportRow } from '../components/ReportRow';
import { isOnMap, reportState, STATE_LABEL } from '../lib/reportState';
import { focusReport, useFocusReport } from '../lib/focus';
import { useSession, isAdminRole } from '../lib/session';
import { PlaceSearch } from '../components/PlaceSearch';
import { useSearch, matchAlert, matchIncident, searchView, isSearching } from '../hooks/useSearch';
import { navigate } from '../router';
import { IncidentCategory, IncidentSummary, PublicReport, LiveAlert, CATEGORY_LABELS, TYPE_LABELS, LIVE_KIND_LABELS, LIVE_SEVERITY_LABELS } from '../types';
import { incidentPriority, reportPriority, timeAgo, distanceMeters } from '../lib/priority';

type Filter = 'all' | IncidentCategory | 'live';
const FILTERS: { id: Filter; label: string }[] = [
  { id: 'all', label: 'Todos' },
  { id: 'emergencia', label: 'Emergencias' },
  { id: 'aviso', label: 'Avisos' },
  { id: 'pendiente', label: 'Pendientes' },
  { id: 'live', label: 'En vivo' },
];

interface Props {
  incidents: IncidentSummary[];
  reports: PublicReport[];
  error: string | null;
  onOpen: (i: IncidentSummary) => void;
}

/** Mapa del celular: buscador, filtros, aviso cercano y tarjeta inferior. */
export default function MapPage({ incidents, reports, error, onOpen }: Props) {
  const [filter, setFilter] = useState<Filter>('all');
  const [selected, setSelected] = useState<IncidentSummary | null>(null);
  // El reporte elegido se busca en la lista vigente: si una autoridad lo confirma, la tarjeta cambia sola.
  const [selRepAt, setSelRepAt] = useState<string | null>(null);
  const selectedReport = useMemo(() => (selRepAt ? reports.find(r => r.createdAt === selRepAt) ?? null : null), [reports, selRepAt]);
  const setSelectedReport = (r: PublicReport | null) => setSelRepAt(r?.createdAt ?? null);
  const [pos, setPos] = useState<[number, number] | null>(null);
  const [selAlert, setSelAlert] = useState<LiveAlert | null>(null);
  const [listOpen, setListOpen] = useState(false);
  const scope = useScope();
  const search = useSearch();
  const live = useLiveAlerts();
  const isAdmin = isAdminRole(useSession()?.role);
  const zone = useZoneFilter();
  const zones = useZones();
  const view = searchView(search) ?? zoneView(zones, zone) ?? (scope === 'peru' ? PERU_VIEW : LAMBAYEQUE_VIEW);
  const alerts = useMemo(() => (filter === 'all' || filter === 'live' ? live.items.filter(a => alertInScope(a, scope) && matchAlert(a, search)) : []), [live.items, scope, filter, search]);
  const editAlert = isAdmin ? (a: LiveAlert) => navigate(`/autoridades/alertas?alerta=${encodeURIComponent(a.id)}`) : undefined;

  useEffect(() => {
    navigator.geolocation?.getCurrentPosition(p => setPos([p.coords.latitude, p.coords.longitude]), () => setPos(null), { timeout: 6000 });
  }, []);

  const shown = useMemo(() => incidents.filter(i =>
    filter !== 'live' && incidentInScope(i, scope) && matchIncident(i, search) && (filter === 'all' || i.category === filter)), [incidents, filter, scope, search]);
  const shownReports = useMemo(() => (filter === 'all' || filter === 'pendiente' ? reports.filter(isOnMap) : []), [reports, filter]);
  // «Ver en mapa» desde el perfil
  const wanted = useFocusReport();
  useEffect(() => {
    if (!wanted) return;
    setFilter('all'); setSelRepAt(wanted.createdAt); setSelected(null); setSelAlert(null);
    focusReport(null);
  }, [wanted]);

  const nearby = pos ? shown.find(i => i.category === 'emergencia' && i.lat !== null && i.lng !== null && distanceMeters(pos[0], pos[1], i.lat, i.lng) < 3000) : undefined;
  const noMatch = isSearching(search) && shown.length === 0 && alerts.length === 0;

  return (
    <div className="relative h-[100dvh] w-full overflow-hidden">
      <div className="absolute inset-0 isolate">
        <MapView incidents={shown} reports={shownReports} alerts={alerts} selectedId={selected?.incidentId} selectedAlertId={selAlert?.id} selectedReportAt={selRepAt}
          view={view} center={view.center} zoom={view.zoom} onOpenIncident={onOpen} onEditAlert={editAlert}
          onSelect={i => { setSelected(i); setSelectedReport(null); setSelAlert(null); }} onSelectReport={r => { setSelectedReport(r); setSelected(null); setSelAlert(null); }}
          onSelectAlert={a => { setSelAlert(a); setSelected(null); setSelectedReport(null); }}
          flyTo={selected && selected.lat !== null && selected.lng !== null ? [selected.lat, selected.lng]
            : selectedReport && selectedReport.lat !== null && selectedReport.lng !== null ? [selectedReport.lat, selectedReport.lng] : undefined} />
      </div>

      <div className="absolute top-0 inset-x-0 z-map-ui px-3 pt-3 flex flex-col gap-2 pointer-events-none">
        <PlaceSearch className="pointer-events-auto" />
        <div className="flex gap-2 overflow-x-auto no-scrollbar pointer-events-auto" role="group" aria-label="Alcance">
          {([['peru', 'Todo el Perú', Globe], ['lambayeque', 'Chiclayo', MapPin]] as const).map(([id, label, Icon]) => (
            <button key={id} onClick={() => setScope(id)} aria-pressed={scope === id}
              className={`inline-flex items-center gap-1.5 px-4 rounded-full text-xs font-semibold whitespace-nowrap border min-h-touch transition-colors duration-fast ${scope === id ? 'bg-primary text-primary-fg border-primary' : 'bg-card text-text border-border'}`}>
              <Icon size={13} aria-hidden="true" />{label}
            </button>
          ))}
        </div>
        <div className="pointer-events-auto max-w-md"><ZoneFilter className="shadow-card" /></div>
        <div className="flex gap-2 overflow-x-auto no-scrollbar pointer-events-auto" role="group" aria-label="Filtrar por tipo">
          {FILTERS.map(f => {
            const on = filter === f.id;
            return (
              <button key={f.id} onClick={() => setFilter(f.id)} aria-pressed={on}
                className={`px-4 rounded-full text-xs font-medium whitespace-nowrap border min-h-touch transition-colors duration-fast ${on ? 'bg-primary text-primary-fg border-primary' : 'bg-card text-text border-border'}`}>
                {f.label}
              </button>
            );
          })}
        </div>
        {error && (
          <p role="alert" className="pointer-events-auto rounded-card px-3 py-2 text-xs bg-high-bg text-high-fg border border-high">
            No se pudieron cargar los incidentes: {error}
          </p>
        )}
        {noMatch && <p className="pointer-events-auto rounded-card px-3 py-2 text-xs bg-card text-text border border-border">Sin coincidencias para “{search.text}”. Puede que la zona no tenga datos todavía.</p>}
        {nearby && !selected && (
          <button onClick={() => setSelected(nearby)} className="flex items-start gap-2 rounded-card px-3 py-2 shadow-card text-left pointer-events-auto border border-high bg-high-bg min-h-touch">
            <Navigation size={16} className="mt-0.5 shrink-0 text-high-fg" aria-hidden="true" />
            <span className="min-w-0 text-high-fg">
              <span className="block text-xs font-semibold">Emergencia registrada cerca</span>
              <span className="block text-xs truncate">{nearby.title} · {timeAgo(nearby.eventDate)}</span>
            </span>
          </button>
        )}
      </div>

      {!selected && !selAlert && !selectedReport && (
        <>
          <MapLegend defaultOpen={false} className="left-3 bottom-24" />
          <button onClick={() => setListOpen(true)} aria-haspopup="dialog"
            className="absolute z-map-ui right-16 bottom-24 inline-flex items-center gap-2 min-h-touch px-4 rounded-full border border-border bg-card text-text text-xs font-semibold shadow-card">
            <List size={14} aria-hidden="true" />Lista ({shown.length + alerts.length + shownReports.length})
          </button>
        </>
      )}
      {listOpen && (
        <div role="dialog" aria-label="Lista de incidentes y alertas" className="absolute inset-x-0 bottom-0 z-nav max-h-[70dvh] overflow-y-auto rounded-t-xl2 border-t border-border bg-card shadow-card-hover pb-24">
          <div className="sticky top-0 bg-card flex items-center justify-between px-4 pt-3 pb-2 border-b border-border">
            <h2 className="text-sm font-semibold text-text">Incidentes y alertas</h2>
            <button onClick={() => setListOpen(false)} aria-label="Cerrar lista" className="min-h-touch min-w-touch flex items-center justify-center text-text-soft -mr-2"><X size={16} /></button>
          </div>
          <div className="p-3 grid gap-2">
            {shown.length === 0 && alerts.length === 0 && <p className="text-xs text-text-soft">Sin resultados con estos filtros.</p>}
            {shown.map(i => (
              <Card key={i.incidentId} onClick={() => { setSelected(i); setSelectedReport(null); setSelAlert(null); setListOpen(false); }} padding="sm" className="shadow-none" accent={incidentPriority(i)}>
                <p className="text-sm font-semibold truncate text-text">{i.title}</p>
                <p className="text-xs truncate text-text-soft">{i.locationLabel ?? i.district} · {timeAgo(i.eventDate)}</p>
                <div className="mt-1"><PriorityBadge priority={incidentPriority(i)} label={CATEGORY_LABELS[i.category]} /></div>
              </Card>
            ))}
            {shownReports.length > 0 && <h3 className="text-xs font-semibold text-text-soft mt-1">Reportes vecinales ({shownReports.length})</h3>}
            {shownReports.map((r, n) => <ReportRow key={r.createdAt ?? n} r={r} onClick={() => { setSelRepAt(r.createdAt); setSelected(null); setSelAlert(null); setListOpen(false); }} />)}
            {alerts.length > 0 && <h3 className="text-xs font-semibold text-text-soft mt-1">Alertas en vivo ({alerts.length})</h3>}
            {alerts.length > 0 && <LiveAlertList alerts={alerts} selectedId={selAlert?.id ?? null} onSelect={a => { setSelAlert(a); setSelected(null); setSelectedReport(null); setListOpen(false); }} onEdit={editAlert} loading={live.loading} />}
          </div>
        </div>
      )}

      {selected && (
        <div className="absolute inset-x-3 z-map-ui bottom-24">
          <Card className="shadow-card-hover">
            <div className="flex items-start justify-between gap-2 mb-2">
              <div className="min-w-0">
                <p className="text-sm font-semibold truncate text-text">{selected.title}</p>
                <p className="text-xs text-text-soft">{selected.locationLabel ?? selected.district} · {timeAgo(selected.eventDate)}</p>
              </div>
              <button onClick={() => setSelected(null)} aria-label="Cerrar tarjeta" className="min-h-touch min-w-touch flex items-center justify-center text-text-soft -mt-2 -mr-2"><X size={16} /></button>
            </div>
            <div className="flex flex-wrap gap-1 mb-2">
              <PriorityBadge priority={incidentPriority(selected)} label={CATEGORY_LABELS[selected.category]} />
            </div>
            {selected.summary && <p className="text-xs mb-1 line-clamp-2 text-text-soft">{selected.summary}</p>}
            <button onClick={() => onOpen(selected)} className="flex items-center gap-1 text-sm font-semibold min-h-touch text-primary">
              Ver detalle del incidente <ChevronRight size={16} aria-hidden="true" />
            </button>
          </Card>
        </div>
      )}
      {selAlert && (
        <div className="absolute inset-x-3 z-map-ui bottom-24">
          <Card className="shadow-card-hover" accent={selAlert.severity}>
            <div className="flex items-start justify-between gap-2 mb-1">
              <div className="min-w-0">
                <p className="text-xs font-semibold text-text-soft">{LIVE_KIND_LABELS[selAlert.kind]} · {LIVE_SEVERITY_LABELS[selAlert.severity]}</p>
                <p className="text-sm font-semibold text-text">{selAlert.title}</p>
                <p className="text-xs text-text-soft">{selAlert.place ?? 'Perú'}{selAlert.metric ? ` · ${selAlert.metric}` : ''} · {timeAgo(selAlert.time)}</p>
              </div>
              <button onClick={() => setSelAlert(null)} aria-label="Cerrar tarjeta" className="min-h-touch min-w-touch flex items-center justify-center text-text-soft -mt-2 -mr-2"><X size={16} /></button>
            </div>
            {selAlert.summary && <p className="text-xs mb-1 line-clamp-4 text-text-soft">{selAlert.summary}</p>}
            {selAlert.precision === 'aproximada' && <p className="text-xs text-text-soft mb-1">Ubicación aproximada.</p>}
            {selAlert.edited && <Badge variant="verified" className="mb-1">Corregida por administración</Badge>}
            <div className="flex flex-wrap gap-4">
              {selAlert.url && <a href={selAlert.url} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 text-sm font-semibold text-primary min-h-touch">Fuente: {selAlert.source} <ExternalLink size={14} aria-hidden="true" /></a>}
              {editAlert && <button onClick={() => editAlert(selAlert)} className="inline-flex items-center gap-1 text-sm font-semibold text-primary min-h-touch"><Pencil size={14} aria-hidden="true" />Corregir</button>}
            </div>
          </Card>
        </div>
      )}
      {selectedReport && (
        <div className="absolute inset-x-3 z-map-ui bottom-24">
          <Card className="shadow-card-hover" accent={reportPriority(selectedReport)}>
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0">
                {selectedReport.mine && <p className="text-xs font-semibold text-primary">Tu reporte</p>}
                <p className="text-sm font-semibold text-text">{reportState(selectedReport) === 'confirmed' ? 'Reporte confirmado' : 'Pendiente de confirmar'}</p>
                <p className="text-xs text-text-soft">{selectedReport.type ? TYPE_LABELS[selectedReport.type] : 'Sin clasificar aún'} · {timeAgo(selectedReport.createdAt)}</p>
              </div>
              <button onClick={() => setSelectedReport(null)} aria-label="Cerrar tarjeta" className="min-h-touch min-w-touch flex items-center justify-center text-text-soft -mt-2 -mr-2"><X size={16} /></button>
            </div>
            {selectedReport.photoUrl && <img src={selectedReport.photoUrl} alt="Foto del reporte, revisada y sin metadatos" loading="lazy" className="w-full h-32 object-cover rounded-card mt-2" />}
            <div className="flex flex-wrap gap-1 mt-2">
              <PriorityBadge priority={reportPriority(selectedReport)} />
              <Badge variant={reportState(selectedReport) === 'confirmed' ? 'verified' : 'neutral'}>{STATE_LABEL[reportState(selectedReport)]}</Badge>
            </div>
            <p className="text-xs mt-2 text-text-soft flex gap-1"><TriangleAlert size={14} className="shrink-0" aria-hidden="true" />Ubicación aproximada (~110 m). Sin datos de quien lo envió.{selectedReport.photoUrl ? ' La foto pasó la revisión automática.' : ''}</p>
          </Card>
        </div>
      )}
    </div>
  );
}
