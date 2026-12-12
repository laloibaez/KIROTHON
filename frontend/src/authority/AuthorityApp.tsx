/**
 * Panel ÚNICO de autoridades y administración (carga diferida en /autoridades; /admin redirige aquí).
 * Un solo inicio de sesión (lib/session.ts) y un solo menú: lateral en PC, desplegable en celular.
 * Qué ve cada cuenta lo decide su grupo de Cognito (access.ts); el servidor valida cada ruta.
 *  - «Crear reporte» (pestaña Reportes) crea un INCIDENTE reportado por el personal.
 *  - «Enviar aviso» (pestaña Alertas) crea una ALERTA para la gente de una o varias zonas.
 * No hay enlace desde la app ciudadana salvo para cuentas del personal. noindex.
 */
import { FormEvent, useEffect, useMemo, useRef, useState } from 'react';
import { ArrowLeft, LogIn, LogOut, CircleCheck, RefreshCw, Plus, Trash2, Camera, Siren, Inbox, Eye, BadgeCheck, Route, AlertTriangle, Wifi, WifiOff, MapPin, Pencil, History as HistoryIcon, FilePlus2, Ban, Menu, X, Lock } from 'lucide-react';
import { Logo } from '../components/Logo';
import { Button } from '../components/Button';
import { Card } from '../components/Card';
import { Badge } from '../components/Badge';
import { PriorityBadge } from '../components/PriorityBadge';
import { Toast } from '../components/Toast';
import { ThemeToggle } from '../components/ThemeToggle';
import { EnvErrorScreen } from '../components/EnvErrorScreen';
import { EmptyState } from '../components/EmptyState';
import { PageHeader } from '../components/PageHeader';
import { IconChip } from '../components/IconChip';
import { MapView, LAMBAYEQUE_VIEW } from '../components/MapView';
import { TwoPointMap } from '../components/TwoPointMap';
import { StatCard } from '../components/StatCard';
import { MapShell, MapLegend, ZoneMenu } from '../components/MapShell';
import { inZone, useZones, zoneView } from '../lib/zones';
import { FilterChips, Chip } from '../components/FilterChips';
import { isCurrentYear } from '../lib/season';
import { missingAuthorityEnv } from '../config';
import { signIn, signOut, useSession, isStaff, Session } from '../lib/session';
import { request, ApiError, errorText } from '../lib/api';
import { reportPriority, timeAgo, formatDateTime, distanceMeters } from '../lib/priority';
import { reportConfidence, evaluationLabel } from '../lib/confidence';
import { SAMPLE_HELP_POINTS, HelpPoint } from '../lib/sampleData';
import { navigate, usePath } from '../router';
import { useReportsFeed, AReport, FeedStatus } from './useReportsFeed';
import { CreateReportModal, EditForm, HistoryList, PhotoThumb } from './ReportTools';
import { idToken } from './token';
import { SECTIONS, Section, ROLE_LABEL, canSee, sectionFor } from './access';
import OfficialIncidents from './OfficialIncidents';
import AlertsSection from './AlertsSection';
import AdminUsers from './AdminUsers';
import { ReportStatus, ReportType, TYPE_LABELS, REPORT_STATUS_LABELS, PHOTO_STATUS_LABELS, PublicReport } from '../types';

function useNoIndex() {
  useEffect(() => {
    const m = document.createElement('meta');
    m.name = 'robots'; m.content = 'noindex, nofollow';
    document.head.appendChild(m);
    const prevTitle = document.title;
    document.title = 'Trama · Autoridades';
    return () => { m.remove(); document.title = prevTitle; };
  }, []);
}

export default function AuthorityApp() {
  useNoIndex();
  const missing = missingAuthorityEnv();
  const session = useSession();
  if (missing.length) return <EnvErrorScreen missing={missing} />;
  if (!session) return <Login />;
  // Cuenta ciudadana: mensaje claro, nunca una pantalla vacía.
  if (!isStaff(session.role)) return <NoAccess session={session} />;
  return <Panel session={session} />;
}

const AuthShell = ({ children }: { children: React.ReactNode }) => (
  <div className="min-h-[100dvh] flex flex-col items-center justify-center px-4 bg-gradient-hero hero-weave">
    <div className="absolute top-3 right-3"><ThemeToggle compact /></div>
    <Logo size="lg" tone="hero" className="mb-6 animate-fade-up" />
    {children}
  </div>
);

