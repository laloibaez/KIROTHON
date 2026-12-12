import { useMemo, useState } from 'react';
import { Bell, ExternalLink, Megaphone, ShieldAlert, TriangleAlert, Users, Wifi, WifiOff } from 'lucide-react';
import { Page, PreventionLink } from './SecondaryPages';
import { Card } from '../components/Card';
import { StatCard } from '../components/StatCard';
import { FilterChips, Chip } from '../components/FilterChips';
import { EmptyState } from '../components/EmptyState';
import { WeatherPanel } from '../components/WeatherPanel';
import { ScopeToggle } from '../components/ScopeToggle';
import { ZoneFilter } from '../components/ZoneSelect';
import { PlaceSearch } from '../components/PlaceSearch';
import { useSearch, matchAlert, matchIncident } from '../hooks/useSearch';
import { AlertCard, AlertGrid, CardLevel } from '../components/AlertCard';
import { LiveSourcesStrip } from '../components/LiveAlertsPanel';
import { useLiveAlerts } from '../lib/liveFeeds';
import { useScope, alertInScope } from '../hooks/useScope';
import type { useAdminAlerts } from '../lib/alerts';
import { ALL_PERU, inZone, useZoneFilter, useZones, zoneName, type Zone } from '../lib/zones';
import { haversineKm } from '../lib/places';
import { useSession } from '../lib/session';
import { useProfile } from '../lib/profile';
import { incidentPriority } from '../lib/priority';
import { reportPriority } from '../lib/priority';
import { IncidentSummary, LiveAlert, LIVE_KIND_LABELS, LIVE_SEVERITY_LABELS, PublicReport, REPORT_STATUS_LABELS, TYPE_LABELS, CATEGORY_LABELS } from '../types';
import { navigate } from '../router';

/** Distrito más cercano (por su centro) a unas coordenadas, hasta 40 km. Aproximado: solo para filtrar alertas de fuentes externas. */
function nearestZone(zs: Zone[], lat: number, lng: number): string | null {
  let best: { u: string; d: number } | null = null;
  for (const z of zs) {
    if (!z.lat) continue;
    const d = haversineKm(lat, lng, z.lat, z.lng);
    if (!best || d < best.d) best = { u: z.u, d };
  }
  return best && best.d <= 40 ? best.u : null;
}

type Section = 'all' | 'autoridades' | 'vivo' | 'avisos' | 'eventos' | 'vecinos';

