import { FormEvent, useCallback, useEffect, useState } from 'react';
import { ArrowLeft, ShieldCheck, LogIn, LogOut, Undo2, Trash2, History, Save } from 'lucide-react';
import { Card } from '../components/Card';
import { Badge } from '../components/Badge';
import { Button } from '../components/Button';
import { PageHeader } from '../components/PageHeader';
import { EmptyState } from '../components/EmptyState';
import { CardSkeleton } from '../components/Skeleton';
import { Field, inputCls } from '../components/Field';
import { ACCOUNTS_ENABLED } from '../config';
import { AuthError, signIn, signOut, useSession } from '../lib/session';
import { AdminIncident, ADMIN_STATUSES, MIN_ADMIN_REASON, WriteError, loadAdminIncidents, notifyDataChanged, saveAdminChange } from '../lib/writes';
import { CATEGORY_LABELS, IncidentCategory } from '../types';
import { formatDateTime } from '../lib/priority';

/** Administración de Trama: edición directa, retiro y restauración. Sin foto ni IA; el servidor valida el grupo. */
export default function Admin({ onBack, onOpen }: { onBack: () => void; onOpen: (id: string) => void }) {
  const session = useSession();
  return (
    <div className="max-w-4xl mx-auto w-full px-4 pt-4 pb-28 md:pb-8">
      <button onClick={onBack} className="flex items-center gap-1 text-sm font-medium min-h-touch text-primary mb-1"><ArrowLeft size={16} aria-hidden="true" />Volver</button>
      <PageHeader title="Administración" sub="Acceso privado · los cambios se guardan directo y quedan en el historial" icon={<ShieldCheck size={26} />}
        actions={session?.role === 'admin' && <Button variant="ghost" size="sm" onClick={signOut}><LogOut size={14} aria-hidden="true" />Salir</Button>} />
      <div className="mt-4">
        {!ACCOUNTS_ENABLED ? <EmptyState icon={<ShieldCheck size={26} />} title="Administración no disponible" text="Faltan VITE_USER_POOL_ID y VITE_USER_POOL_CLIENT_ID en esta instalación." />
          : session?.role === 'admin' ? <Panel onOpen={onOpen} /> : <AdminLogin citizen={session?.user} />}
      </div>
    </div>
  );
}

function AdminLogin({ citizen }: { citizen?: string }) {
  const [user, setUser] = useState(''); const [password, setPassword] = useState('');
  const [error, setError] = useState(''); const [busy, setBusy] = useState(false);
  async function submit(e: FormEvent) {
    e.preventDefault(); if (busy) return;
    setBusy(true); setError('');
    try { const s = await signIn(user, password); if (s.role !== 'admin') setError('Esta cuenta no tiene permisos de administración.'); }
    catch (err) { setError(err instanceof AuthError ? err.message : 'No se pudo iniciar sesión.'); } finally { setBusy(false); }
  }
  return (
    <Card padding="lg" className="max-w-sm mx-auto">
      <form onSubmit={submit} className="grid gap-3">
        <h2 className="text-lg font-bold text-text">Ingreso de administración</h2>
        {citizen && <p role="alert" className="text-xs rounded-card px-3 py-2 bg-high-bg text-high-fg">La cuenta {citizen} es ciudadana y no tiene acceso a esta sección.</p>}
        <Field label="Correo"><input type="email" value={user} onChange={e => setUser(e.target.value)} autoComplete="username" className={inputCls} /></Field>
        <Field label="Contraseña"><input type="password" value={password} onChange={e => setPassword(e.target.value)} autoComplete="current-password" className={inputCls} /></Field>
        {error && <p role="alert" className="text-xs text-high-fg">{error}</p>}
        <Button type="submit" size="lg" fullWidth loading={busy}><LogIn size={16} aria-hidden="true" />Ingresar</Button>
      </form>
    </Card>
  );
}

