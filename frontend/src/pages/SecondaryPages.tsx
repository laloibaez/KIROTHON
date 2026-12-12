import { useEffect, useState, ReactNode } from 'react';
import { Bell, Megaphone, TriangleAlert, Users, Phone, WifiOff, RefreshCw, Navigation, Home, HeartPulse, ChevronRight, X, Trash2, LifeBuoy, User, CloudOff, FilePlus2, ListChecks, ShieldCheck, LogIn } from 'lucide-react';
import L from 'leaflet';
import { Marker } from 'react-leaflet';
import { Card } from '../components/Card';
import { Badge } from '../components/Badge';
import { Button } from '../components/Button';
import { PriorityBadge } from '../components/PriorityBadge';
import { ThemeToggle } from '../components/ThemeToggle';
import { MapView } from '../components/MapView';
import { useLiveAlerts } from '../lib/liveFeeds';
import { useScope, alertInScope } from '../hooks/useScope';
import { LiveAlertList, LiveSourcesStrip } from '../components/LiveAlertsPanel';
import { ScopeToggle } from '../components/ScopeToggle';
import { PlaceSearch } from '../components/PlaceSearch';
import { useSearch, matchAlert } from '../hooks/useSearch';
import { ShieldAlert, Camera, TriangleAlert as WarnIcon } from 'lucide-react';
import { useRef, useCallback } from 'react';
import { Modal } from '../components/Modal';
import { useAvatar, saveAvatar, removeAvatar } from '../lib/avatar';
import { deleteAccount, signOut } from '../lib/session';
import { IncidentSummary, PublicReport, CATEGORY_LABELS } from '../types';
import { StatCard } from '../components/StatCard';
import { FilterChips, Chip } from '../components/FilterChips';
import { ReportRow } from '../components/ReportRow';
import { WeatherPanel } from '../components/WeatherPanel';
import { incidentPriority, timeAgo, formatDateTime } from '../lib/priority';
import { HelpPoint, SAMPLE_HELP_POINTS } from '../lib/sampleData';
import { PendingReport, listPending, removePending } from '../lib/offlineQueue';
import { flushQueue, MAX_ATTEMPTS } from '../lib/submitReport';
import { useOnline } from '../hooks/useApp';
import { PageHeader } from '../components/PageHeader';
import { IconChip } from '../components/IconChip';
import { EmptyState } from '../components/EmptyState';
import { useSession } from '../lib/session';
import { ACCOUNTS_ENABLED } from '../config';
import { navigate } from '../router';

const Page = ({ title, sub, icon, children }: { title: string; sub?: string; icon?: ReactNode; children: ReactNode }) => (
  <div className="max-w-lg md:max-w-3xl mx-auto w-full px-4 pt-5 pb-28 md:pb-8">
    <PageHeader title={title} sub={sub} icon={icon} />
    <div className="grid gap-3 mt-4 stagger">{children}</div>
  </div>
);

function readZone(): number {
  try { return Number(localStorage.getItem('trama-zone-m')) || 3000; } catch { return 3000; }
}

/** Alertas: clima, avisos preventivos, eventos ocurridos y reportes vecinales. */
type AlertFilter = 'all' | 'avisos' | 'eventos' | 'vecinos';

