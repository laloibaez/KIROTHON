import { lazy, Suspense, useCallback, useEffect, useMemo, useState } from 'react';
import { BottomNav, NavTab } from './components/BottomNav';
import { TopBar } from './components/TopBar';
import { EnvErrorScreen } from './components/EnvErrorScreen';
import Welcome from './pages/Welcome';
import MapPage from './pages/MapPage';
import Monitor from './pages/Monitor';
import IncidentDetail from './pages/IncidentDetail';
import ReportFlow from './pages/ReportFlow';
import { HelpPage, PendingPage } from './pages/SecondaryPages';
import { AlertsPage } from './pages/AlertsPage';
import { ProfilePage } from './pages/Profile';
import { Toast } from './components/Toast';
import { useAdminAlerts } from './lib/alerts';
import { inZone, useZoneFilter } from './lib/zones';
import MyRequests from './pages/MyRequests';
import SessionModal from './components/SessionModal';
import { useSession } from './lib/session';
import Prevention from './pages/Prevention';
import { useScope } from './hooks/useScope';
import { useIncidents, usePublicReports, useMediaQuery, useOnline, useSourceStatus } from './hooks/useApp';
import { usePath, navigate, match } from './router';
import { missingCitizenEnv } from './config';
import { countPending, QUEUE_EVENT } from './lib/offlineQueue';
import { flushQueue } from './lib/submitReport';
import { IncidentSummary } from './types';

// Panel de autoridades: bundle aparte, solo se descarga al entrar a /autoridades.
const AuthorityApp = lazy(() => import('./authority/AuthorityApp'));

function usePendingCount() {
  const [n, setN] = useState(0);
  const refresh = useCallback(() => { countPending().then(setN).catch(() => setN(0)); }, []);
  useEffect(() => { refresh(); window.addEventListener(QUEUE_EVENT, refresh); return () => window.removeEventListener(QUEUE_EVENT, refresh); }, [refresh]);
  return { n, refresh };
}

export default function App() {
  const path = usePath();
  // /admin ya no existe: es el mismo panel. Se conserva ?alerta=<id> para abrir la alerta a corregir.
  useEffect(() => {
    if (path !== '/admin' && !path.startsWith('/admin/')) return;
    const alerta = new URLSearchParams(window.location.search).get('alerta');
    navigate(alerta ? `/autoridades/alertas?alerta=${encodeURIComponent(alerta)}` : '/autoridades', { replace: true });
  }, [path]);
  if (path === '/admin' || path.startsWith('/admin/')) return null;
  if (path === '/autoridades' || path.startsWith('/autoridades/')) {
    return (
      <Suspense fallback={<p className="p-6 text-sm text-text-soft" role="status">Cargando…</p>}>
        <AuthorityApp />
      </Suspense>
    );
  }
  return <CitizenApp path={path} />;
}