function Panel({ onOpen }: { onOpen: (id: string) => void }) {
  const [items, setItems] = useState<AdminIncident[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [showRetired, setShowRetired] = useState(true);
  const [q, setQ] = useState('');
  const load = useCallback(async () => {
    try { setItems(await loadAdminIncidents()); setError(''); } catch (e) { setError(e instanceof WriteError ? e.message : 'No se pudieron cargar los incidentes.'); } finally { setLoading(false); }
  }, []);
  useEffect(() => { void load(); }, [load]);
  const ql = q.trim().toLowerCase();
  const visible = items.filter(i => (showRetired || !i.retired) && (!ql || [i.title, i.incidentId, i.district].some(v => v?.toLowerCase().includes(ql))));
  return (
    <div className="grid gap-3">
      <div className="flex flex-wrap items-center gap-3">
        <input type="search" value={q} onChange={e => setQ(e.target.value)} placeholder="Buscar por título, ID o distrito" aria-label="Buscar incidente" className={`${inputCls} flex-1 min-w-48`} />
        <label className="flex items-center gap-2 text-sm text-text-soft min-h-touch"><input type="checkbox" checked={showRetired} onChange={e => setShowRetired(e.target.checked)} />Mostrar retirados</label>
      </div>
      {loading && <><CardSkeleton /><CardSkeleton /></>}
      {error && <p role="alert" className="rounded-card px-4 py-3 text-sm bg-high-bg text-high-fg">{error} <button onClick={() => { setLoading(true); void load(); }} className="ml-1 font-semibold underline">Reintentar</button></p>}
      {!loading && !error && visible.length === 0 && <EmptyState icon={<ShieldCheck size={26} />} title="Sin resultados" />}
      {visible.map(i => <Row key={`${i.incidentId}:${i.version}`} item={i} onOpen={onOpen} onSaved={() => { notifyDataChanged(); void load(); }} />)}
    </div>
  );
}

function Row({ item, onOpen, onSaved }: { item: AdminIncident; onOpen: (id: string) => void; onSaved: () => void }) {
  const [title, setTitle] = useState(item.title);
  const [status, setStatus] = useState(item.status);
  const [pending, setPending] = useState<null | 'retire' | 'restore'>(null);
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [hist, setHist] = useState(false);
  const dirty = title.trim() !== item.title || status !== item.status;

  async function run(change: Omit<Parameters<typeof saveAdminChange>[1], 'expectedVersion'>, okText: string) {
    setBusy(true); setMsg(null);
    try { await saveAdminChange(item.incidentId, { expectedVersion: item.version, ...change }); setMsg({ ok: true, text: okText }); setPending(null); setReason(''); onSaved(); }
    catch (e) { setMsg({ ok: false, text: e instanceof WriteError ? (e.code === 'VERSION_CONFLICT' ? 'El incidente cambió mientras lo editabas. Recarga y vuelve a intentarlo.' : e.message) : 'No se pudo guardar.' }); }
    finally { setBusy(false); }
  }
  const save = () => run({ ...(title.trim() !== item.title ? { title: title.trim() } : {}), ...(status !== item.status ? { status } : {}) }, 'Guardado. El mapa, el monitor y la ficha ya muestran el cambio.');

  return (
    <Card as="article" accent={item.retired ? 'high' : 'primary'}>
      <div className="flex flex-wrap items-center gap-2 text-xs text-text-soft">
        <span className="font-mono break-all">{item.incidentId}</span>
        <span>· {CATEGORY_LABELS[item.category as IncidentCategory] ?? item.category}{item.district ? ` · ${item.district}` : ''} · versión {item.version}</span>
        {item.retired && <Badge variant="high">Retirado</Badge>}
      </div>
      {item.retired && item.retirementReason && <p className="text-xs text-text-soft mt-1">{item.retiredAt && `Retirado el ${formatDateTime(item.retiredAt)}. `}Motivo: {item.retirementReason}</p>}
      <div className="grid sm:grid-cols-[1fr_220px] gap-3 mt-3">
        <Field label="Título"><input value={title} onChange={e => setTitle(e.target.value)} className={inputCls} /></Field>
        <Field label="Estado"><select value={status} onChange={e => setStatus(e.target.value)} className={inputCls}>{ADMIN_STATUSES.map(s => <option key={s.value} value={s.value}>{s.label}</option>)}{!ADMIN_STATUSES.some(s => s.value === item.status) && <option value={item.status}>{item.status}</option>}</select></Field>
      </div>
      <div className="flex flex-wrap items-center gap-2 mt-3">
        <Button onClick={save} disabled={!dirty || busy}><Save size={16} aria-hidden="true" />Guardar</Button>
        {item.retired ? <Button variant="secondary" onClick={() => setPending(pending === 'restore' ? null : 'restore')}><Undo2 size={16} aria-hidden="true" />Restaurar</Button>
          : <Button variant="danger" onClick={() => setPending(pending === 'retire' ? null : 'retire')}><Trash2 size={16} aria-hidden="true" />Retirar</Button>}
        <Button variant="ghost" onClick={() => setHist(v => !v)} aria-expanded={hist}><History size={16} aria-hidden="true" />{hist ? 'Ocultar historial' : 'Historial'}</Button>
        <Button variant="ghost" onClick={() => onOpen(item.incidentId)}>Ver ficha</Button>
      </div>
      {pending && (
        <div className={`mt-3 rounded-card border p-3 grid gap-2 ${pending === 'retire' ? 'border-high bg-high-bg' : 'border-primary bg-primary-soft'}`}>
          <Field label={pending === 'retire' ? 'Motivo del retiro' : 'Motivo de la restauración'} hint={`Mínimo ${MIN_ADMIN_REASON} caracteres. Queda registrado en el historial.`}>
            <textarea value={reason} onChange={e => setReason(e.target.value)} rows={2} maxLength={500} className={`${inputCls} py-3`} />
          </Field>
          <div className="flex gap-2">
            <Button variant={pending === 'retire' ? 'danger' : 'primary'} disabled={reason.trim().length < MIN_ADMIN_REASON || busy} onClick={() => run({ action: pending, reason: reason.trim() }, pending === 'retire' ? 'Incidente retirado del mapa y del monitor.' : 'Incidente restaurado en el mapa y el monitor.')}>
              {pending === 'retire' ? 'Confirmar retiro' : 'Confirmar restauración'}
            </Button>
            <Button variant="ghost" onClick={() => { setPending(null); setReason(''); }}>Cancelar</Button>
          </div>
        </div>
      )}
      {msg && <p role="status" className={`text-xs mt-2 ${msg.ok ? 'text-verified-fg' : 'text-high-fg'}`}>{msg.text}</p>}
      {hist && (
        <div className="border-t border-border mt-3 pt-3 grid gap-3">
          <ol className="grid gap-2">{[...(item.history ?? [])].reverse().map((h, n) => <li key={n} className="text-xs"><span className="text-text-soft">{formatDateTime(h.date)}</span><span className="block text-text">{h.event}</span></li>)}</ol>
          {(item.audit ?? []).length > 0 && (
            <div>
              <p className="text-xs font-semibold text-text mb-1">Auditoría (privada)</p>
              <ul className="grid gap-1">{[...(item.audit ?? [])].reverse().map((a, n) => (
                <li key={n} className="text-xs text-text-soft">{formatDateTime(a.at)} · {a.actorName} · {a.via === 'admin' ? 'administración' : 'solicitud ciudadana'} · {a.action}{Object.keys(a.changes).length > 0 && ` · ${Object.entries(a.changes).map(([k, v]) => `${k}: ${String(v.from)} → ${String(v.to)}`).join('; ')}`}</li>
              ))}</ul>
            </div>
          )}
        </div>
      )}
    </Card>
  );
}
