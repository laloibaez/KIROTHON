import { useEffect, useMemo, useState } from 'react';
import { Layers, Megaphone, Users, RefreshCw, ChevronRight, Search, ExternalLink, Radio, FolderCheck, Activity, ShieldCheck } from 'lucide-react';
import { Card } from '../components/Card';
import { Button } from '../components/Button';
import { PriorityBadge } from '../components/PriorityBadge';
import { MapView, PERU_VIEW, LAMBAYEQUE_VIEW } from '../components/MapView';
import { MapShell, MapLegend, MapFab, ZoneMenu } from '../components/MapShell';
import { ScopeToggle } from '../components/ScopeToggle';
import { PlaceSearch } from '../components/PlaceSearch';
import { useSearch, matchAlert, matchIncident, searchView } from '../hooks/useSearch';
import { LiveAlertList, LiveSourcesStrip } from '../components/LiveAlertsPanel';
import { useLiveAlerts } from '../lib/liveFeeds';
import { useScope, alertInScope, incidentInScope } from '../hooks/useScope';
import { useZoneFilter, setZoneFilter, useZones, zoneView } from '../lib/zones';
import { useSession, isAdminRole } from '../lib/session';
import { navigate } from '../router';
import { StatCard } from '../components/StatCard';
import { FilterChips, Chip } from '../components/FilterChips';
import { ReportRow } from '../components/ReportRow';
import { WeatherPanel } from '../components/WeatherPanel';
import { EmptyState } from '../components/EmptyState';
import { IncidentCategory, IncidentSummary, PublicReport, CATEGORY_LABELS, INCIDENT_STATUS_LABELS, LiveAlert } from '../types';
import { incidentPriority, timeAgo, PRIORITY_LABEL, isClosed } from '../lib/priority';
import { currentSeasonLabel } from '../lib/season';
import { SOURCES } from '../lib/sources';
import { SourceStatusBanner, SourceStatus } from '../components/SourceStatusBanner';
import { isOnMap, reportState } from '../lib/reportState';
import { focusReport, useFocusReport } from '../lib/focus';

interface Props {
  incidents: IncidentSummary[];
  reports: PublicReport[];
  error: string | null;
  updatedAt: Date | null;
  source: SourceStatus | null;
  onRefresh: () => void;
  onOpen: (i: IncidentSummary) => void;
}

type Filter = 'all' | IncidentCategory;
type Tab = 'incidentes' | 'alertas' | 'reportes';