/** Único inicio de sesión: sirve para autoridades y administración. */
function Login() {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setError(''); setBusy(true);
    try { await signIn(email.trim(), password); } catch (err) { setError(errorText(err)); } finally { setBusy(false); }
  };
  const field = 'w-full rounded-card border border-border bg-card text-text px-3 min-h-touch text-sm';
  return (
    <AuthShell>
      <Card padding="lg" className="w-full max-w-sm shadow-card-hover animate-fade-up">
        <h1 className="text-xl font-bold mb-1 text-text">Acceso de autoridades</h1>
        <p className="text-sm mb-4 text-text-soft">Solo personal autorizado. Las cuentas de administración entran aquí también.</p>
        <form onSubmit={submit} className="grid gap-3">
          <label className="grid gap-1 text-sm text-text">Correo electrónico
            <input type="email" required autoComplete="username" value={email} onChange={e => setEmail(e.target.value)} className={field} disabled={busy} />
          </label>
          <label className="grid gap-1 text-sm text-text">Contraseña
            <input type="password" required autoComplete="current-password" value={password} onChange={e => setPassword(e.target.value)} className={field} disabled={busy} />
          </label>
          {error && <p role="alert" className="text-sm rounded-card p-2 bg-high-bg text-high-fg">{error}</p>}
          <Button type="submit" size="lg" fullWidth loading={busy}><LogIn size={16} aria-hidden="true" />Ingresar</Button>
        </form>
        <button onClick={() => navigate('/')} className="mt-3 flex items-center gap-1 text-sm min-h-touch text-text-soft"><ArrowLeft size={14} aria-hidden="true" />Ir a Trama</button>
      </Card>
    </AuthShell>
  );
}

/** Cuenta sin grupo de personal (p. ej. ciudadana) que entra a /autoridades. */
function NoAccess({ session }: { session: Session }) {
  return (
    <AuthShell>
      <Card padding="lg" className="w-full max-w-sm shadow-card-hover animate-fade-up grid gap-3 text-center justify-items-center" >
        <IconChip size="lg" tone="amber"><Lock size={22} /></IconChip>
        <h1 className="text-lg font-bold text-text">Esta cuenta no tiene acceso al panel</h1>
        <p role="alert" className="text-sm text-text-soft">La cuenta <strong className="text-text break-all">{session.user}</strong> es {ROLE_LABEL[session.role].toLowerCase()}. El panel es solo para autoridades y administración. Si debería entrar, pide a un administrador que te asigne el grupo.</p>
        <div className="grid gap-2 w-full">
          <Button fullWidth onClick={signOut}><LogOut size={16} aria-hidden="true" />Salir y usar otra cuenta</Button>
          <Button variant="ghost" fullWidth onClick={() => navigate('/')}>Ir a Trama</Button>
        </div>
      </Card>
    </AuthShell>
  );
}

/** Sección existente pero sin permiso para esta cuenta (llegó por enlace o teclado). */
function NoPermission({ section }: { section: Section }) {
  return (
    <div className="max-w-xl mx-auto"><EmptyState icon={<Lock size={26} />} title={`Sin permiso para «${section.label}»`}
      text="Tu cuenta es de autoridad: esta sección es solo para administración. Si la necesitas, pide a un administrador que te dé acceso."
      action={<Button variant="secondary" onClick={() => navigate('/autoridades')}>Ir a Reportes</Button>} /></div>
  );
}

const STATUS_TEXT: Record<FeedStatus, string> = { live: 'En vivo', connecting: 'Conectando…', reconnecting: 'Reconectando…', polling: 'Actualización cada 15 s' };
function LiveStatus({ status }: { status: FeedStatus }) {
  const on = status === 'live';
  return (
    <span role="status" className={`inline-flex items-center gap-1 px-2 py-1 rounded-full font-semibold ${on ? 'bg-verified-bg text-verified-fg' : 'bg-amber-bg text-amber-fg'}`}>
      {on ? <Wifi size={12} aria-hidden="true" /> : <WifiOff size={12} aria-hidden="true" />}{STATUS_TEXT[status]}
    </span>
  );
}

/** Menú: lista de secciones + cuenta. Se usa en la barra lateral (PC) y en el cajón (celular). */
function NavList({ items, active, session, onGo }: { items: Section[]; active: string; session: Session; onGo: (href: string) => void }) {
  return (
    <div className="flex flex-col h-full min-h-0">
      <nav aria-label="Secciones del panel" className="flex-1 min-h-0 overflow-y-auto p-3 grid gap-1 content-start">
        {items.map(s => {
          const on = s.id === active;
          return (
            <button key={s.id} onClick={() => onGo(s.href)} aria-current={on ? 'page' : undefined}
              className={`flex items-center gap-3 px-3 min-h-touch rounded-card text-sm font-semibold text-left transition-colors duration-fast ${on ? 'text-primary bg-primary-soft' : 'text-text-soft hover:text-text hover:bg-bg'}`}>
              <s.Icon size={18} aria-hidden="true" className="shrink-0" /><span className="truncate">{s.label}</span>
            </button>
          );
        })}
      </nav>
      <div className="shrink-0 border-t border-border p-3 grid gap-2">
        <div className="min-w-0 px-1">
          <p className="text-xs font-semibold text-text truncate" title={session.user}>{session.user}</p>
          <Badge variant={session.role === 'admin' ? 'primary' : 'amber'}>{ROLE_LABEL[session.role]}</Badge>
        </div>
        <div className="flex items-center justify-between gap-2"><ThemeToggle compact /></div>
        <Button variant="ghost" size="sm" fullWidth onClick={() => onGo('/')}><ArrowLeft size={14} aria-hidden="true" />Ir a Trama</Button>
        <Button variant="secondary" size="sm" fullWidth onClick={signOut}><LogOut size={14} aria-hidden="true" />Salir</Button>
      </div>
    </div>
  );
}