export function AlertsPage({ incidents, reports, onOpen }: { incidents: IncidentSummary[]; reports: PublicReport[]; onOpen: (i: IncidentSummary) => void }) {
  const [radius, setRadius] = useState(readZone);
  const [filter, setFilter] = useState<AlertFilter>('all');
  const scope = useScope();
  const live = useLiveAlerts();
  const search = useSearch();
  const liveAlerts = live.items.filter(a => alertInScope(a, scope) && matchAlert(a, search));
  const save = (m: number) => { setRadius(m); try { localStorage.setItem('trama-zone-m', String(m)); } catch { /* storage bloqueado */ } };
  const byDate = [...incidents].sort((a, b) => String(b.eventDate ?? '').localeCompare(String(a.eventDate ?? '')));
  const avisos = byDate.filter(i => i.category === 'aviso');
  const eventos = byDate.filter(i => i.category !== 'aviso');
  const vecinos = reports.filter(r => r.status !== 'resolved');
  const Row = ({ i }: { i: IncidentSummary }) => (
    <Card onClick={() => onOpen(i)} accent={i.category === 'aviso' ? 'amber' : i.category === 'emergencia' ? 'high' : 'neutral'}>
      <div className="flex items-start gap-3">
        <IconChip size="sm" tone={i.category === 'aviso' ? 'amber' : i.category === 'emergencia' ? 'high' : 'neutral'}>{i.category === 'aviso' ? <Megaphone size={16} /> : <TriangleAlert size={16} />}</IconChip>
        <div className="min-w-0 flex-1">
          <p className="text-sm font-semibold text-text">{i.title}</p>
          <p className="text-xs truncate text-text-soft">{i.locationLabel ?? i.district}</p>
          <p className="text-xs mt-1 text-text-soft">{timeAgo(i.eventDate)}</p>
        </div>
        <PriorityBadge priority={incidentPriority(i)} label={CATEGORY_LABELS[i.category]} />
      </div>
    </Card>
  );
  const chips: Chip<AlertFilter>[] = [
    { id: 'all', label: 'Todo' }, { id: 'avisos', label: 'Avisos', count: avisos.length },
    { id: 'eventos', label: 'Eventos', count: eventos.length }, { id: 'vecinos', label: 'Vecinos', count: vecinos.length },
  ];
  return (
    <Page title="Tus alertas" sub="Novedades de las zonas que sigues" icon={<Bell size={26} />}>
      <div className="grid grid-cols-3 gap-2">
        <StatCard tone="amber" icon={<Megaphone size={20} />} value={avisos.length} title="Avisos" />
        <StatCard tone="high" icon={<TriangleAlert size={20} />} value={eventos.filter(e => e.category === 'emergencia').length} title="Emergencias" />
        <StatCard tone="primary" icon={<Users size={20} />} value={vecinos.length} title="Vecinos" />
      </div>
      <PlaceSearch />
      <ScopeToggle className="justify-self-start max-w-full overflow-x-auto" />
      <PreventionLink />
      <Card as="section">
        <h2 className="text-sm font-semibold text-text mb-1">Alertas en vivo</h2>
        <p className="text-xs text-text-soft mb-2">Sismos, lluvia pronosticada, eventos naturales, reportes COEN y noticias de todo el Perú. Se leen solas cada 5 minutos.</p>
        <div className="mb-3"><LiveSourcesStrip sources={live.sources} updatedAt={live.updatedAt} loading={live.loading} onRefresh={() => void live.refresh()} /></div>
        <LiveAlertList alerts={liveAlerts} loading={live.loading} columns={2} onSelect={() => navigate('/mapa')} />
      </Card>
      <WeatherPanel compact />
      <Card>
        <div className="flex items-center gap-2 mb-2"><Bell size={16} className="text-primary" aria-hidden="true" /><span className="text-sm font-semibold text-text">Zona de interés: {radius >= 1000 ? `${radius / 1000} km` : `${radius} m`}</span></div>
        <div className="flex gap-2" role="radiogroup" aria-label="Radio de la zona">
          {[1000, 3000, 10000].map(m => (
            <button key={m} role="radio" aria-checked={radius === m} onClick={() => save(m)}
              className={`px-4 min-h-touch rounded-full text-xs font-medium border transition-all duration-fast ${radius === m ? 'bg-primary text-primary-fg border-primary shadow-glow' : 'bg-card text-text border-border hover:border-primary'}`}>{m / 1000} km</button>
          ))}
        </div>
        <p className="text-xs mt-2 text-text-soft">Las notificaciones push todavía no están disponibles. Verás las novedades al abrir Trama.</p>
      </Card>
      <FilterChips chips={chips} value={filter} onChange={setFilter} label="Filtrar alertas" />
      {(filter === 'all' || filter === 'avisos') && (<>
        <h2 className="text-sm font-semibold text-text mt-2">Avisos preventivos</h2>
        {avisos.length === 0 ? <EmptyState icon={<Bell size={26} />} title="Sin avisos preventivos" text="No hay avisos vigentes." /> : avisos.map(i => <Row key={i.incidentId} i={i} />)}
      </>)}
      {(filter === 'all' || filter === 'eventos') && (<>
        <h2 className="text-sm font-semibold text-text mt-2">Eventos registrados</h2>
        {eventos.length === 0 ? <EmptyState icon={<Bell size={26} />} title="Sin eventos registrados" /> : eventos.map(i => <Row key={i.incidentId} i={i} />)}
      </>)}
      {(filter === 'all' || filter === 'vecinos') && (<>
        <h2 className="text-sm font-semibold text-text mt-2">Reportes vecinales</h2>
        {vecinos.length === 0 ? <EmptyState icon={<Users size={26} />} title="Sin reportes vecinales" text="Aparecen aquí con ubicación aproximada y sin corroborar." /> : vecinos.map((r, n) => <ReportRow key={n} r={r} />)}
      </>)}
    </Page>
  );
}