function CitizenApp({ path }: { path: string }) {
  const missing = missingCitizenEnv();
  const wide = useMediaQuery('(min-width: 768px)');
  const online = useOnline();
  const scope = useScope();
  const incidents = useIncidents(scope);
  const reports = usePublicReports();
  const source = useSourceStatus();
  const pending = usePendingCount();
  const session = useSession();
  const [gate, setGate] = useState<'closed' | 'account'>('closed');
  // Alertas de las autoridades: una sola conexión en tiempo real para toda la app, con aviso en cualquier pantalla.
  const zoneFilter = useZoneFilter();
  const alertsFeed = useAdminAlerts(zoneFilter);
  const [alertToast, setAlertToast] = useState<string | null>(null);
  // Mapa y monitor respetan el filtro de zona (departamento → provincia → distrito).
  const zoneIncidents = useMemo(() => incidents.items.filter(i => inZone(i.zoneUbigeo, zoneFilter)), [incidents.items, zoneFilter]);
  const zoneReports = useMemo(() => reports.items.filter(r => inZone(r.zoneUbigeo, zoneFilter)), [reports.items, zoneFilter]);
  useEffect(() => { if (alertsFeed.fresh) { setAlertToast(alertsFeed.fresh.title); alertsFeed.clearFresh(); } }, [alertsFeed.fresh]); // eslint-disable-line react-hooks/exhaustive-deps

  // Reintento automático de la cola: al recuperar conexión y cada 30 s.
  useEffect(() => {
    const tick = () => { if (navigator.onLine) void flushQueue().then(r => { if (r.sent) { pending.refresh(); void reports.refresh(); } }); };
    tick();
    const id = setInterval(tick, 30000);
    return () => clearInterval(id);
  }, [online]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => { document.title = 'Trama · Emergencias e inundaciones'; }, []);

  if (missing.length) return <EnvErrorScreen missing={missing} />;

  const open = (i: IncidentSummary) => navigate(`/incidentes/${encodeURIComponent(i.slug || i.incidentId)}`);
  const inc = match('/incidentes/:id', path);

  if (path === '/') return <Welcome incidents={incidents.items} reports={zoneReports} onMap={() => navigate('/mapa')} onReport={() => navigate('/reportar')} />;

  let content: JSX.Element;
  let tab: NavTab | null = null;
  if (inc) {
    tab = 'mapa';
    content = <IncidentDetail id={inc.id} onBack={() => (window.history.length > 1 ? window.history.back() : navigate('/mapa'))} backLabel={wide ? 'Volver al monitor' : 'Volver al mapa'} />;
  } else if (path === '/mapa') {
    tab = 'mapa';
    content = wide
      ? <Monitor incidents={zoneIncidents} reports={zoneReports} error={incidents.error} updatedAt={incidents.updatedAt} source={source} onRefresh={() => { void incidents.refresh(); void reports.refresh(); }} onOpen={open} />
      : <MapPage incidents={zoneIncidents} reports={zoneReports} error={incidents.error} onOpen={open} />;
  } else if (path === '/reportar') {
    content = <ReportFlow onExit={() => navigate('/mapa')} onOpenMap={() => { void reports.refresh(); navigate('/mapa'); }} onQueued={pending.refresh} onLogin={() => setGate('account')} />;
  } else if (path === '/alertas') {
    tab = 'alertas'; content = <AlertsPage feed={alertsFeed} incidents={incidents.items} reports={reports.items} onOpen={open} onLogin={() => setGate('account')} />;
  } else if (path === '/prevencion') {
    tab = 'ayuda'; content = <Prevention onMap={() => navigate('/mapa')} />;
  } else if (path === '/ayuda') {
    tab = 'ayuda'; content = <HelpPage />;
  } else if (path === '/perfil') {
    tab = 'perfil'; content = <ProfilePage pending={pending.n} onPending={() => navigate('/pendientes')} onAccount={() => setGate('account')} />;
  } else if (path === '/mis-solicitudes') {
    tab = 'perfil'; content = <MyRequests onBack={() => navigate('/perfil')} onOpenIncident={id => navigate(`/incidentes/${encodeURIComponent(id)}`)} />;
  } else if (path === '/pendientes') {
    tab = 'perfil'; content = <PendingPage onBack={() => navigate('/perfil')} onChanged={pending.refresh} />;
  } else {
    content = (
      <div className="max-w-lg mx-auto px-4 py-10 text-center">
        <h1 className="text-xl font-bold text-text">Página no encontrada</h1>
        <button onClick={() => navigate('/mapa')} className="mt-4 text-primary font-semibold min-h-touch">Ir al mapa</button>
      </div>
    );
  }

  const tabHref: Record<NavTab, string> = { mapa: '/mapa', alertas: '/alertas', reportar: '/reportar', ayuda: '/ayuda', perfil: '/perfil' };

  const gates = (
    <>
      {gate === 'account' && <SessionModal onClose={() => setGate('closed')} onSignedIn={() => setGate('closed')} />}
      {alertToast && <Toast message={`Nueva alerta: ${alertToast}`} actionLabel={path === '/alertas' ? undefined : 'Ver'} onAction={() => navigate('/alertas')} onDismiss={() => setAlertToast(null)} duration={9000} />}
    </>
  );

  if (wide) {
    const nav = [
      { id: 'mapa', label: 'Monitor', href: '/mapa' },
      { id: 'alertas', label: 'Alertas', href: '/alertas' },
      { id: 'reportar', label: 'Reportar incidente', href: '/reportar' },
      { id: 'prevencion', label: 'Qué hacer', href: '/prevencion' },
      { id: 'ayuda', label: 'Puntos de ayuda', href: '/ayuda' },
      { id: 'perfil', label: pending.n ? `Perfil (${pending.n})` : 'Perfil', href: '/perfil' },
    ];
    return (
      <div className="min-h-[100dvh] flex flex-col">
        <TopBar nav={nav} active={path === '/reportar' ? 'reportar' : path === '/prevencion' ? 'prevencion' : tab ?? undefined} onNavigate={navigate}
          subtitle={<span className="hidden lg:inline">Lambayeque, Perú</span>} />
        <main className="flex-1"><div key={path} className="animate-fade-up">{content}</div></main>
        {gates}
      </div>
    );
  }

  return (
    <div className="min-h-[100dvh]">
      <main><div key={path} className="animate-fade-in">{content}</div></main>
      {gates}
      {path !== '/reportar' && <BottomNav active={tab} onChange={t => navigate(tabHref[t])} badge={{ perfil: pending.n }} />}
    </div>
  );
}
