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
import { ShieldAlert } from 'lucide-react';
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

export const Page = ({ title, sub, icon, children, wide = false }: { title: string; sub?: string; icon?: ReactNode; children: ReactNode; wide?: boolean }) => (
  <div className={`max-w-lg ${wide ? 'md:max-w-4xl lg:max-w-6xl' : 'md:max-w-3xl'} mx-auto w-full px-4 pt-5 pb-28 md:pb-8`}>
    <PageHeader title={title} sub={sub} icon={icon} />
    <div className="grid grid-cols-[minmax(0,1fr)] gap-3 mt-4 stagger">{children}</div>
  </div>
);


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

export const EMERGENCY = [
  { n: 'Policía Nacional', tel: '105' },
  { n: 'Bomberos', tel: '116' },
  { n: 'SAMU (ambulancia)', tel: '106' },
  { n: 'INDECI', tel: '115' },
];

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