function Panel({ session }: { session: Session }) {
  const path = usePath();
  const segment = path.split('/')[2] ?? '';
  const section = sectionFor(segment);
  const items = useMemo(() => SECTIONS.filter(s => canSee(s, session.role)), [session.role]);
  const [drawer, setDrawer] = useState(false);
  const onLogout = signOut;
  const { items: reports, setItems, loading, error, updatedAt, status, fresh, clearFresh, refresh } = useReportsFeed(onLogout);

  // Dirección desconocida → Reportes. El cajón se cierra al navegar y con Escape.
  useEffect(() => { if (!section) navigate('/autoridades', { replace: true }); }, [section]);
  useEffect(() => { setDrawer(false); }, [path]);
  useEffect(() => {
    if (!drawer) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') setDrawer(false); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [drawer]);
  if (!section) return null;

  const allowed = canSee(section, session.role);
  const usesReports = section.id === 'reportes' || section.id === 'estadisticas' || section.id === 'historial';
  const go = (href: string) => { setDrawer(false); navigate(href); };

  let body: JSX.Element;
  if (!allowed) body = <NoPermission section={section} />;
  else if (section.id === 'reportes') body = <Reports items={reports} setItems={setItems} onLogout={onLogout} fresh={fresh} clearFresh={clearFresh} loadError={error} loading={loading} status={status} updatedAt={updatedAt} onRefresh={() => { void refresh(true); }} />;
  else if (section.id === 'incidentes') body = <OfficialIncidents onOpen={id => navigate(`/incidentes/${encodeURIComponent(id)}`)} />;
  else if (section.id === 'alertas') body = <AlertsSection />;
  else if (section.id === 'usuarios') body = <AdminUsers />;
  else if (section.id === 'estadisticas') body = <Stats items={reports} />;
  else if (section.id === 'historial') body = <History items={reports} />;
  else body = <HelpManage />;

  return (
    <div className="min-h-[100dvh] lg:flex">
      {/* PC: menú lateral fijo */}
      <aside aria-label="Menú del panel" className="hidden lg:flex flex-col w-60 shrink-0 sticky top-0 h-[100dvh] surface-glass border-r border-border">
        <button onClick={() => go('/autoridades')} aria-label="Ir al inicio del panel" className="shrink-0 min-h-touch flex items-center gap-3 px-4 py-3 border-b border-border">
          <Logo size="md" /><span className="text-sm text-text-soft border-l border-border pl-3">Panel</span>
        </button>
        <NavList items={items} active={section.id} session={session} onGo={go} />
      </aside>

      <div className="flex-1 min-w-0 flex flex-col">
        {/* Celular: barra con botón de menú */}
        <header className="lg:hidden sticky top-0 z-nav surface-glass flex items-center gap-3 px-3 py-2 border-b border-border">
          <button onClick={() => setDrawer(true)} aria-label="Abrir menú" aria-expanded={drawer} aria-controls="menu-panel" className="min-h-touch min-w-touch flex items-center justify-center rounded-card text-text hover:bg-bg"><Menu size={22} aria-hidden="true" /></button>
          <Logo size="md" />
          <span className="text-sm font-semibold text-text-soft truncate border-l border-border pl-3">{section.label}</span>
        </header>
        {drawer && (
          <div className="lg:hidden fixed inset-0 z-modal" role="dialog" aria-modal="true" aria-label="Menú del panel">
            <button aria-label="Cerrar menú" onClick={() => setDrawer(false)} className="absolute inset-0 bg-black/50 animate-fade-in" />
            <div id="menu-panel" className="absolute inset-y-0 left-0 w-[min(18rem,85vw)] bg-card border-r border-border shadow-card-hover flex flex-col animate-fade-in">
              <div className="shrink-0 flex items-center justify-between px-4 py-2 border-b border-border">
                <Logo size="md" />
                <button onClick={() => setDrawer(false)} aria-label="Cerrar menú" className="min-h-touch min-w-touch flex items-center justify-center text-text-soft"><X size={20} aria-hidden="true" /></button>
              </div>
              <NavList items={items} active={section.id} session={session} onGo={go} />
            </div>
          </div>
        )}

        <main className={`flex-1 min-w-0 w-full ${section.id === 'reportes' && allowed ? '' : 'max-w-7xl mx-auto px-4 md:px-6 py-5'}`}>
          {!(section.id === 'reportes' && allowed) && <PageHeader title={section.title} sub={section.sub} icon={<section.Icon size={26} />} />}
          {allowed && usesReports && section.id !== 'reportes' && (
            <div className="flex flex-wrap items-center justify-between gap-3 my-3">
              <div className="flex flex-wrap items-center gap-2 text-xs text-text-soft">
                <LiveStatus status={status} />
                <span>Actualizado: {updatedAt ? updatedAt.toLocaleTimeString('es-PE') : '—'} · {reports.length} reportes</span>
              </div>
              <Button variant="secondary" size="sm" onClick={() => { void refresh(true); }} loading={loading}><RefreshCw size={14} aria-hidden="true" />Actualizar</Button>
            </div>
          )}
          {allowed && usesReports && error && (
            <div role="alert" className={`text-sm rounded-card p-3 mb-4 bg-high-bg text-high-fg flex flex-wrap items-center justify-between gap-2 ${section.id === 'reportes' ? 'mx-3 md:mx-4 mt-3' : ''}`}>
              <span className="flex items-center gap-2"><AlertTriangle size={16} aria-hidden="true" />{error}</span>
              <Button variant="secondary" size="sm" onClick={() => { void refresh(true); }} loading={loading}>Reintentar</Button>
            </div>
          )}
          <div className={section.id === 'reportes' && allowed ? '' : 'mt-4'}>{body}</div>
        </main>
      </div>
    </div>
  );
}

const NEW_WINDOW_MS = 10 * 60_000;
const isNewReport = (r: AReport) => Date.now() - new Date(r.createdAt).getTime() < NEW_WINDOW_MS;
const zoneLabel = (r: AReport) => (r.zoneDistrito ? `${r.zoneDistrito} · ${r.zoneProvincia}` : 'Sin zona');

function Reports({ items, setItems, onLogout, fresh, clearFresh, loadError, loading, status, updatedAt, onRefresh }: {
  items: AReport[]; setItems: (f: (p: AReport[]) => AReport[]) => void; onLogout: () => void;
  fresh: AReport | null; clearFresh: () => void; loadError: string; loading: boolean;
  status: FeedStatus; updatedAt: Date | null; onRefresh: () => void;
}) {
  const [selId, setSelId] = useState<string | null>(null);
  const [toast, setToast] = useState<{ msg: string; undo?: () => void; label?: string } | null>(null);
  const [err, setErr] = useState('');
  const [filter, setFilter] = useState<'open' | 'all' | ReportStatus>('all');
  const [creating, setCreating] = useState(false);
  const [order, setOrder] = useState<'recent' | 'urgency'>('recent');
  const [zone, setZone] = useState('');
  const zones = useZones();
  const current = useMemo(() => items.filter(r => isCurrentYear(r.createdAt) && inZone(r.zoneUbigeo, zone)), [items, zone]);
  const all = useMemo(() => [...current].sort((a, b) => order === 'urgency'
    ? (b.urgency ?? 0) - (a.urgency ?? 0) || b.createdAt.localeCompare(a.createdAt)
    : b.createdAt.localeCompare(a.createdAt)), [current, order]);
  // Aviso cuando llega un reporte nuevo por WebSocket: «Ver» lo selecciona y lo muestra en el mapa.
  useEffect(() => {
    if (!fresh) return;
    const id = fresh.reportId;
    setToast({ msg: `Nuevo reporte en ${fresh.zoneDistrito ?? 'zona sin identificar'}`, label: 'Ver', undo: () => { setFilter('open'); setOrder('recent'); setSelId(id); } });
    clearFresh();
  }, [fresh, clearFresh]);
  const sorted = useMemo(() => all.filter(r => filter === 'all' ? true : filter === 'open' ? r.status === 'new' || r.status === 'classified' : r.status === filter), [all, filter]);
  const sel = sorted.find(r => r.reportId === selId) ?? null;
  // «Visto»: la primera vez que una autoridad abre el detalle, el servidor guarda la hora (nunca la sobrescribe).
  // Quien reportó la ve en «Mis reportes». Se pide una sola vez por reporte y sesión.
  const askedSeen = useRef(new Set<string>());
  const selReportId = sel?.reportId;
  useEffect(() => {
    if (!sel || askedSeen.current.has(sel.reportId)) return;
    const { reportId, createdAt } = sel;
    askedSeen.current.add(reportId);
    void (async () => {
      try {
        const r = await request<{ firstSeenAt: string | null }>(`/authority/reports/${encodeURIComponent(reportId)}/seen`, {
          method: 'POST', token: await idToken(), headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ createdAt }),
        });
        if (r.firstSeenAt) setItems(prev => prev.map(x => (x.reportId === reportId ? { ...x, firstSeenAt: r.firstSeenAt! } : x)));
      } catch (e) {
        if (e instanceof ApiError && e.status === 401) { onLogout(); return; }
        askedSeen.current.delete(reportId);   // se reintenta la próxima vez que abra el detalle
      }
    })();
  }, [selReportId]); // eslint-disable-line react-hooks/exhaustive-deps
  const count = (f: (r: AReport) => boolean) => all.filter(f).length;
  const chips: Chip<'open' | 'all' | ReportStatus>[] = [
    { id: 'open', label: 'Por atender', count: count(r => r.status === 'new' || r.status === 'classified') },
    { id: 'attended', label: 'Atendidos', count: count(r => r.status === 'attended') },
    { id: 'resolved', label: 'Resueltos', count: count(r => r.status === 'resolved') },
    { id: 'discarded', label: 'Descartados', count: count(r => r.status === 'discarded') },
    { id: 'all', label: 'Todos', count: all.length },
  ];
  const asPublic: PublicReport[] = sorted.map(r => ({ type: r.type ?? null, urgency: r.urgency ?? null, status: r.status, createdAt: r.createdAt, lat: r.latitude, lng: r.longitude }));

  const patch = async (r: AReport, status: 'attended' | 'resolved'): Promise<boolean> => {
    try {
      const updated = await request<AReport>(`/reports/${encodeURIComponent(r.reportId)}`, {
        method: 'PATCH', token: await idToken(), headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ status, createdAt: r.createdAt }),
      });
      setItems(prev => prev.map(x => (x.reportId === r.reportId ? { ...x, ...updated } : x)));
      setErr('');
      return true;
    } catch (e) {
      if (e instanceof ApiError && e.status === 401) { onLogout(); return false; }
      setErr(`No se guardó el cambio: ${errorText(e)}`);
      return false;
    }
  };
  const change = async (r: AReport, status: 'attended' | 'resolved') => {
    if (!(await patch(r, status))) return;
    setToast(status === 'resolved'
      ? { msg: 'Marcado como resuelto', undo: () => { void patch(r, 'attended').then(ok => ok && setToast({ msg: 'Devuelto a Atendido' })); } }
      : { msg: 'Marcado como atendido' });
  };

  const onCreated = (r: AReport) => {
    setItems(prev => [r, ...prev.filter(x => x.reportId !== r.reportId)]);
    setCreating(false); setFilter('all'); setSelId(r.reportId);
    setToast({ msg: 'Reporte creado' });
  };
  const onEdited = (r: AReport) => {
    setItems(prev => prev.map(x => (x.reportId === r.reportId ? { ...x, ...r, photoUrl: x.photoUrl } : x)));
    setToast({ msg: r.status === 'discarded' ? 'Reporte descartado (no se borró)' : 'Cambios guardados' });
  };


  // En celular el panel queda debajo del mapa: al elegir un reporte se muestra su ficha.
  useEffect(() => {
    if (selId && !window.matchMedia('(min-width: 1024px)').matches) document.querySelector('aside[aria-label="Reportes"]')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }, [selId]);
  const view = zoneView(zones, zone) ?? { center: LAMBAYEQUE_VIEW.center, zoom: 12 };
  const orderBtn = (id: 'recent' | 'urgency', label: string) => (
    <button onClick={() => setOrder(id)} aria-pressed={order === id} className={`min-h-touch px-3 rounded-full text-xs font-semibold ${order === id ? 'bg-primary text-primary-fg' : 'border border-border bg-card text-text'}`}>{label}</button>
  );

  return (
    <>
      {creating && <CreateReportModal onClose={() => setCreating(false)} onCreated={onCreated} onLogout={onLogout} />}
      <MapShell
        className="lg:!h-[max(36rem,100dvh)]"
        panelLabel="Reportes"
        toolbar={<>
          <div className="mr-1 min-w-0">
            <h1 className="text-base font-bold text-text leading-tight">Reportes</h1>
            <p className="text-xs text-text-soft hidden xl:block">Todos los reportes ciudadanos y los creados por el personal, en lista y mapa.</p>
          </div>
          <LiveStatus status={status} />
          <span className="text-xs text-text-soft hidden md:inline">Actualizado: {updatedAt ? updatedAt.toLocaleTimeString('es-PE') : '—'} · {items.length} reportes</span>
          <div className="ml-auto flex flex-wrap items-center gap-2">
            <ZoneMenu value={zone} onChange={setZone} idPrefix="autoridades" />
            <div className="flex items-center gap-1 text-xs text-text-soft" role="group" aria-label="Orden de la lista">
              Orden:{orderBtn('recent', 'Más recientes')}{orderBtn('urgency', 'Más urgentes')}
            </div>
            <Button variant="secondary" size="sm" onClick={onRefresh} loading={loading}><RefreshCw size={14} aria-hidden="true" />Actualizar</Button>
            <Button size="sm" onClick={() => setCreating(true)}><FilePlus2 size={16} aria-hidden="true" />Crear reporte</Button>
          </div>
        </>}
        strip={
          <div className="flex gap-2 overflow-x-auto no-scrollbar lg:grid lg:grid-cols-4 lg:overflow-visible [&>*]:shrink-0 [&>*]:w-[13.5rem] lg:[&>*]:w-auto">
            <StatCard compact tone="high" icon={<Siren size={18} />} value={count(r => (r.urgency ?? 0) >= 4 && r.status !== 'resolved' && r.status !== 'discarded')} title="Urgentes abiertos" onClick={() => setFilter('open')} />
            <StatCard compact tone="amber" icon={<Inbox size={18} />} value={count(r => r.status === 'new' || r.status === 'classified')} title="Por atender" onClick={() => setFilter('open')} selected={filter === 'open'} />
            <StatCard compact tone="primary" icon={<Eye size={18} />} value={count(r => r.status === 'attended')} title="Atendidos" onClick={() => setFilter('attended')} selected={filter === 'attended'} />
            <StatCard compact tone="verified" icon={<BadgeCheck size={18} />} value={count(r => r.status === 'resolved')} title="Resueltos" onClick={() => setFilter('resolved')} selected={filter === 'resolved'} />
          </div>
        }
        map={<MapView reports={asPublic} view={view} center={view.center} zoom={view.zoom} zoomPosition="topleft"
          onSelectReport={r => { const n = asPublic.indexOf(r); if (n >= 0) setSelId(sorted[n].reportId); }}
          flyTo={sel ? [sel.latitude, sel.longitude] : undefined} />}
        overlay={<MapLegend />}
        panel={<>
          <div className="shrink-0 px-3 py-2 border-b border-border min-w-0"><FilterChips chips={chips} value={filter} onChange={setFilter} label="Filtrar reportes por estado" /></div>
          <div className="flex-1 min-h-0 overflow-y-auto overflow-x-hidden max-h-[34rem] lg:max-h-none p-3 grid gap-3 content-start min-w-0">
            {sel ? (
              <>
                <button onClick={() => setSelId(null)} className="justify-self-start inline-flex items-center gap-1 text-sm font-semibold text-primary min-h-touch"><ArrowLeft size={14} aria-hidden="true" />Volver a la lista ({sorted.length})</button>
                <Detail key={sel.reportId} r={sel} onChange={change} onEdited={onEdited} onLogout={onLogout} />
              </>
            ) : (
              <ul className="grid gap-1 min-w-0 grid-cols-1 stagger" aria-label="Reportes" key={`${filter}-${order}-${zone}`}>
                {sorted.length === 0 && (
                  <li className="text-sm text-text-soft p-3">
                    {loading ? 'Cargando reportes…' : loadError ? 'No se pudieron cargar los reportes. Revisa el aviso de arriba y vuelve a intentar.' : 'No hay reportes en este estado.'}
                  </li>
                )}
                {sorted.map(r => (
                  <li key={r.reportId} className="min-w-0">
                    <Card onClick={() => setSelId(r.reportId)} selected={r.reportId === selId} padding="sm" className="shadow-none">
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <p className="text-sm font-semibold truncate text-text">{r.type ? TYPE_LABELS[r.type] : 'Sin clasificar'}</p>
                          <p className="text-xs truncate text-text-soft">{r.description}</p>
                          <p className="text-xs text-text-soft">{timeAgo(r.createdAt)} · {REPORT_STATUS_LABELS[r.status]}</p>
                          <p className="text-xs text-text-soft flex items-center gap-1 truncate"><MapPin size={12} aria-hidden="true" />{zoneLabel(r)}</p>
                        </div>
                        <div className="flex flex-col items-end gap-1 shrink-0">
                          {isNewReport(r) && <Badge variant="primary">Nuevo</Badge>}
                          <PriorityBadge priority={reportPriority({ urgency: r.urgency ?? null })} />
                          {r.photoCheck && <Badge variant={r.photoCheck.status === 'sin_alertas' ? 'verified' : r.photoCheck.status === 'rechazada' ? 'high' : 'amber'}>{PHOTO_STATUS_LABELS[r.photoCheck.status]}</Badge>}
                        </div>
                      </div>
                    </Card>
                  </li>
                ))}
              </ul>
            )}
            {err && <p role="alert" className="text-sm text-high-fg">{err}</p>}
          </div>
        </>}
      />
      {toast && <Toast message={toast.msg} actionLabel={toast.undo ? (toast.label ?? 'Deshacer') : undefined} onAction={toast.undo} onDismiss={() => setToast(null)} />}
    </>
  );
}

