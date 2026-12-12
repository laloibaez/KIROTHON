import { useMemo, useState } from 'react';
import { Map, Plus, MapPin, ShieldCheck, Layers, Camera, Megaphone, Clock, LogIn, UserRound, Radio } from 'lucide-react';
import { Logo } from '../components/Logo';
import { ThemeToggle } from '../components/ThemeToggle';
import { MapView, LAMBAYEQUE_VIEW, STATE_GLYPH } from '../components/MapView';
import { MapLegend } from '../components/MapShell';
import { StatCard } from '../components/StatCard';
import { Card } from '../components/Card';
import { IconChip } from '../components/IconChip';
import { ReportRow } from '../components/ReportRow';
import SessionModal from '../components/SessionModal';
import { IncidentSummary, PublicReport } from '../types';
import { isClosed } from '../lib/priority';
import { isOnMap, reportState } from '../lib/reportState';
import { focusReport } from '../lib/focus';
import { useSession } from '../lib/session';
import { useMediaQuery } from '../hooks/useApp';
import { ACCOUNTS_ENABLED } from '../config';
import { navigate } from '../router';

interface Props { incidents: IncidentSummary[]; reports: PublicReport[]; onMap: () => void; onReport: () => void }

const FEATURES = [
  { Icon: Layers, tone: 'primary' as const, t: 'Una ficha por incidente', d: 'Registros oficiales y aportes de vecinos reunidos en un solo lugar, cada uno con su fuente y su fecha.' },
  { Icon: ShieldCheck, tone: 'verified' as const, t: 'Qué es oficial, a la vista', d: 'Distinguimos lo que viene de INDECI de lo que reportan los vecinos. Un aviso aislado queda pendiente de confirmar.' },
  { Icon: Camera, tone: 'amber' as const, t: 'Fotos verificadas', d: 'Cada foto pasa por una revisión antes de publicarse, y la ubicación se muestra aproximada.' },
];