/** Alertas en tarjetas: de las autoridades (tiempo real), en vivo, avisos, eventos y reportes vecinales. */
export function AlertsPage({ feed, incidents, reports, onOpen, onLogin }: { feed: ReturnType<typeof useAdminAlerts>; incidents: IncidentSummary[]; reports: PublicReport[]; onOpen: (i: IncidentSummary) => void; onLogin: () => void }) {
  const zone = useZoneFilter();
  const zones = useZones();
  const session = useSession();
  const { profile } = useProfile();
  const scope = useScope();
  const live = useLiveAlerts();
  const [section, setSection] = useState<Section>('all');
  const search = useSearch();

  const byDate = useMemo(() => [...incidents].sort((a, b) => String(b.eventDate ?? '').localeCompare(String(a.eventDate ?? ''))), [incidents]);
  const inZ = (i: IncidentSummary) => inZone(i.zoneUbigeo, zone) && matchIncident(i, search);
  const avisos = byDate.filter(i => i.category === 'aviso' && inZ(i));
  const eventos = byDate.filter(i => i.category !== 'aviso' && inZ(i));
  const vecinos = reports.filter(r => r.status !== 'resolved' && inZone(r.zoneUbigeo, zone));

  const liveAll = live.items.filter(a => alertInScope(a, scope) && matchAlert(a, search));
  const liveZone = useMemo(() => {
    if (!zone) return { shown: liveAll, hidden: 0 };
    const shown = liveAll.filter(a => typeof a.lat === 'number' && typeof a.lng === 'number' && zones && inZone(nearestZone(zones, a.lat, a.lng), zone));
    return { shown, hidden: liveAll.length - shown.length };
  }, [liveAll, zone, zones]);

  const chips: Chip<Section>[] = [
    { id: 'all', label: 'Todo' }, { id: 'autoridades', label: 'Autoridades', count: feed.items.length },
    { id: 'vivo', label: 'En vivo', count: liveZone.shown.length }, { id: 'avisos', label: 'Avisos', count: avisos.length },
    { id: 'eventos', label: 'Eventos', count: eventos.length }, { id: 'vecinos', label: 'Vecinos', count: vecinos.length },
  ];
  const show = (s: Section) => section === 'all' || section === s;
  const liveLevel = (a: LiveAlert): CardLevel => a.severity;

  return (
    <Page wide title="Tus alertas" sub="Novedades de las zonas que sigues" icon={<Bell size={26} />}>
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
        <StatCard tone="high" icon={<ShieldAlert size={20} />} value={feed.items.length} title="De autoridades" />
        <StatCard tone="amber" icon={<Megaphone size={20} />} value={avisos.length} title="Avisos" />
        <StatCard tone="high" icon={<TriangleAlert size={20} />} value={eventos.filter(e => e.category === 'emergencia').length} title="Emergencias" />
        <StatCard tone="primary" icon={<Users size={20} />} value={vecinos.length} title="Vecinos" />
      </div>

      <PlaceSearch />
      <ZoneFilter />
      <div className="flex flex-wrap items-center gap-3">
        <ScopeToggle className="max-w-full overflow-x-auto" />
        <span role="status" className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-semibold ${feed.status === 'live' ? 'bg-verified-bg text-verified-fg' : 'bg-neutral-bg text-neutral-fg'}`}>
          {feed.status === 'live' ? <Wifi size={12} aria-hidden="true" /> : <WifiOff size={12} aria-hidden="true" />}
          {feed.status === 'live' ? 'Alertas de autoridades en tiempo real' : feed.status === 'off' ? 'Sin sesión: se actualiza cada minuto' : 'Reconectando…'}
        </span>
      </div>
      {!session && (
        <Card accent="primary" className="text-sm">
          <p className="text-text"><strong>Recibe las alertas al instante.</strong> Inicia sesión y elige tu zona en el perfil: las alertas de las autoridades para tu zona llegan sin recargar.</p>
          <button onClick={onLogin} className="mt-1 font-semibold text-primary min-h-touch">Iniciar sesión</button>
        </Card>
      )}
      {session && profile && !profile.zoneUbigeo && (
        <Card accent="amber" className="text-sm">
          <p className="text-text">Aún no elegiste tu zona: solo recibirás las alertas dirigidas a todo el Perú.</p>
          <button onClick={() => navigate('/perfil')} className="mt-1 font-semibold text-primary min-h-touch">Elegir mi zona</button>
        </Card>
      )}

      <PreventionLink />
      <FilterChips chips={chips} value={section} onChange={setSection} label="Filtrar alertas" />

      {show('autoridades') && (
        <section className="grid gap-2" aria-labelledby="h-aut">
          <h2 id="h-aut" className="text-sm font-semibold text-text">Alertas de las autoridades</h2>
          {feed.error && <p role="alert" className="text-sm rounded-card p-3 bg-high-bg text-high-fg">No se pudieron cargar: {feed.error}</p>}
          {feed.items.length === 0 && !feed.loading && !feed.error
            ? <EmptyState icon={<ShieldAlert size={26} />} title="Sin alertas de las autoridades" text={zone ? `No hay alertas para ${zoneName(zones, zone)} ni para todo el Perú.` : 'No hay alertas vigentes.'} />
            : <AlertGrid label="Alertas de las autoridades">
                {feed.items.map(a => (
                  <div role="listitem" key={a.alertId}>
                    <AlertCard level={a.level} title={a.title} description={a.message} imageUrl={a.imageUrl} source="Autoridades"
                      zone={a.zones.includes(ALL_PERU) ? 'Todo el Perú' : a.zoneLabels.join(' · ')} date={a.createdAt} isNew={Date.now() - new Date(a.createdAt).getTime() < 10 * 60_000} />
                  </div>
                ))}
              </AlertGrid>}
        </section>
      )}

      {show('vivo') && (
        <section className="grid gap-2" aria-labelledby="h-vivo">
          <h2 id="h-vivo" className="text-sm font-semibold text-text">Alertas en vivo</h2>
          <p className="text-xs text-text-soft">Sismos, lluvia pronosticada, eventos naturales, reportes COEN y noticias. Se leen solas cada 5 minutos.</p>
          <LiveSourcesStrip sources={live.sources} updatedAt={live.updatedAt} loading={live.loading} onRefresh={() => void live.refresh()} />
          {zone && liveZone.hidden > 0 && <p className="text-xs text-text-soft">{liveZone.hidden} alertas sin ubicación o fuera de la zona quedan ocultas por el filtro.</p>}
          {liveZone.shown.length === 0
            ? <EmptyState icon={<Bell size={26} />} title={live.loading ? 'Consultando fuentes…' : 'Sin alertas en vivo'} text={live.loading ? undefined : 'Las fuentes no reportan nada para esta zona ahora.'} />
            : <AlertGrid label="Alertas en vivo">
                {liveZone.shown.slice(0, 60).map(a => (
                  <div role="listitem" key={a.id}>
                    <AlertCard level={liveLevel(a)} levelLabel={LIVE_SEVERITY_LABELS[a.severity]} title={a.title} description={a.summary} source={`${LIVE_KIND_LABELS[a.kind]} · ${a.source}`}
                      zone={a.place ?? 'Perú'} date={a.time ?? null}
                      onClick={a.lat !== null ? () => navigate('/mapa') : undefined}
                      footer={a.url ? <a href={a.url} target="_blank" rel="noopener noreferrer" onClick={e => e.stopPropagation()} className="inline-flex items-center gap-1 text-xs font-semibold text-primary min-h-touch">Ver fuente <ExternalLink size={12} aria-hidden="true" /></a> : undefined} />
                  </div>
                ))}
              </AlertGrid>}
        </section>
      )}

      {show('avisos') && (
        <section className="grid gap-2" aria-labelledby="h-av">
          <h2 id="h-av" className="text-sm font-semibold text-text">Avisos preventivos</h2>
          {avisos.length === 0 ? <EmptyState icon={<Bell size={26} />} title="Sin avisos preventivos" text="No hay avisos vigentes en esta zona." />
            : <AlertGrid label="Avisos preventivos">{avisos.map(i => <div role="listitem" key={i.incidentId}><IncidentCard i={i} zones={zones} onOpen={onOpen} /></div>)}</AlertGrid>}
        </section>
      )}

      {show('eventos') && (
        <section className="grid gap-2" aria-labelledby="h-ev">
          <h2 id="h-ev" className="text-sm font-semibold text-text">Eventos registrados</h2>
          {eventos.length === 0 ? <EmptyState icon={<Bell size={26} />} title="Sin eventos registrados" text="No hay eventos en esta zona." />
            : <AlertGrid label="Eventos registrados">{eventos.map(i => <div role="listitem" key={i.incidentId}><IncidentCard i={i} zones={zones} onOpen={onOpen} /></div>)}</AlertGrid>}
        </section>
      )}

      {show('vecinos') && (
        <section className="grid gap-2" aria-labelledby="h-vec">
          <h2 id="h-vec" className="text-sm font-semibold text-text">Reportes vecinales</h2>
          <WeatherPanel compact />
          {vecinos.length === 0 ? <EmptyState icon={<Users size={26} />} title="Sin reportes vecinales" text="Aparecen aquí con ubicación aproximada y sin corroborar." />
            : <AlertGrid label="Reportes vecinales">
                {vecinos.slice(0, 60).map((r, n) => (
                  <div role="listitem" key={n}>
                    <AlertCard level={reportPriority(r)} title={r.type ? TYPE_LABELS[r.type] : 'Reporte sin clasificar'} description="Reporte de un vecino, sin corroborar. Ubicación aproximada."
                      source={`Vecinos · ${r.status ? REPORT_STATUS_LABELS[r.status] : 'Sin estado'}`} zone={zoneName(zones, r.zoneUbigeo) || 'Zona sin identificar'} date={r.createdAt} />
                  </div>
                ))}
              </AlertGrid>}
        </section>
      )}
    </Page>
  );
}

function IncidentCard({ i, zones, onOpen }: { i: IncidentSummary; zones: Zone[] | null; onOpen: (i: IncidentSummary) => void }) {
  return (
    <AlertCard level={incidentPriority(i)} levelLabel={CATEGORY_LABELS[i.category]} title={i.title} description={i.summary}
      source={i.backing === 'registro_oficial' ? 'Registro oficial' : undefined}
      zone={zoneName(zones, i.zoneUbigeo) || i.locationLabel || i.district || i.departamento || null} date={i.eventDate ?? null} onClick={() => onOpen(i)} />
  );
}