/** Acceso a la guía «Qué hacer». */
export function PreventionLink() {
  return (
    <Card onClick={() => navigate('/prevencion')} accent="verified">
      <div className="flex items-center gap-3">
        <IconChip tone="verified"><ShieldAlert size={20} /></IconChip>
        <div className="min-w-0 flex-1">
          <p className="text-sm font-semibold text-text">Qué hacer ante una emergencia</p>
          <p className="text-xs text-text-soft">Antes, durante y después: inundación, huaico, lluvias y sismo. Teléfonos y mochila.</p>
        </div>
        <ChevronRight size={16} className="text-text-soft" aria-hidden="true" />
      </div>
    </Card>
  );
}

const helpIcon = (k: HelpPoint['kind']) => L.divIcon({
  className: '',
  html: `<div class="trama-marker neutral" role="img" aria-label="${k === 'shelter' ? 'Albergue' : 'Centro de salud'}">${k === 'shelter' ? 'A' : 'S'}</div>`,
  iconSize: [32, 32], iconAnchor: [16, 16],
});
const routeUrl = (p: HelpPoint) => `https://www.google.com/maps/dir/?api=1&destination=${p.latitude},${p.longitude}`;

export function HelpPage() {
  const [filter, setFilter] = useState<'all' | HelpPoint['kind']>('all');
  const [sel, setSel] = useState<HelpPoint | null>(null);
  const shown = SAMPLE_HELP_POINTS.filter(p => filter === 'all' || p.kind === filter);
  return (
    <Page title="Puntos de ayuda" sub="Consulta disponibilidad antes de ir" icon={<LifeBuoy size={26} />}>
      <PreventionLink />
      <p className="text-xs rounded-card p-2 bg-amber-bg text-amber-fg">Estos puntos son de <strong>ejemplo</strong>. Aún no hay una fuente oficial de albergues conectada.</p>
      <div className="flex gap-2" role="group" aria-label="Filtrar puntos">
        {([['all', 'Todos'], ['shelter', 'Albergues'], ['health', 'Centros de salud']] as const).map(([id, label]) => (
          <button key={id} onClick={() => setFilter(id)} aria-pressed={filter === id}
            className={`px-4 min-h-touch rounded-full text-xs font-medium border ${filter === id ? 'bg-primary text-primary-fg border-primary' : 'bg-card text-text border-border'}`}>{label}</button>
        ))}
      </div>
      <div className="rounded-card overflow-hidden border border-border h-56">
        <MapView zoom={13}>
          {shown.map(p => <Marker key={p.id} position={[p.latitude, p.longitude]} icon={helpIcon(p.kind)} eventHandlers={{ click: () => setSel(p) }} />)}
        </MapView>
      </div>
      {sel && (
        <Card>
          <div className="flex justify-between items-start">
            <div>
              <p className="text-sm font-semibold text-text">{sel.name}</p>
              <p className="text-xs text-text-soft">{sel.note}</p>
              <Badge variant="demo" className="mt-1">Ejemplo</Badge>
            </div>
            <button onClick={() => setSel(null)} aria-label="Cerrar ficha" className="min-h-touch min-w-touch flex items-center justify-center text-text-soft"><X size={16} /></button>
          </div>
          <a href={routeUrl(sel)} target="_blank" rel="noopener noreferrer"
            className="inline-flex items-center gap-2 mt-2 min-h-touch px-4 rounded-card text-sm font-semibold bg-primary text-primary-fg">
            <Navigation size={16} aria-hidden="true" />Cómo llegar
          </a>
        </Card>
      )}
      <h2 className="text-sm font-semibold mt-2 text-text">Cerca de la ubicación</h2>
      {shown.map(p => (
        <Card key={p.id} onClick={() => setSel(p)}>
          <div className="flex items-center gap-3">
            {p.kind === 'shelter' ? <Home size={18} className="text-primary" aria-hidden="true" /> : <HeartPulse size={18} className="text-primary" aria-hidden="true" />}
            <span className="flex-1 text-sm font-medium text-text">{p.name}</span>
            <Badge variant="demo">Ejemplo</Badge>
            <ChevronRight size={16} className="text-text-soft" aria-hidden="true" />
          </div>
        </Card>
      ))}
    </Page>
  );
}