/** Portada: el mapa es el protagonista. Reportar es la acción principal; ver el mapa completo, la secundaria. */
export default function Welcome({ incidents, reports, onMap, onReport }: Props) {
  const session = useSession();
  const wide = useMediaQuery('(min-width: 1024px)');
  const [login, setLogin] = useState(false);
  const abiertas = incidents.filter(i => i.category === 'emergencia' && !isClosed(i.status)).length;
  const avisos = incidents.filter(i => i.category === 'aviso').length;
  const onMapReports = useMemo(() => reports.filter(isOnMap), [reports]);
  const pendientes = onMapReports.filter(r => reportState(r) === 'pending').length;
  const confirmados = onMapReports.length - pendientes;
  const latest = useMemo(() => [...onMapReports].sort((a, b) => String(b.createdAt ?? '').localeCompare(String(a.createdAt ?? ''))).slice(0, 4), [onMapReports]);
  const openReport = (r: PublicReport) => { if (r.createdAt) focusReport({ createdAt: r.createdAt, lat: r.lat, lng: r.lng }); navigate('/mapa'); };

  return (
    <div className="min-h-[100dvh] flex flex-col">
      <section className="relative bg-gradient-hero hero-weave text-on-hero overflow-hidden shadow-card-hover">
        <div aria-hidden="true" className="pointer-events-none absolute -right-24 -top-24 h-72 w-72 rounded-full bg-accent opacity-10 blur-3xl" />
        <header className="relative flex items-center justify-between gap-3 px-4 md:px-6 py-3 max-w-7xl mx-auto w-full">
          <Logo size="md" tone="hero" />
          <div className="flex items-center gap-2">
            {session ? (
              <button onClick={() => navigate('/perfil')} className="inline-flex items-center gap-2 min-h-touch px-3 rounded-card bg-card text-text text-sm font-semibold shadow-card max-w-[11rem]" aria-label="Ir a mi perfil">
                <UserRound size={16} className="text-primary shrink-0" aria-hidden="true" /><span className="truncate">{session.user}</span>
              </button>
            ) : ACCOUNTS_ENABLED && (
              <button onClick={() => setLogin(true)} className="inline-flex items-center gap-2 min-h-touch px-3 rounded-card border-2 border-on-hero text-on-hero text-sm font-semibold hover:bg-on-hero hover:text-hero-from transition-colors duration-fast">
                <LogIn size={16} aria-hidden="true" /><span className="hidden sm:inline">Iniciar sesión</span><span className="sm:hidden">Entrar</span>
              </button>
            )}
            <ThemeToggle compact />
          </div>
        </header>
        <div className="relative max-w-7xl mx-auto w-full px-4 md:px-6 pt-2 pb-6 lg:pb-8 grid gap-4 lg:grid-cols-[1fr_auto] lg:items-end animate-fade-up">
          <div>
            <p className="inline-flex items-center gap-2 rounded-full border border-on-hero px-3 py-1 text-xs font-semibold mb-3"><MapPin size={14} aria-hidden="true" />Lambayeque, Perú</p>
            <h1 className="text-3xl lg:text-5xl font-bold leading-[1.08] mb-2">Tu comunidad, mejor informada.</h1>
            <p className="text-sm lg:text-base max-w-2xl"><span className="font-semibold text-accent">Tú reportas. La comunidad confirma.</span> Emergencias e inundaciones en un solo mapa, con la fuente y la fecha de cada dato.</p>
          </div>
          <div className="flex flex-nowrap items-center gap-2 lg:gap-3">
            <button onClick={onReport} className="flex-1 lg:flex-none inline-flex items-center justify-center gap-2 min-h-12 px-4 lg:px-7 rounded-card font-semibold text-sm lg:text-base whitespace-nowrap bg-gradient-brand text-primary-fg shadow-glow hover:brightness-110 hover:-translate-y-0.5 active:translate-y-0 transition-transform duration-fast">
              <Plus size={18} aria-hidden="true" />Reportar un incidente
            </button>
            <button onClick={onMap} className="shrink-0 inline-flex items-center justify-center gap-2 min-h-12 px-4 lg:px-6 rounded-card font-semibold text-sm lg:text-base whitespace-nowrap text-on-hero border-2 border-on-hero hover:bg-on-hero hover:text-hero-from transition-colors duration-fast">
              <Map size={18} aria-hidden="true" />Ver mapa
            </button>
          </div>
        </div>
      </section>

      <main className="flex-1 w-full min-w-0 max-w-7xl mx-auto px-4 md:px-6 py-5 grid grid-cols-1 gap-5 [&>*]:min-w-0">
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-[minmax(0,1fr)_21rem] [&>*]:min-w-0">
          <section aria-label="Mapa de incidentes y reportes" className="relative isolate rounded-xl2 overflow-hidden border border-border shadow-card-hover bg-card h-[58dvh] min-h-[22rem] lg:h-[min(70dvh,40rem)]">
            <MapView incidents={incidents} reports={onMapReports} view={LAMBAYEQUE_VIEW} center={LAMBAYEQUE_VIEW.center} zoom={10} interactive={wide} zoomPosition="topleft"
              onOpenIncident={() => navigate('/mapa')} onSelectReport={openReport} />
            <div className="absolute z-map-ui top-3 left-3 right-3 lg:left-14 flex flex-wrap gap-2 pointer-events-none">
              <span className="inline-flex items-center gap-1.5 rounded-full bg-card text-text text-xs font-semibold px-3 py-1.5 shadow-card"><Radio size={12} className="text-high" aria-hidden="true" />{abiertas} emergencias abiertas</span>
              <span className="trama-legend inline-flex items-center gap-1.5 rounded-full bg-card text-text text-xs font-semibold pl-1.5 pr-3 py-1 shadow-card"><span className="trama-marker neutral is-report is-pending" aria-hidden="true"><svg viewBox="0 0 24 24" width="12" height="12" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" dangerouslySetInnerHTML={{ __html: STATE_GLYPH.pending }} /></span>{pendientes} pendientes de confirmar</span>
              <span className="trama-legend inline-flex items-center gap-1.5 rounded-full bg-card text-text text-xs font-semibold pl-1.5 pr-3 py-1 shadow-card"><span className="trama-marker neutral is-report is-confirmed" aria-hidden="true"><svg viewBox="0 0 24 24" width="12" height="12" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" dangerouslySetInnerHTML={{ __html: STATE_GLYPH.confirmed }} /></span>{confirmados} confirmados</span>
            </div>
            <MapLegend defaultOpen={false} />
            {!wide && <button onClick={onMap} className="absolute inset-0 z-map-ui bg-transparent" aria-label="Abrir el mapa completo" />}
          </section>

          <aside aria-label="Resumen" className="grid gap-3 content-start">
            <div className="grid grid-cols-1 sm:grid-cols-3 lg:grid-cols-1 gap-3">
              <StatCard compact tone="high" icon={<Layers size={18} />} value={abiertas} title="Emergencias abiertas" note="Registros oficiales" onClick={onMap} />
              <StatCard compact tone="amber" icon={<Megaphone size={18} />} value={avisos} title="Avisos preventivos" note="Vigentes esta temporada" onClick={onMap} />
              <StatCard compact tone="primary" icon={<Clock size={18} />} value={pendientes} title="Pendientes de confirmar" note={`${confirmados} ya confirmados`} onClick={onMap} />
            </div>
            <Card as="section" padding="sm">
              <div className="flex items-center justify-between px-1 pb-2">
                <h2 className="text-sm font-semibold text-text">Últimos reportes</h2>
                <button onClick={onMap} className="text-xs font-semibold text-primary min-h-touch px-1">Ver todos</button>
              </div>
              <ul className="grid gap-1.5">
                {latest.length === 0 && <li className="text-xs text-text-soft px-1 pb-2">Aún no hay reportes vecinales. Sé la primera persona en reportar.</li>}
                {latest.map((r, n) => <li key={r.createdAt ?? n}><ReportRow r={r} onClick={() => openReport(r)} /></li>)}
              </ul>
            </Card>
          </aside>
        </div>

        <section aria-labelledby="info-comprobable">
          <h2 id="info-comprobable" className="text-xl font-bold text-text mb-1">Información que puedes comprobar</h2>
          <p className="text-sm text-text-soft mb-4 max-w-2xl">Trama no reemplaza a los servicios de emergencia. Reúne lo que ya existe y te muestra de dónde viene.</p>
          <ul className="grid gap-4 md:grid-cols-3 stagger">
            {FEATURES.map(({ Icon, tone, t, d }) => (
              <li key={t} className="rounded-card border border-border bg-card p-5 shadow-card hover:shadow-card-hover hover:-translate-y-0.5 transition-[transform,box-shadow] duration-base">
                <IconChip tone={tone} size="lg" className="mb-3"><Icon size={24} /></IconChip>
                <h3 className="text-base font-semibold text-text mb-1">{t}</h3>
                <p className="text-sm text-text-soft">{d}</p>
              </li>
            ))}
          </ul>
        </section>
        <p className="text-xs text-text-soft">Consultar no requiere cuenta. Tu ubicación solo se usa para mostrar y enviar reportes. · Lambayeque, Perú · Hackathon Kirothon · AWS User Group Chiclayo</p>
      </main>
      {login && <SessionModal onClose={() => setLogin(false)} onSignedIn={() => setLogin(false)} />}
    </div>
  );
}