const REASON: Record<string, string> = {
  sin_metadatos: 'La foto no trae metadatos', software_edicion: 'Editada con un programa de edición',
  fecha_modificacion: 'Modificada más de 10 min después de tomada', gps_lejano: 'GPS de la foto a más de 2 km del reporte',
  foto_repetida: 'La misma foto ya se usó en otro reporte', fecha_fuera_de_rango: 'Fecha de toma fuera del rango permitido',
  formato_no_soportado: 'Formato sin revisión automática', metadatos_declarados: 'Metadatos declarados por el navegador',
};

function Detail({ r, onChange, onEdited, onLogout }: { r: AReport; onChange: (r: AReport, s: 'attended' | 'resolved') => void; onEdited: (r: AReport) => void; onLogout: () => void }) {
  const [editing, setEditing] = useState(false);
  const [showHistory, setShowHistory] = useState(false);
  const conf = reportConfidence(r);
  const origin: [number, number] | null = typeof r.reporterLatitude === 'number' && typeof r.reporterLongitude === 'number' ? [r.reporterLatitude, r.reporterLongitude] : null;
  const dist = origin ? distanceMeters(origin[0], origin[1], r.latitude, r.longitude) : null;
  return (
    <Card as="section" className="animate-fade-up" key={r.reportId} accent={reportPriority({ urgency: r.urgency ?? null })}>
      <div className="flex items-start justify-between gap-2 mb-2">
        <h2 className="text-base font-semibold text-text">{r.type ? TYPE_LABELS[r.type] : 'Sin clasificar'}</h2>
        <div className="flex flex-wrap items-center gap-1.5 justify-end">
          {r.source === 'autoridad' && <Badge variant="primary">Creado por el personal</Badge>}
          {r.editedBy && <Badge variant="amber">Editado a mano</Badge>}
          <Badge variant={r.status === 'discarded' ? 'high' : 'neutral'}>{r.status === 'discarded' ? <><Ban size={12} aria-hidden="true" />Descartado</> : REPORT_STATUS_LABELS[r.status]}</Badge>
        </div>
      </div>
      <p className="text-sm text-text mb-2">{r.description}</p>
      <p className="text-xs text-text-soft">{formatDateTime(r.createdAt)}{r.firstSeenAt ? ` · Visto por primera vez ${formatDateTime(r.firstSeenAt)}` : ''} · Incidente (B): {r.latitude.toFixed(5)}, {r.longitude.toFixed(5)}</p>
      <p className="text-xs text-text-soft flex items-center gap-1"><MapPin size={12} aria-hidden="true" />
        {r.zoneDistrito ? `${r.zoneDepartamento} / ${r.zoneProvincia} / ${r.zoneDistrito} (zona estimada por coordenadas)` : 'Sin zona: las coordenadas no caen en ningún distrito'}
      </p>
      {origin ? (
        <div className="mt-2 grid gap-1">
          <TwoPointMap incident={[r.latitude, r.longitude]} origin={origin} />
          <p className="text-xs text-text flex items-start gap-1.5"><Route size={14} className="mt-0.5 shrink-0 text-text-soft" aria-hidden="true" />
            Reportado desde A (aproximado, ~110 m{r.reporterAccuracy ? `, GPS ±${r.reporterAccuracy} m` : ''}) · a {dist! < 1000 ? `${Math.round(dist!)} m` : `${(dist! / 1000).toFixed(1)} km`} del incidente.
            {dist! > 3000 && <span className="text-amber-fg font-semibold"> Distancia grande: confirma el lugar.</span>}
          </p>
        </div>
      ) : <p className="text-xs text-text-soft mt-1">Sin punto de origen: la persona no compartió su ubicación al reportar.</p>}
      <p className="text-xs text-text-soft mt-1">{evaluationLabel(r.classifiedBy, Boolean(r.type))}{r.summary ? `: ${r.summary}` : ''}</p>
      <p className="text-xs text-text-soft mt-1">Confianza: {conf.total === null ? 'no disponible' : `${conf.total}/100`} ({conf.factors.map(f => `${f.label} ${f.points === null ? 'no disponible' : `${f.points}/${f.max}`}`).join(' · ')})</p>
      {r.photoCheck && (
        <div className="mt-2 text-xs">
          <p className="font-semibold text-text flex items-center gap-1"><Camera size={14} aria-hidden="true" />{PHOTO_STATUS_LABELS[r.photoCheck.status]}{r.photoCheck.takenAt ? ` · tomada ${formatDateTime(r.photoCheck.takenAt)}` : ''}</p>
          {r.photoCheck.reasons.length > 0 && <ul className="list-disc ml-5 text-text-soft">{r.photoCheck.reasons.map(x => <li key={x}>{REASON[x] ?? x}</li>)}</ul>}
        </div>
      )}
      {r.photoUrl
        ? <PhotoThumb src={r.photoUrl} alt="Foto del reporte (copia sin metadatos)" className="mt-2" />
        : r.hasPhoto ? <p className="text-xs text-text-soft mt-2">Cargando la foto…</p> : null}
      {editing ? (
        <EditForm r={r} onLogout={onLogout} onCancel={() => setEditing(false)} onSaved={u => { setEditing(false); onEdited(u); }} />
      ) : (<>
      <div className="flex flex-wrap gap-2 mt-3">
        <Button variant="secondary" size="sm" onClick={() => setEditing(true)}><Pencil size={14} aria-hidden="true" />Editar</Button>
        <Button variant="ghost" size="sm" onClick={() => setShowHistory(v => !v)} aria-expanded={showHistory}><HistoryIcon size={14} aria-hidden="true" />Historial ({r.history?.length ?? 0})</Button>
      </div>
      {showHistory && <div className="mt-2"><HistoryList r={r} /></div>}
      {r.status === 'discarded' ? <p className="text-xs mt-3 text-text-soft">Descartado como falso. No se borró: puedes reabrirlo con «Editar».</p> : r.status !== 'resolved' ? (
        <div className="flex gap-2 mt-3">
          {r.status !== 'attended' && <Button variant="secondary" fullWidth onClick={() => onChange(r, 'attended')}><CircleCheck size={16} aria-hidden="true" />Atendido</Button>}
          <Button fullWidth onClick={() => onChange(r, 'resolved')}><CircleCheck size={16} aria-hidden="true" />Resuelto</Button>
        </div>
      ) : <p className="text-xs mt-3 text-text-soft">Resuelto. Para cambiarlo, usa «Editar».</p>}
      </>)}
    </Card>
  );
}