const EMERGENCY = [
  { n: 'Policía Nacional', tel: '105' },
  { n: 'Bomberos', tel: '116' },
  { n: 'SAMU (ambulancia)', tel: '106' },
  { n: 'INDECI', tel: '115' },
];

export function ProfilePage({ pending, onPending, onAdd, onAccount }: { pending: number; onPending: () => void; onAdd: () => void; onAccount: () => void }) {
  const session = useSession();
  return (
    <Page title="Perfil" sub="Tu cuenta y tus preferencias en este dispositivo" icon={<User size={26} />}>
      {ACCOUNTS_ENABLED && (
        <Card accent="primary">
          <div className="flex items-center gap-3 mb-3">
            {session ? <AvatarPicker user={session.user} /> : <IconChip><LogIn size={20} /></IconChip>}
            <div className="min-w-0">
              <h2 className="text-sm font-semibold text-text">{session ? session.user : 'Cuenta de Trama'}</h2>
              <p className="text-xs text-text-soft">{session ? (session.role === 'admin' ? 'Administración' : 'Ciudadano') : 'Inicia sesión para publicar incidentes verificados o pedir su retiro.'}</p>
            </div>
          </div>
          <div className="grid gap-2 sm:grid-cols-2">
            <Button onClick={onAdd}><FilePlus2 size={16} aria-hidden="true" />Reportar incidente</Button>
            <Button variant="secondary" onClick={() => (session ? navigate('/mis-solicitudes') : onAccount())}><ListChecks size={16} aria-hidden="true" />Mis solicitudes</Button>
            {session?.role === 'admin' && <Button variant="secondary" onClick={() => navigate('/admin')}><ShieldCheck size={16} aria-hidden="true" />Administración</Button>}
            <Button variant="ghost" onClick={onAccount}>{session ? 'Cuenta y sesión' : 'Iniciar sesión'}</Button>
          </div>
        </Card>
      )}
      {ACCOUNTS_ENABLED && session && <DangerZone />}
      <Card>
        <h2 className="text-sm font-semibold mb-2 text-text">Tema</h2>
        <ThemeToggle />
      </Card>
      <Card>
        <h2 className="text-sm font-semibold mb-1 text-text">Mis reportes</h2>
        <p className="text-xs mb-2 text-text-soft">Los reportes son anónimos. Aquí ves los que siguen en este dispositivo esperando conexión.</p>
        <button onClick={onPending} className="flex items-center justify-between w-full min-h-touch text-sm font-medium text-primary">
          <span>{pending} pendientes de envío</span><ChevronRight size={16} aria-hidden="true" />
        </button>
      </Card>
      <Card>
        <h2 className="text-sm font-semibold mb-1 text-text">Mis zonas</h2>
        <p className="text-xs text-text-soft">Ajusta el radio en la pestaña Alertas.</p>
      </Card>
      <Card>
        <h2 className="text-sm font-semibold mb-2 text-text">Emergencias</h2>
        <ul className="grid gap-1">
          {EMERGENCY.map(e => (
            <li key={e.tel}>
              <a href={`tel:${e.tel}`} className="flex items-center justify-between min-h-touch text-sm text-text">
                <span className="flex items-center gap-2"><Phone size={16} className="text-primary" aria-hidden="true" />{e.n}</span>
                <span className="font-semibold">{e.tel}</span>
              </a>
            </li>
          ))}
        </ul>
        <p className="text-xs mt-1 text-text-soft">Si hay riesgo para la vida, llama primero. Trama no reemplaza a los servicios de emergencia.</p>
      </Card>
    </Page>
  );
}

