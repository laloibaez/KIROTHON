import { useMemo, useState } from 'react';
import { Layers, Megaphone, Users, RefreshCw, ChevronRight, Search, ExternalLink, Radio, FolderCheck, Activity, ShieldCheck } from 'lucide-react';
import { Card } from '../components/Card';
import { Button } from '../components/Button';
import { PriorityBadge } from '../components/PriorityBadge';
import { MapView, PERU_VIEW, LAMBAYEQUE_VIEW } from '../components/MapView';
import { ScopeToggle } from '../components/ScopeToggle';
import { ZoneFilter } from '../components/ZoneSelect';
import { PlaceSearch } from '../components/PlaceSearch';
import { useSearch, matchAlert, matchIncident, searchView } from '../hooks/useSearch';
import { LiveAlertList, LiveSourcesStrip } from '../components/LiveAlertsPanel';
import { useLiveAlerts } from '../lib/liveFeeds';
import { useScope, alertInScope, incidentInScope } from '../hooks/useScope';
import { useSession } from '../lib/session';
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
type Tab = 'incidentes' | 'alertas';

/** Monitor público (PC): resumen, mapa, incidentes, clima, reportes vecinales y fuentes. */
export default function Monitor({ incidents, reports, error, updatedAt, source, onRefresh, onOpen }: Props) {
  const [selId, setSelId] = useState<string | null>(null);
  const [selRep, setSelRep] = useState<number | null>(null);
  const [filter, setFilter] = useState<Filter>('all');
  const [query, setQuery] = useState('');
  const [selAlert, setSelAlert] = useState<string | null>(null);
  const [tab, setTab] = useState<Tab>('alertas');
  const scope = useScope();
  const search = useSearch();
  const isAdmin = useSession()?.role === 'admin';
  const live = useLiveAlerts();
  const alerts = useMemo(() => live.items.filter(a => alertInScope(a, scope) && matchAlert(a, search)), [live.items, scope, search]);
  const view = searchView(search) ?? (scope === 'peru' ? PERU_VIEW : LAMBAYEQUE_VIEW);
  const editAlert = isAdmin ? (a: LiveAlert) => navigate(`/admin?alerta=${encodeURIComponent(a.id)}`) : undefined;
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
  const openReports = reports.filter(r => r.status === 'new' || r.status === 'classified');
  const openEmerg = incidents.filter(i => i.category === 'emergencia' && !isClosed(i.status)).length;
  const closed = incidents.filter(i => isClosed(i.status)).length;
  const focus: [number, number] | undefined = selRep !== null && openReports[selRep]?.lat != null
    ? [openReports[selRep].lat as number, openReports[selRep].lng as number]
    : selA && selA.lat !== null && selA.lng !== null ? [selA.lat, selA.lng]
    : sel && sel.lat !== null && sel.lng !== null ? [sel.lat, sel.lng] : undefined;

  const chips: Chip<Filter>[] = [
    { id: 'all', label: 'Todos', count: incidents.length },
    { id: 'emergencia', label: 'Emergencias', count: incidents.filter(i => i.category === 'emergencia').length },
    { id: 'aviso', label: 'Avisos', count: incidents.filter(i => i.category === 'aviso').length },
    { id: 'pendiente', label: 'Pendientes', count: incidents.filter(i => i.category === 'pendiente').length },
  ];

  return (
    <div className="max-w-7xl mx-auto w-full px-6 py-5 grid gap-4">
      <section className="relative overflow-hidden rounded-xl2 bg-gradient-hero hero-weave text-on-hero shadow-card-hover animate-fade-up">
        <div aria-hidden="true" className="pointer-events-none absolute -right-20 -top-24 h-64 w-64 rounded-full bg-accent opacity-10 blur-3xl" />
        <div className="relative flex flex-wrap items-end justify-between gap-4 px-6 py-5">
          <div>
            <p className="inline-flex items-center gap-2 rounded-full border border-on-hero px-3 py-1 text-xs font-semibold mb-2">
              <Radio size={12} aria-hidden="true" />{currentSeasonLabel()} · {scope === 'peru' ? 'Perú' : 'Lambayeque'}
            </p>
            <h1 className="text-3xl lg:text-4xl font-bold">Monitor de incidentes</h1>
            <p className="text-sm mt-1 max-w-xl">Registros oficiales, alertas leídas en vivo de varias fuentes y reportes vecinales, de todo el Perú.</p>
            <div className="mt-3 max-w-2xl text-text"><ZoneFilter /></div>
          </div>
          <div className="flex flex-wrap items-center gap-3">
            <ScopeToggle />
            <span className="text-xs">Última consulta: {updatedAt ? updatedAt.toLocaleTimeString('es-PE') : '—'}</span>
            <button onClick={() => { void live.refresh(); onRefresh(); }} className="inline-flex items-center gap-2 min-h-touch px-4 rounded-card text-sm font-semibold bg-card text-primary shadow-card hover:-translate-y-0.5 active:translate-y-0 transition-transform duration-fast">
              <RefreshCw size={14} aria-hidden="true" />Actualizar
            </button>
          </div>
        </div>
      </section>

      <PlaceSearch />
      <LiveSourcesStrip sources={live.sources} updatedAt={live.updatedAt} loading={live.loading} onRefresh={() => void live.refresh()} />
      {source && <SourceStatusBanner status={source} />}
      {error && <p role="alert" className="text-sm rounded-card p-3 bg-high-bg text-high-fg border border-high">No se pudieron cargar los incidentes: {error}</p>}

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 stagger">
        <StatCard tone="high" icon={<Layers size={24} />} value={openEmerg} title="Emergencias abiertas" note={`Más ${closed} expedientes cerrados en la fuente`} onClick={() => setFilter('emergencia')} selected={filter === 'emergencia'} />
        <StatCard tone="amber" icon={<Megaphone size={24} />} value={incidents.filter(i => i.category === 'aviso').length} title="Avisos preventivos" note="Vigentes esta temporada" onClick={() => setFilter('aviso')} selected={filter === 'aviso'} />
        <StatCard tone={urgentAlerts ? 'high' : 'amber'} icon={<Activity size={24} />} value={alerts.length} title="Alertas en vivo" note={`${urgentAlerts} prioritarias · sismos, lluvia, eventos`} onClick={() => setTab('alertas')} selected={tab === 'alertas'} />
        <StatCard tone="primary" icon={<Users size={24} />} value={openReports.length} title="Reportes vecinales por corroborar" note="Ubicación aproximada" />
      </div>

      <div className="grid gap-4 lg:grid-cols-[minmax(0,1.5fr)_minmax(320px,1fr)]">
        <Card padding="none" className="overflow-hidden">
          <div className="px-4 pt-4 pb-2 flex items-center justify-between gap-2">
            <h2 className="text-sm font-semibold text-text">{scope === 'peru' ? 'Perú: incidentes y alertas' : 'Lambayeque: incidentes y alertas'}</h2>
            <span className="text-xs text-text-soft hidden sm:inline">Pasa el cursor o toca un círculo para ver su información · {(['high', 'amber', 'neutral'] as const).map(p => PRIORITY_LABEL[p]).join(' · ')}</span>
          </div>
          <div className="h-[30rem]">
            <MapView incidents={shown} reports={openReports} alerts={alerts} selectedId={selId} selectedAlertId={selAlert}
              view={view} center={view.center} zoom={view.zoom} onOpenIncident={onOpen} onEditAlert={editAlert}
              onSelectAlert={a => { pickAlert(a); setTab('alertas'); }}
              onSelect={i => { setSelId(i.incidentId); setSelRep(null); setSelAlert(null); setTab('incidentes'); }}
              onSelectReport={r => { const n = openReports.indexOf(r); setSelRep(n >= 0 ? n : null); setSelId(null); }}
              flyTo={focus} />
          </div>
        </Card>

        <Card padding="none" className="flex flex-col">
          <div role="tablist" aria-label="Panel de información" className="px-4 pt-4 flex gap-2">
            {([['alertas', `Alertas en vivo (${alerts.length})`], ['incidentes', `Incidentes (${shown.length})`]] as const).map(([id, label]) => (
              <button key={id} role="tab" aria-selected={tab === id} onClick={() => setTab(id)}
                className={`px-4 min-h-touch rounded-full text-xs font-semibold border transition-colors duration-fast ${tab === id ? 'bg-primary text-primary-fg border-primary' : 'bg-card text-text border-border hover:border-primary'}`}>{label}</button>
            ))}
          </div>
          {tab === 'alertas' && (
            <div className="px-4 pt-3 pb-4 grid gap-2">
              <h2 className="text-sm font-semibold text-text">Alertas en vivo</h2>
              <p className="text-xs text-text-soft">Lo que reportan USGS, NASA, IGP, COEN, prensa y pronóstico de lluvia, tal como llega. {isAdmin ? 'Como administrador puedes corregir cualquier alerta.' : 'La administración corrige los datos erróneos.'}</p>
              <LiveAlertList alerts={alerts} selectedId={selAlert} onSelect={pickAlert} onEdit={editAlert} loading={live.loading} />
              {isAdmin && <Button variant="secondary" onClick={() => navigate('/admin')}><ShieldCheck size={14} aria-hidden="true" />Administrar alertas</Button>}
            </div>
          )}
          {tab === 'incidentes' && <div className="px-4 pt-3 pb-2 grid gap-2">
            <h2 className="text-sm font-semibold text-text">Incidentes recientes</h2>
            <label className="flex items-center gap-2 rounded-full px-4 border border-border bg-bg min-h-touch focus-within:border-primary transition-colors duration-fast">
              <Search size={14} className="text-text-soft" aria-hidden="true" />
              <input type="search" value={query} onChange={e => setQuery(e.target.value)} placeholder="Buscar distrito o lugar" aria-label="Buscar distrito o lugar"
                className="flex-1 bg-transparent text-sm outline-none text-text placeholder:text-text-soft" />
            </label>
            <FilterChips chips={chips} value={filter} onChange={setFilter} label="Filtrar incidentes" />
          </div>}
          {tab === 'incidentes' && <ul className="overflow-y-auto px-2 pb-2 max-h-[22rem] stagger" key={`${filter}-${q}`}>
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
          </ul>}
          {tab === 'incidentes' && sel && (
            <div className="border-t border-border p-3 animate-fade-up">
              <Button fullWidth onClick={() => onOpen(sel)}>Ver ficha completa <ChevronRight size={16} aria-hidden="true" /></Button>
            </div>
          )}
        </Card>
      </div>

      <div className="grid gap-4 lg:grid-cols-[minmax(0,1.3fr)_minmax(320px,1fr)]">
        <WeatherPanel />
        <Card padding="none" className="flex flex-col">
          <div className="px-4 pt-4 pb-2 flex items-center justify-between">
            <h2 className="text-sm font-semibold text-text">Reportes vecinales</h2>
            <span className="text-xs text-text-soft">{openReports.length} por corroborar</span>
          </div>
          <ul className="overflow-y-auto px-2 pb-2 max-h-72 stagger">
            {openReports.length === 0 && <li className="p-4"><EmptyState icon={<Users size={24} />} title="Sin reportes por corroborar" text="Cuando alguien reporte, aparecerá aquí con ubicación aproximada." /></li>}
            {openReports.map((r, n) => <li key={n} className="mb-1"><ReportRow r={r} selected={selRep === n} onClick={() => { setSelRep(n); setSelId(null); }} /></li>)}
          </ul>
        </Card>
      </div>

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
  );
}
