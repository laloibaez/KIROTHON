import { useCallback, useEffect, useState } from 'react';
import { ShieldCheck, Undo2, Trash2, History, Save, Layers, Radio, Archive, Search, Pencil, ChevronDown } from 'lucide-react';
import { Card } from '../components/Card';
import { Badge } from '../components/Badge';
import { Button } from '../components/Button';
import { EmptyState } from '../components/EmptyState';
import { CardSkeleton } from '../components/Skeleton';
import { Field, inputCls } from '../components/Field';
import { StatCard } from '../components/StatCard';
import { FilterChips, Chip } from '../components/FilterChips';
import { IconChip } from '../components/IconChip';
import { isCurrentYear } from '../lib/season';
import { AdminIncident, ADMIN_STATUSES, MIN_ADMIN_REASON, WriteError, loadAdminIncidents, notifyDataChanged, saveAdminChange } from '../lib/writes';
import { CATEGORY_LABELS, IncidentCategory } from '../types';
import { formatDateTime } from '../lib/priority';
import { ZoneSelect } from '../components/ZoneSelect';
import { inZone } from '../lib/zones';

/** Incidentes oficiales: editar título y estado, retirar y restaurar. Solo trama-admin (el servidor lo vuelve a comprobar). */
export default function OfficialIncidents({ onOpen }: { onOpen: (id: string) => void }) {
  const [items, setItems] = useState<AdminIncident[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [view, setView] = useState<'active' | 'retired' | 'all'>('active');
  const [q, setQ] = useState('');
  const [zone, setZone] = useState('');
  const load = useCallback(async () => {
    try { setItems(await loadAdminIncidents()); setError(''); } catch (e) { setError(e instanceof WriteError ? e.message : 'No se pudieron cargar los incidentes.'); } finally { setLoading(false); }
  }, []);
  useEffect(() => { void load(); }, [load]);
  const current = items.filter(i => isCurrentYear((i as { eventDate?: string }).eventDate));
  const active = current.filter(i => !i.retired);
  const retired = current.filter(i => i.retired);
  const ql = q.trim().toLowerCase();
  const base = view === 'active' ? active : view === 'retired' ? retired : current;
  const visible = base.filter(i => inZone(i.zoneUbigeo, zone)).filter(i => !ql || [i.title, i.incidentId, i.district].some(v => v?.toLowerCase().includes(ql)));
  const chips: Chip<'active' | 'retired' | 'all'>[] = [
    { id: 'active', label: 'Publicados', count: active.length }, { id: 'retired', label: 'Retirados', count: retired.length }, { id: 'all', label: 'Todos', count: current.length },
  ];
  return (
    <div className="grid gap-4">
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 stagger">
        <StatCard tone="primary" icon={<Layers size={22} />} value={current.length} title="Incidentes" note="Temporada actual" />
        <StatCard tone="verified" icon={<Radio size={22} />} value={active.length} title="Publicados" />
        <StatCard tone="high" icon={<Archive size={22} />} value={retired.length} title="Retirados" />
      </div>
      <div className="flex flex-wrap items-center gap-3">
        <label className="flex items-center gap-2 rounded-full px-4 border border-border bg-card min-h-touch flex-1 min-w-48 focus-within:border-primary transition-colors duration-fast">
          <Search size={14} className="text-text-soft" aria-hidden="true" />
          <input type="search" value={q} onChange={e => setQ(e.target.value)} placeholder="Buscar por título, ID o distrito" aria-label="Buscar incidente" className="flex-1 bg-transparent text-sm outline-none text-text placeholder:text-text-soft" />
        </label>
        <FilterChips chips={chips} value={view} onChange={setView} label="Filtrar incidentes" />
      </div>
      <details className="rounded-card border border-border bg-card" open={Boolean(zone)}>
        <summary className="px-4 min-h-touch flex items-center text-sm font-semibold text-text cursor-pointer">Filtrar por zona{zone ? ' (activo)' : ''}</summary>
        <div className="px-4 pb-4 grid gap-2"><ZoneSelect value={zone} onChange={setZone} idPrefix="admin-inc" compact />{zone && <button onClick={() => setZone('')} className="justify-self-start text-xs font-semibold text-primary min-h-touch">Quitar filtro</button>}</div>
      </details>
      {loading && <><CardSkeleton /><CardSkeleton /></>}
      {error && <p role="alert" className="rounded-card px-4 py-3 text-sm bg-high-bg text-high-fg">{error} <button onClick={() => { setLoading(true); void load(); }} className="ml-1 font-semibold underline">Reintentar</button></p>}
      {!loading && !error && visible.length === 0 && <EmptyState icon={<ShieldCheck size={26} />} title="Sin resultados" text="Cambia el filtro o la búsqueda." />}
      <div className="grid gap-3 stagger" key={`${view}-${ql}-${zone}`}>
        {visible.map(i => <Row key={`${i.incidentId}:${i.version}`} item={i} onOpen={onOpen} onSaved={() => { notifyDataChanged(); void load(); }} />)}
      </div>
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
  const [edit, setEdit] = useState(false);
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
      <div className="flex items-start gap-3">
        <IconChip size="sm" tone={item.retired ? 'high' : item.category === 'emergencia' ? 'high' : 'amber'}>{item.retired ? <Archive size={16} /> : <Layers size={16} />}</IconChip>
        <div className="min-w-0 flex-1">
          <p className="text-sm font-semibold text-text">{item.title}</p>
          <p className="flex flex-wrap items-center gap-x-2 text-xs text-text-soft">
            <span className="font-mono break-all">{item.incidentId}</span>
            <span>· {CATEGORY_LABELS[item.category as IncidentCategory] ?? item.category}{item.district ? ` · ${item.district}` : ''} · versión {item.version}</span>
          </p>
        </div>
        {item.retired ? <Badge variant="high">Retirado</Badge> : <Badge variant="verified">Publicado</Badge>}
        <button onClick={() => setEdit(v => !v)} aria-expanded={edit} aria-label={edit ? 'Cerrar edición' : 'Editar'} className="min-h-touch min-w-touch flex items-center justify-center text-text-soft hover:text-primary transition-colors duration-fast">
          <ChevronDown size={18} className={`transition-transform duration-base ${edit ? 'rotate-180' : ''}`} aria-hidden="true" />
        </button>
      </div>
      {item.retired && item.retirementReason && <p className="text-xs text-text-soft mt-1">{item.retiredAt && `Retirado el ${formatDateTime(item.retiredAt)}. `}Motivo: {item.retirementReason}</p>}
      {edit && <div className="grid sm:grid-cols-[1fr_220px] gap-3 mt-3 animate-fade-up">
        <Field label="Título"><input value={title} onChange={e => setTitle(e.target.value)} className={inputCls} /></Field>
        <Field label="Estado"><select value={status} onChange={e => setStatus(e.target.value)} className={inputCls}>{ADMIN_STATUSES.map(s => <option key={s.value} value={s.value}>{s.label}</option>)}{!ADMIN_STATUSES.some(s => s.value === item.status) && <option value={item.status}>{item.status}</option>}</select></Field>
      </div>}
      <div className="flex flex-wrap items-center gap-2 mt-3">
        {edit && <Button onClick={save} disabled={!dirty || busy}><Save size={16} aria-hidden="true" />Guardar</Button>}
        {!edit && <Button variant="secondary" onClick={() => setEdit(true)}><Pencil size={16} aria-hidden="true" />Editar</Button>}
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