/** Foto de perfil con botón de cámara. Se guarda solo en este dispositivo. */
function AvatarPicker({ user }: { user: string }) {
  const img = useAvatar(user);
  const ref = useRef<HTMLInputElement>(null);
  const [err, setErr] = useState('');
  const pick = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const f = e.target.files?.[0]; e.target.value = '';
    if (!f) return;
    try { await saveAvatar(user, f); setErr(''); } catch (x) { setErr(x instanceof Error ? x.message : 'No se pudo guardar la foto.'); }
  };
  return (
    <div className="relative shrink-0">
      <button type="button" onClick={() => ref.current?.click()} aria-label="Cambiar foto de perfil" className="block w-16 h-16 rounded-full overflow-hidden border-2 border-primary bg-primary-soft flex items-center justify-center text-primary">
        {img ? <img src={img} alt="Tu foto de perfil" className="w-full h-full object-cover" /> : <span className="text-2xl font-bold">{user.slice(0, 1).toUpperCase()}</span>}
      </button>
      <span aria-hidden="true" className="absolute -bottom-1 -right-1 w-7 h-7 rounded-full bg-primary text-primary-fg flex items-center justify-center ring-2 ring-card"><Camera size={14} /></span>
      <input ref={ref} type="file" accept="image/*" className="hidden" onChange={pick} aria-label="Elegir foto de perfil" />
      {img && <button type="button" onClick={() => removeAvatar(user)} className="block text-xs text-text-soft underline mt-2 min-h-touch">Quitar</button>}
      {err && <p role="alert" className="text-xs text-high-fg absolute top-full left-0 w-48">{err}</p>}
    </div>
  );
}

/** Eliminar cuenta: pide escribir «confirmar». */
function DangerZone() {
  const [open, setOpen] = useState(false);
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const session = useSession();
  const ok = text.trim().toLowerCase() === 'confirmar';
  const close = useCallback(() => { if (!busy) { setOpen(false); setText(''); setErr(''); } }, [busy]);
  const run = async () => {
    setBusy(true); setErr('');
    try { const u = session?.user; await deleteAccount(); if (u) removeAvatar(u); signOut(); navigate('/'); }
    catch (e) { setErr(e instanceof Error ? e.message : 'No se pudo eliminar la cuenta.'); setBusy(false); }
  };
  return (
    <>
      <Card accent="high">
        <h2 className="text-sm font-semibold text-text mb-1">Eliminar cuenta</h2>
        <p className="text-xs text-text-soft mb-2">Borra tu cuenta de Trama para siempre. No se puede deshacer.</p>
        <Button variant="danger" onClick={() => setOpen(true)}><Trash2 size={16} aria-hidden="true" />Eliminar mi cuenta</Button>
      </Card>
      {open && (
        <Modal title="¿Eliminar tu cuenta?" onClose={close} footer={
          <div className="flex gap-2 justify-end">
            <Button variant="ghost" onClick={close} disabled={busy}>Retroceder</Button>
            <Button variant="danger" onClick={run} disabled={!ok} loading={busy}><Trash2 size={16} aria-hidden="true" />Eliminar definitivamente</Button>
          </div>}>
          <div className="grid gap-3">
            <p className="flex items-start gap-2 text-sm text-text"><WarnIcon size={16} className="mt-0.5 shrink-0 text-high" aria-hidden="true" />Se elimina <strong>{session?.user}</strong> y ya no podrás entrar con ella. Los incidentes ya publicados se quedan en el mapa.</p>
            <label className="block text-sm font-semibold text-text">Escribe <span className="font-mono">confirmar</span> para continuar
              <input value={text} onChange={e => setText(e.target.value)} autoComplete="off" autoCapitalize="none" className="w-full mt-1 rounded-card border border-border bg-card text-text px-4 min-h-12 text-base sm:text-sm focus:border-primary" />
            </label>
            {err && <p role="alert" className="text-xs text-high-fg">{err}</p>}
          </div>
        </Modal>
      )}
    </>
  );
}