function Bar({ label, n, max }: { label: string; n: number; max: number }) {
  return (
    <li className="grid gap-1">
      <div className="flex justify-between text-xs text-text"><span>{label}</span><span className="font-semibold">{n}</span></div>
      <div className="h-2 rounded-full overflow-hidden bg-border"><div className="h-full rounded-full bg-primary" style={{ width: `${max ? (n / max) * 100 : 0}%` }} /></div>
    </li>
  );
}

function Stats({ items }: { items: AReport[] }) {
  items = items.filter(r => isCurrentYear(r.createdAt));
  const byType = (Object.keys(TYPE_LABELS) as ReportType[]).map(t => ({ label: TYPE_LABELS[t], n: items.filter(r => r.type === t).length }));
  const byStatus = (Object.keys(REPORT_STATUS_LABELS) as ReportStatus[]).map(s => ({ label: REPORT_STATUS_LABELS[s], n: items.filter(r => r.status === s).length }));
  const byPhoto = (Object.keys(PHOTO_STATUS_LABELS) as (keyof typeof PHOTO_STATUS_LABELS)[]).map(s => ({ label: PHOTO_STATUS_LABELS[s], n: items.filter(r => r.photoCheck?.status === s).length }));
  const max = Math.max(1, ...[...byType, ...byStatus, ...byPhoto].map(x => x.n));
  return (
    <div className="grid gap-4 md:grid-cols-3">
      {[['Por tipo', byType], ['Por estado', byStatus], ['Revisión de fotos', byPhoto]].map(([t, rows]) => (
        <Card key={t as string}><h2 className="text-sm font-semibold mb-3 text-text">{t as string}</h2>
          <ul className="grid gap-3">{(rows as { label: string; n: number }[]).map(x => <Bar key={x.label} {...x} max={max} />)}</ul></Card>
      ))}
    </div>
  );
}

