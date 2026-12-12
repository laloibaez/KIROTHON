/**
 * Panel de autoridades — módulo SEPARADO (carga diferida en /autoridades).
 * No hay enlace desde la app ciudadana. noindex. Login Cognito; sin modo demo.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ArrowLeft, LogIn, LogOut, CircleCheck, RefreshCw, Plus, Trash2, Camera, Siren, Inbox, Eye, BadgeCheck, Route } from 'lucide-react';
import { Logo } from '../components/Logo';
import { Button } from '../components/Button';
import { Card } from '../components/Card';
import { Badge } from '../components/Badge';
import { PriorityBadge } from '../components/PriorityBadge';
import { Toast } from '../components/Toast';
import { TopBar } from '../components/TopBar';
import { ThemeToggle } from '../components/ThemeToggle';
import { EnvErrorScreen } from '../components/EnvErrorScreen';
import { MapView } from '../components/MapView';
import { TwoPointMap } from '../components/TwoPointMap';
import { StatCard } from '../components/StatCard';
import { FilterChips, Chip } from '../components/FilterChips';
import { isCurrentYear } from '../lib/season';
import { missingAuthorityEnv } from '../config';
import { signIn, readToken, saveToken } from '../lib/auth';
import { request, ApiError, errorText } from '../lib/api';
import { reportPriority, timeAgo, formatDateTime, distanceMeters } from '../lib/priority';
import { reportConfidence, evaluationLabel } from '../lib/confidence';
import { SAMPLE_HELP_POINTS, HelpPoint } from '../lib/sampleData';
import { navigate, usePath } from '../router';
import { AuthorityReport, ReportStatus, ReportType, TYPE_LABELS, REPORT_STATUS_LABELS, PHOTO_STATUS_LABELS, PublicReport } from '../types';

type AReport = AuthorityReport & { photoUrl?: string | null };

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
  const [token, setTokenState] = useState<string | null>(readToken);
  const setToken = (t: string | null) => { saveToken(t); setTokenState(t); };
  if (missing.length) return <EnvErrorScreen missing={missing} />;
  if (!token) return <Login onToken={setToken} />;
  return <Panel token={token} onLogout={() => setToken(null)} />;
}

function Login({ onToken }: { onToken: (t: string) => void }) {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(''); setBusy(true);
    try { onToken(await signIn(email.trim(), password)); } catch (err) { setError(errorText(err)); } finally { setBusy(false); }
  };
  const field = 'w-full rounded-card border border-border bg-card text-text px-3 min-h-touch text-sm';
  return (
    <div className="min-h-[100dvh] flex flex-col items-center justify-center px-4 bg-gradient-hero hero-weave">
      <div className="absolute top-3 right-3"><ThemeToggle compact /></div>
      <Logo size="lg" tone="hero" className="mb-6 animate-fade-up" />
      <Card padding="lg" className="w-full max-w-sm shadow-card-hover animate-fade-up">
        <h1 className="text-xl font-bold mb-1 text-text">Acceso de autoridades</h1>
        <p className="text-sm mb-4 text-text-soft">Solo personal autorizado.</p>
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
    </div>
  );
}

const NAV = [
  { id: 'reportes', label: 'Reportes', href: '/autoridades' },
  { id: 'estadisticas', label: 'Estadísticas', href: '/autoridades/estadisticas' },
  { id: 'historial', label: 'Historial', href: '/autoridades/historial' },
  { id: 'puntos', label: 'Puntos de ayuda', href: '/autoridades/puntos' },
];

function Panel({ token, onLogout }: { token: string; onLogout: () => void }) {
  const path = usePath();
  const view = path.split('/')[2] || 'reportes';
  const [items, setItems] = useState<AReport[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [updatedAt, setUpdatedAt] = useState<Date | null>(null);
  const [fresh, setFresh] = useState<Set<string>>(new Set());
  const seen = useRef<Set<string> | null>(null);

  const load = useCallback(async (silent = false) => {
    if (!silent) setLoading(true);
    try {
      const all: AReport[] = [];
      let next: string | null = null;
      for (let i = 0; i < 5; i++) {
        const q = new URLSearchParams({ limit: '200' });
        if (next) q.set('nextToken', next);
        const r: { items: AReport[]; nextToken: string | null } = await request(`/authority/reports?${q}`, { token });
        all.push(...r.items); next = r.nextToken;
        if (!next) break;
      }
      // Marca como «nuevos» los reportes que llegaron desde la lectura anterior (no la primera).
      const ids = new Set(all.map(r => r.reportId));
      if (seen.current) {
        const added = all.filter(r => !seen.current!.has(r.reportId)).map(r => r.reportId);
        if (added.length) setFresh(prev => new Set([...prev, ...added]));
      }
      seen.current = ids;
      setItems(all); setError(''); setUpdatedAt(new Date());
    } catch (e) {
      if (e instanceof ApiError && e.status === 401) { onLogout(); return; }
      setError(errorText(e));
    } finally { setLoading(false); }
  }, [token, onLogout]);
  // Tiempo casi real: cada 10 s, y al volver a la pestaña o recuperar conexión.
  useEffect(() => {
    void load();
    const id = setInterval(() => { if (!document.hidden) void load(true); }, 10000);
    const wake = () => { if (!document.hidden) void load(true); };
    document.addEventListener('visibilitychange', wake); window.addEventListener('online', wake); window.addEventListener('focus', wake);
    return () => { clearInterval(id); document.removeEventListener('visibilitychange', wake); window.removeEventListener('online', wake); window.removeEventListener('focus', wake); };
  }, [load]);

  return (
    <div className="min-h-[100dvh] flex flex-col">
      <TopBar nav={NAV} active={view} onNavigate={navigate} homeHref="/autoridades" subtitle="Autoridades"
        actions={<Button variant="ghost" size="sm" onClick={onLogout}><LogOut size={14} aria-hidden="true" />Salir</Button>} />
      <main className="flex-1 max-w-7xl mx-auto w-full px-4 md:px-6 py-5">
        <div className="flex flex-wrap items-center justify-between gap-3 mb-3">
          <p className="text-xs text-text-soft flex items-center gap-2"><span className="inline-block w-2 h-2 rounded-full bg-verified animate-pulse" aria-hidden="true" />En vivo, se actualiza cada 10 s · Última consulta: {updatedAt ? updatedAt.toLocaleTimeString('es-PE') : '—'} · {items.length} reportes</p>
          <Button variant="secondary" size="sm" onClick={() => void load()} loading={loading}><RefreshCw size={14} aria-hidden="true" />Actualizar</Button>
        </div>
        {error && <p role="alert" className="text-sm rounded-card p-3 mb-4 bg-high-bg text-high-fg">{error}</p>}
        {view === 'estadisticas' ? <Stats items={items} />
          : view === 'historial' ? <History items={items} />
          : view === 'puntos' ? <HelpManage />
          : <Reports items={items} setItems={setItems} token={token} onLogout={onLogout} fresh={fresh} onSeen={id => setFresh(p => { const n = new Set(p); n.delete(id); return n; })} />}
      </main>
    </div>
  );
}

function Reports({ items, setItems, token, onLogout, fresh, onSeen }: { items: AReport[]; setItems: (f: (p: AReport[]) => AReport[]) => void; token: string; onLogout: () => void; fresh: Set<string>; onSeen: (id: string) => void }) {
  const [selId, setSelId] = useState<string | null>(null);
  const [toast, setToast] = useState<{ msg: string; undo?: () => void } | null>(null);
  const [err, setErr] = useState('');
  const [filter, setFilter] = useState<'open' | 'all' | ReportStatus>('open');
  const current = useMemo(() => items.filter(r => isCurrentYear(r.createdAt)), [items]);
  const all = useMemo(() => [...current].sort((a, b) => (b.urgency ?? 0) - (a.urgency ?? 0) || b.createdAt.localeCompare(a.createdAt)), [current]);
  const sorted = useMemo(() => all.filter(r => filter === 'all' ? true : filter === 'open' ? r.status === 'new' || r.status === 'classified' : r.status === filter), [all, filter]);
  const sel = sorted.find(r => r.reportId === selId) ?? null;
  const count = (f: (r: AReport) => boolean) => all.filter(f).length;
  const chips: Chip<'open' | 'all' | ReportStatus>[] = [
    { id: 'open', label: 'Por atender', count: count(r => r.status === 'new' || r.status === 'classified') },
    { id: 'attended', label: 'Atendidos', count: count(r => r.status === 'attended') },
    { id: 'resolved', label: 'Resueltos', count: count(r => r.status === 'resolved') },
    { id: 'all', label: 'Todos', count: all.length },
  ];
  const asPublic: PublicReport[] = sorted.map(r => ({ type: r.type ?? null, urgency: r.urgency ?? null, status: r.status, createdAt: r.createdAt, lat: r.latitude, lng: r.longitude }));

  const patch = async (r: AReport, status: 'attended' | 'resolved'): Promise<boolean> => {
    try {
      const updated = await request<AReport>(`/reports/${encodeURIComponent(r.reportId)}`, {
        method: 'PATCH', token, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ status, createdAt: r.createdAt }),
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

  return (
    <div className="grid gap-4">
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 stagger">
        <StatCard tone="high" icon={<Siren size={22} />} value={count(r => (r.urgency ?? 0) >= 4 && r.status !== 'resolved')} title="Urgentes abiertos" onClick={() => setFilter('open')} />
        <StatCard tone="amber" icon={<Inbox size={22} />} value={count(r => r.status === 'new' || r.status === 'classified')} title="Por atender" onClick={() => setFilter('open')} selected={filter === 'open'} />
        <StatCard tone="primary" icon={<Eye size={22} />} value={count(r => r.status === 'attended')} title="Atendidos" onClick={() => setFilter('attended')} selected={filter === 'attended'} />
        <StatCard tone="verified" icon={<BadgeCheck size={22} />} value={count(r => r.status === 'resolved')} title="Resueltos" onClick={() => setFilter('resolved')} selected={filter === 'resolved'} />
      </div>
      <FilterChips chips={chips} value={filter} onChange={setFilter} label="Filtrar reportes por estado" />
    <div className="grid gap-4 lg:grid-cols-[minmax(0,1.3fr)_minmax(340px,1fr)]">
      <Card padding="none" className="overflow-hidden h-[32rem]">
        <MapView reports={asPublic} zoom={12}
          flyTo={sel ? [sel.latitude, sel.longitude] : undefined} />
      </Card>
      <div className="grid gap-3 content-start min-w-0">
        <ul className="grid gap-1 max-h-[18rem] overflow-y-auto min-w-0 stagger" aria-label="Reportes" key={filter}>
          {sorted.length === 0 && <li className="text-sm text-text-soft p-3">No hay reportes en este estado.</li>}
          {sorted.map(r => (
            <li key={r.reportId}>
              <Card onClick={() => { setSelId(r.reportId); onSeen(r.reportId); }} selected={r.reportId === selId} padding="sm" className="shadow-none">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <p className="text-sm font-semibold truncate text-text">{fresh.has(r.reportId) && <Badge variant="primary" className="mr-1.5">Nuevo</Badge>}{r.type ? TYPE_LABELS[r.type] : 'Sin clasificar'}</p>
                    <p className="text-xs truncate text-text-soft">{r.description}</p>
                    <p className="text-xs text-text-soft">{timeAgo(r.createdAt)} · {REPORT_STATUS_LABELS[r.status]}</p>
                  </div>
                  <div className="flex flex-col items-end gap-1 shrink-0">
                    <PriorityBadge priority={reportPriority({ urgency: r.urgency ?? null })} />
                    {r.photoCheck && <Badge variant={r.photoCheck.status === 'sin_alertas' ? 'verified' : r.photoCheck.status === 'rechazada' ? 'high' : 'amber'}>{PHOTO_STATUS_LABELS[r.photoCheck.status]}</Badge>}
                  </div>
                </div>
              </Card>
            </li>
          ))}
        </ul>
        {sel && <Detail r={sel} onChange={change} />}
        {err && <p role="alert" className="text-sm text-high-fg">{err}</p>}
      </div>
      {toast && <Toast message={toast.msg} actionLabel={toast.undo ? 'Deshacer' : undefined} onAction={toast.undo} onDismiss={() => setToast(null)} />}
    </div>
    </div>
  );
}

const REASON: Record<string, string> = {
  sin_metadatos: 'La foto no trae metadatos', software_edicion: 'Editada con un programa de edición',
  fecha_modificacion: 'Modificada más de 10 min después de tomada', gps_lejano: 'GPS de la foto a más de 2 km del reporte',
  foto_repetida: 'La misma foto ya se usó en otro reporte', fecha_fuera_de_rango: 'Fecha de toma fuera del rango permitido',
  formato_no_soportado: 'Formato sin revisión automática', metadatos_declarados: 'Metadatos declarados por el navegador',
};

function Detail({ r, onChange }: { r: AReport; onChange: (r: AReport, s: 'attended' | 'resolved') => void }) {
  const conf = reportConfidence(r);
  const origin: [number, number] | null = typeof r.reporterLatitude === 'number' && typeof r.reporterLongitude === 'number' ? [r.reporterLatitude, r.reporterLongitude] : null;
  const dist = origin ? distanceMeters(origin[0], origin[1], r.latitude, r.longitude) : null;
  return (
    <Card as="section" className="animate-fade-up" key={r.reportId} accent={reportPriority({ urgency: r.urgency ?? null })}>
      <div className="flex items-start justify-between gap-2 mb-2">
        <h2 className="text-base font-semibold text-text">{r.type ? TYPE_LABELS[r.type] : 'Sin clasificar'}</h2>
        <Badge variant="neutral">{REPORT_STATUS_LABELS[r.status]}</Badge>
      </div>
      <p className="text-sm text-text mb-2">{r.description}</p>
      <p className="text-xs text-text-soft">{formatDateTime(r.createdAt)} · Incidente (B): {r.latitude.toFixed(5)}, {r.longitude.toFixed(5)}</p>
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
      {r.photoUrl && <img src={r.photoUrl} alt="Foto del reporte (copia sin metadatos)" className="mt-2 w-full h-40 object-cover rounded-card" />}
      {r.status !== 'resolved' ? (
        <div className="flex gap-2 mt-3">
          {r.status !== 'attended' && <Button variant="secondary" fullWidth onClick={() => onChange(r, 'attended')}><CircleCheck size={16} aria-hidden="true" />Atendido</Button>}
          <Button fullWidth onClick={() => onChange(r, 'resolved')}><CircleCheck size={16} aria-hidden="true" />Resuelto</Button>
        </div>
      ) : <p className="text-xs mt-3 text-text-soft">Resuelto. Se puede deshacer desde el aviso justo después de marcarlo.</p>}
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