/** Cola offline: contador, reintento manual y "Descartar". */
export function PendingPage({ onBack, onChanged }: { onBack: () => void; onChanged: () => void }) {
  const online = useOnline();
  const [items, setItems] = useState<PendingReport[]>([]);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState('');
  const load = () => listPending().then(setItems).catch(() => setItems([]));
  useEffect(() => { void load(); }, []);
  const retry = async () => {
    setBusy(true);
    const r = await flushQueue({ force: true });
    setMsg(r.sent ? `${r.sent} reporte(s) enviados.` : r.failedMessages[0] ? `No se pudo enviar: ${r.failedMessages[0]}` : 'Sigue sin conexión. Se reintentará solo.');
    await load(); onChanged(); setBusy(false);
  };
  const discard = async (id: string) => { await removePending(id); await load(); onChanged(); };
  return (
    <Page title="Reportes pendientes" sub={`${items.length} en este dispositivo`} icon={<CloudOff size={26} />}>
      {!online && (
        <Card><div className="flex gap-2 items-start"><WifiOff size={18} className="text-amber" aria-hidden="true" />
          <div><p className="text-sm font-semibold text-text">Sin conexión</p>
            <p className="text-xs text-text-soft">Tus reportes están guardados aquí. Todavía no llegaron al servidor.</p></div></div></Card>
      )}
      {items.length === 0 && <EmptyState icon={<CloudOff size={26} />} title="No tienes reportes pendientes" />}
      {items.map(i => (
        <Card key={i.id}>
          <p className="text-sm font-medium text-text">{i.description.slice(0, 90)}</p>
          <p className="text-xs text-text-soft">Capturado {timeAgo(i.createdAt)} · intentos {i.attempts}/{MAX_ATTEMPTS}{i.nextAttemptAt ? ` · próximo intento ${formatDateTime(i.nextAttemptAt)}` : ''}</p>
          {i.lastError && <p className="text-xs text-high-fg mt-1">Último error: {i.lastError}</p>}
          <div className="flex items-center justify-between mt-2">
            <Badge variant={i.attempts >= MAX_ATTEMPTS ? 'high' : 'amber'}>{i.attempts >= MAX_ATTEMPTS ? 'Reintentos agotados' : 'Pendiente de envío'}</Badge>
            <Button variant="ghost" size="sm" onClick={() => discard(i.id)}><Trash2 size={14} aria-hidden="true" />Descartar</Button>
          </div>
        </Card>
      ))}
      {msg && <p className="text-sm text-text" role="status">{msg}</p>}
      <Button size="lg" fullWidth onClick={retry} loading={busy} disabled={items.length === 0}><RefreshCw size={16} aria-hidden="true" />Reintentar envío</Button>
      <Button size="lg" fullWidth variant="ghost" onClick={onBack}>Volver</Button>
    </Page>
  );
}