/** Monitor público (PC): el mapa es el protagonista; resumen arriba, panel con pestañas a la derecha, clima y fuentes debajo. */
export default function Monitor({ incidents, reports, error, updatedAt, source, onRefresh, onOpen }: Props) {
  const [selId, setSelId] = useState<string | null>(null);
  const [selRep, setSelRep] = useState<string | null>(null);   // reporte vecinal elegido (por su hora de creación)
  const [filter, setFilter] = useState<Filter>('all');
  const [query, setQuery] = useState('');
  const [selAlert, setSelAlert] = useState<string | null>(null);
  const [tab, setTab] = useState<Tab>('alertas');
  const scope = useScope();
  const zone = useZoneFilter();
  const search = useSearch();
  const isAdmin = isAdminRole(useSession()?.role);
  const live = useLiveAlerts();
  const alerts = useMemo(() => live.items.filter(a => alertInScope(a, scope) && matchAlert(a, search)), [live.items, scope, search]);
  const zones = useZones();
  const view = searchView(search) ?? zoneView(zones, zone) ?? (scope === 'peru' ? PERU_VIEW : LAMBAYEQUE_VIEW);
  const editAlert = isAdmin ? (a: LiveAlert) => navigate(`/autoridades/alertas?alerta=${encodeURIComponent(a.id)}`) : undefined;
  const pickAlert = (a: LiveAlert) => { setSelAlert(a.id); setSelId(null); setSelRep(null); };

  const sorted = useMemo(() => incidents.filter(i => incidentInScope(i, scope) && matchIncident(i, search)).sort((a, b) => {
    const rank = (i: IncidentSummary) => ({ high: 0, amber: 1, neutral: 2 })[incidentPriority(i)];
    return rank(a) - rank(b) || String(b.eventDate ?? '').localeCompare(String(a.eventDate ?? ''));
  }), [incidents, scope, search]);

  const q = query.trim().toLowerCase();
  const shown = useMemo(() => sorted.filter(i =>
    (filter === 'all' || i.category === filter) &&
    (!q || [i.title, i.district, i.province, i.locationLabel].some(v => v?.toLowerCase().includes(q)))), [sorted, filter, q]);

  const sel = sorted.find(i => i.incidentId === selId);
  const selA = alerts.find(a => a.id === selAlert);
  const urgentAlerts = alerts.filter(a => a.severity === 'high').length;
  // En el mapa: pendientes de confirmar y confirmados (los resueltos salen; los descartados nunca llegan)
  const mapReports = useMemo(() => reports.filter(isOnMap), [reports]);
  const pendingReports = mapReports.filter(r => reportState(r) === 'pending').length;
  const confirmedReports = mapReports.length - pendingReports;
  // «Ver en mapa» desde el perfil: abre la pestaña de reportes con ese reporte elegido
  const wanted = useFocusReport();
  useEffect(() => {
    if (!wanted) return;
    setTab('reportes'); setSelRep(wanted.createdAt); setSelId(null); setSelAlert(null);
    focusReport(null);
  }, [wanted]);
  const openEmerg = incidents.filter(i => i.category === 'emergencia' && !isClosed(i.status)).length;
  const closed = incidents.filter(i => isClosed(i.status)).length;
  const selR = selRep ? mapReports.find(r => r.createdAt === selRep) : undefined;
  const focus: [number, number] | undefined = selR && selR.lat != null && selR.lng != null
    ? [selR.lat, selR.lng]
    : selA && selA.lat !== null && selA.lng !== null ? [selA.lat, selA.lng]
    : sel && sel.lat !== null && sel.lng !== null ? [sel.lat, sel.lng] : undefined;

  const chips: Chip<Filter>[] = [
    { id: 'all', label: 'Todos', count: incidents.length },
    { id: 'emergencia', label: 'Emergencias', count: incidents.filter(i => i.category === 'emergencia').length },
    { id: 'aviso', label: 'Avisos', count: incidents.filter(i => i.category === 'aviso').length },
    { id: 'pendiente', label: 'Pendientes', count: incidents.filter(i => i.category === 'pendiente').length },
  ];
  const tabs: [Tab, string][] = [['alertas', `Alertas (${alerts.length})`], ['incidentes', `Incidentes (${shown.length})`], ['reportes', `Reportes (${mapReports.length})`]];

  return (
    <div className="w-full">
      <MapShell
        panelLabel="Alertas, incidentes y reportes"
        toolbar={<>
          <div className="mr-1">
            <h1 className="text-base font-bold text-text leading-tight">Monitor de incidentes</h1>
            <p className="inline-flex items-center gap-1.5 text-xs text-text-soft"><Radio size={12} aria-hidden="true" />{currentSeasonLabel()} · {scope === 'peru' ? 'Perú' : 'Lambayeque'}</p>
          </div>
          <ScopeToggle />
          <PlaceSearch className="flex-1 min-w-[14rem]" />
          <ZoneMenu value={zone} onChange={setZoneFilter} idPrefix="filtro" />
          <span className="text-xs text-text-soft hidden xl:inline">Última consulta: {updatedAt ? updatedAt.toLocaleTimeString('es-PE') : '—'}</span>
          <Button variant="secondary" size="sm" onClick={() => { void live.refresh(); onRefresh(); }}><RefreshCw size={14} aria-hidden="true" />Actualizar</Button>
        </>}
        strip={
          <div className="flex gap-2 overflow-x-auto no-scrollbar lg:grid lg:grid-cols-4 lg:overflow-visible [&>*]:shrink-0 [&>*]:w-[13.5rem] lg:[&>*]:w-auto">
            <StatCard compact tone="high" icon={<Layers size={18} />} value={openEmerg} title="Emergencias abiertas" note={`Más ${closed} expedientes cerrados en la fuente`} onClick={() => { setFilter('emergencia'); setTab('incidentes'); }} selected={filter === 'emergencia'} />
            <StatCard compact tone="amber" icon={<Megaphone size={18} />} value={incidents.filter(i => i.category === 'aviso').length} title="Avisos preventivos" note="Vigentes esta temporada" onClick={() => { setFilter('aviso'); setTab('incidentes'); }} selected={filter === 'aviso'} />
            <StatCard compact tone={urgentAlerts ? 'high' : 'amber'} icon={<Activity size={18} />} value={alerts.length} title="Alertas en vivo" note={`${urgentAlerts} prioritarias · sismos, lluvia, eventos`} onClick={() => setTab('alertas')} selected={tab === 'alertas'} />
            <StatCard compact tone="primary" icon={<Users size={18} />} value={pendingReports} title="Reportes vecinales por confirmar" note={`${confirmedReports} confirmados · ubicación aproximada`} onClick={() => setTab('reportes')} selected={tab === 'reportes'} />
          </div>
        }
        map={
          <MapView incidents={shown} reports={mapReports} alerts={alerts} selectedId={selId} selectedAlertId={selAlert} selectedReportAt={selRep}
            view={view} center={view.center} zoom={view.zoom} onOpenIncident={onOpen} onEditAlert={editAlert} zoomPosition="topleft"
            onSelectAlert={a => { pickAlert(a); setTab('alertas'); }}
            onSelect={i => { setSelId(i.incidentId); setSelRep(null); setSelAlert(null); setTab('incidentes'); }}
            onSelectReport={r => { setSelRep(r.createdAt); setSelId(null); setSelAlert(null); setTab('reportes'); }}
            flyTo={focus} />
        }
        overlay={<>
          <div className="pointer-events-none absolute z-map-ui top-3 left-1/2 -translate-x-1/2 max-w-[calc(100%-6rem)] rounded-full border border-border bg-card px-4 py-1.5 shadow-card text-center">
            <p className="text-xs font-semibold text-text truncate">{scope === 'peru' ? 'Perú: incidentes y alertas' : 'Lambayeque: incidentes y alertas'}</p>
            <p className="text-xs text-text-soft hidden xl:block truncate">Pasa el cursor o toca un círculo para ver su información · {(['high', 'amber', 'neutral'] as const).map(p => PRIORITY_LABEL[p]).join(' · ')}</p>
          </div>
          {error && <p role="alert" className="absolute z-map-ui top-16 left-1/2 -translate-x-1/2 w-[min(32rem,calc(100%-2rem))] text-sm rounded-card p-3 bg-high-bg text-high-fg border border-high shadow-card">No se pudieron cargar los incidentes: {error}</p>}
          <MapLegend />
          <MapFab label="Reportar incidente" onClick={() => navigate('/reportar')} />
        </>}
        panel={<>
          <div role="tablist" aria-label="Panel de información" className="shrink-0 px-3 pt-3 pb-2 flex gap-2 overflow-x-auto no-scrollbar border-b border-border">
            {tabs.map(([id, label]) => (
              <button key={id} role="tab" aria-selected={tab === id} onClick={() => setTab(id)}
                className={`px-3.5 min-h-touch rounded-full text-xs font-semibold border whitespace-nowrap transition-colors duration-fast ${tab === id ? 'bg-primary text-primary-fg border-primary' : 'bg-card text-text border-border hover:border-primary'}`}>{label}</button>
            ))}
          </div>
          <div className="flex-1 min-h-0 overflow-y-auto max-h-[32rem] lg:max-h-none">
            {tab === 'alertas' && (
              <div className="px-3 pt-3 pb-4 grid gap-2">
                <h2 className="text-sm font-semibold text-text">Alertas en vivo</h2>
                <p className="text-xs text-text-soft">Lo que reportan USGS, NASA, IGP, COEN, prensa y pronóstico de lluvia, tal como llega. {isAdmin ? 'Como administrador puedes corregir cualquier alerta.' : 'La administración corrige los datos erróneos.'}</p>
                <LiveAlertList alerts={alerts} selectedId={selAlert} onSelect={pickAlert} onEdit={editAlert} loading={live.loading} />
                {isAdmin && <Button variant="secondary" onClick={() => navigate('/autoridades/alertas')}><ShieldCheck size={14} aria-hidden="true" />Administrar alertas</Button>}
              </div>
            )}
            {tab === 'incidentes' && (
              <>
                <div className="px-3 pt-3 pb-2 grid gap-2">
                  <h2 className="text-sm font-semibold text-text">Incidentes recientes</h2>
                  <label className="flex items-center gap-2 rounded-full px-4 border border-border bg-bg min-h-touch focus-within:border-primary transition-colors duration-fast">
                    <Search size={14} className="text-text-soft" aria-hidden="true" />
                    <input type="search" value={query} onChange={e => setQuery(e.target.value)} placeholder="Buscar distrito o lugar" aria-label="Buscar distrito o lugar"
                      className="flex-1 min-w-0 bg-transparent text-sm outline-none text-text placeholder:text-text-soft" />
                  </label>
                  <FilterChips chips={chips} value={filter} onChange={setFilter} label="Filtrar incidentes" />
                </div>
                <ul className="px-2 pb-2 stagger" key={`${filter}-${q}`}>
                  {shown.length === 0 && <li className="p-4"><EmptyState icon={<Search size={24} />} title={error ? 'Sin conexión con los datos' : 'Sin coincidencias'} text={error ? undefined : 'Prueba con otro filtro o distrito.'} /></li>}
                  {shown.map(i => (
                    <li key={i.incidentId} className="mb-1">
                      <Card onClick={() => { setSelId(i.incidentId); setSelRep(null); setSelAlert(null); }} selected={i.incidentId === selId} padding="sm" className="shadow-none" accent={incidentPriority(i)}>
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0">
                            <p className="text-sm font-semibold truncate text-text">{i.title}</p>
                            <p className="text-xs truncate text-text-soft">{i.locationLabel ?? i.district}</p>
                            <p className="text-xs mt-0.5 text-text-soft">{timeAgo(i.eventDate)} · {INCIDENT_STATUS_LABELS[i.status ?? ''] ?? i.status}</p>
                          </div>
                          <PriorityBadge priority={incidentPriority(i)} label={CATEGORY_LABELS[i.category]} />
                        </div>
                      </Card>
                    </li>
                  ))}
                </ul>
              </>
            )}
            {tab === 'reportes' && (
              <div className="px-2 pt-3 pb-2">
                <div className="px-1 pb-2 flex items-center justify-between">
                  <h2 className="text-sm font-semibold text-text">Reportes vecinales</h2>
                  <span className="text-xs text-text-soft">{pendingReports} por confirmar · {confirmedReports} confirmados</span>
                </div>
                <ul className="stagger">
                  {mapReports.length === 0 && <li className="p-4"><EmptyState icon={<Users size={24} />} title="Sin reportes por confirmar" text="Cuando alguien reporte, aparecerá aquí con ubicación aproximada." /></li>}
                  {mapReports.map((r, n) => <li key={r.createdAt ?? n} className="mb-1"><ReportRow r={r} selected={selRep === r.createdAt} onClick={() => { setSelRep(r.createdAt); setSelId(null); setSelAlert(null); }} /></li>)}
                </ul>
              </div>
            )}
          </div>
          {tab === 'incidentes' && sel && (
            <div className="shrink-0 border-t border-border p-3 animate-fade-up">
              <Button fullWidth onClick={() => onOpen(sel)}>Ver ficha completa <ChevronRight size={16} aria-hidden="true" /></Button>
            </div>
          )}
        </>}
      />

      <div className="max-w-7xl mx-auto w-full px-4 md:px-6 py-5 grid gap-4">
        {source && <SourceStatusBanner status={source} />}
        <p className="text-sm text-text-soft">Registros oficiales, alertas leídas en vivo de varias fuentes y reportes vecinales, de todo el Perú.</p>
        <LiveSourcesStrip sources={live.sources} updatedAt={live.updatedAt} loading={live.loading} onRefresh={() => void live.refresh()} />
        <WeatherPanel />
        <Card as="section">
          <h2 className="text-sm font-semibold text-text mb-1 flex items-center gap-2"><FolderCheck size={16} className="text-primary" aria-hidden="true" />Fuentes consultadas</h2>
          <p className="text-xs text-text-soft mb-3">Cada ficha enlaza al original. Las marcadas “datos” alimentan los incidentes; el resto se enlaza como contexto.</p>
          <ul className="flex flex-wrap gap-2">
            {SOURCES.map(s => (
              <li key={s.id}>
                <a href={s.url} target="_blank" rel="noopener noreferrer"
                  className={`inline-flex items-center gap-1.5 px-3 min-h-touch rounded-full text-xs font-semibold border transition-all duration-fast hover:-translate-y-px hover:border-primary ${s.kind === 'datos' ? 'bg-primary-soft text-primary border-primary' : 'bg-card text-text border-border'}`}>
                  {s.name}<ExternalLink size={12} aria-hidden="true" />
                </a>
              </li>
            ))}
          </ul>
        </Card>
      </div>
    </div>
  );
}