function History({ items }: { items: AReport[] }) {
  const rows = items.filter(r => isCurrentYear(r.createdAt)).sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  return (
    <Card padding="none" className="overflow-x-auto">
      <table className="w-full text-sm text-text">
        <thead><tr className="text-left text-xs text-text-soft"><th className="p-3">Fecha</th><th className="p-3">Tipo</th><th className="p-3">Prioridad</th><th className="p-3">Estado</th><th className="p-3">Foto</th><th className="p-3">Descripción</th></tr></thead>
        <tbody>
          {rows.map(r => (
            <tr key={r.reportId} className="border-t border-border">
              <td className="p-3 whitespace-nowrap">{formatDateTime(r.createdAt)}</td>
              <td className="p-3">{r.type ? TYPE_LABELS[r.type] : 'Sin clasificar'}</td>
              <td className="p-3"><PriorityBadge priority={reportPriority({ urgency: r.urgency ?? null })} /></td>
              <td className="p-3">{REPORT_STATUS_LABELS[r.status]}</td>
              <td className="p-3">{r.photoCheck ? PHOTO_STATUS_LABELS[r.photoCheck.status] : '—'}</td>
              <td className="p-3 max-w-xs truncate">{r.description}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </Card>
  );
}

const HP_KEY = 'trama-help-points';
function HelpManage() {
  const load = (): HelpPoint[] => { try { const v = localStorage.getItem(HP_KEY); return v ? JSON.parse(v) : SAMPLE_HELP_POINTS; } catch { return SAMPLE_HELP_POINTS; } };
  const [pts, setPts] = useState<HelpPoint[]>(load);
  const [name, setName] = useState('');
  const [kind, setKind] = useState<HelpPoint['kind']>('shelter');
  const [lat, setLat] = useState('-6.7714');
  const [lng, setLng] = useState('-79.8409');
  const persist = (n: HelpPoint[]) => { setPts(n); try { localStorage.setItem(HP_KEY, JSON.stringify(n)); } catch { /* storage bloqueado */ } };
  const add = (e: React.FormEvent) => {
    e.preventDefault();
    const la = Number(lat), lo = Number(lng);
    if (!name.trim() || Number.isNaN(la) || Number.isNaN(lo)) return;
    persist([...pts, { id: crypto.randomUUID(), name: name.trim(), kind, latitude: la, longitude: lo, note: 'Agregado por autoridad. Confirma antes de ir.', sample: true }]);
    setName('');
  };
  const f = 'rounded-card border border-border bg-card text-text px-3 min-h-touch text-sm';
  return (
    <div className="grid gap-4">
      <p className="text-sm rounded-card p-2 bg-amber-bg text-amber-fg">Todavía no hay un servicio para guardar puntos en el servidor. Los cambios quedan solo en este navegador.</p>
      <Card>
        <form onSubmit={add} className="flex flex-wrap items-end gap-3">
          <label className="grid gap-1 text-xs text-text-soft">Nombre<input value={name} onChange={e => setName(e.target.value)} className={f} required /></label>
          <label className="grid gap-1 text-xs text-text-soft">Tipo<select value={kind} onChange={e => setKind(e.target.value as HelpPoint['kind'])} className={f}><option value="shelter">Albergue</option><option value="health">Centro de salud</option></select></label>
          <label className="grid gap-1 text-xs text-text-soft">Latitud<input value={lat} onChange={e => setLat(e.target.value)} className={`${f} w-32`} /></label>
          <label className="grid gap-1 text-xs text-text-soft">Longitud<input value={lng} onChange={e => setLng(e.target.value)} className={`${f} w-32`} /></label>
          <Button type="submit"><Plus size={16} aria-hidden="true" />Agregar</Button>
        </form>
      </Card>
      <ul className="grid gap-2">
        {pts.map(p => (
          <li key={p.id}><Card padding="sm" className="flex items-center gap-3">
            <span className="flex-1 text-sm font-medium text-text">{p.name}</span>
            <Badge variant="neutral">{p.kind === 'shelter' ? 'Albergue' : 'Centro de salud'}</Badge>
            <Badge variant="demo">Ejemplo</Badge>
            <button onClick={() => persist(pts.filter(x => x.id !== p.id))} aria-label={`Eliminar ${p.name}`} className="min-h-touch min-w-touch flex items-center justify-center text-high"><Trash2 size={16} /></button>
          </Card></li>
        ))}
      </ul>
    </div>
  );
}
