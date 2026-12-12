import { useCallback, useEffect, useState } from 'react';
import { IncidentStatus, STATUS_LABEL, CATEGORY_LABEL, IncidentCategory, formatDate, formatDateTime } from '../data/demoData';
import { DEMO_ACCOUNTS, resetDemo, useDemoRevision } from '../data/devDemo';
import { AUTH_MODE, AuthError, signIn, signOut, useSession } from '../data/session';
import {
  AdminItem, ApiError, loadAdminIncidents, saveAdminChange, UNAVAILABLE_MESSAGE, WRITES_MODE,
} from '../data/contributions';
import SimulatedBadge from '../components/SimulatedBadge';

const C = {
  bg: '#F5F7F3', ink: '#102F42', green: '#00685F', greenLight: '#E6F2F1',
  greenBorder: '#B2D8D5', muted: '#5A7384', border: '#D6DDE2',
};

const STATUSES = Object.keys(STATUS_LABEL) as IncidentStatus[];

interface Props {
  onBack: () => void;
  onOpenSheet: (id: string) => void;
}

export default function Admin({ onBack, onOpenSheet }: Props) {
  const session = useSession();

  return (
    <div className="min-h-screen" style={{ background: C.bg, fontFamily: "'Inter', system-ui, sans-serif" }}>
      <header className="sticky top-0 z-10" style={{ background: '#fff', borderBottom: `1px solid ${C.border}` }}>
        <div className="max-w-4xl mx-auto px-4 py-3 flex items-center gap-3">
          <button onClick={onBack} aria-label="Volver al mapa" className="p-2 rounded-xl focus:outline-none focus:ring-2" style={{ color: C.muted }}>
            <svg width="18" height="18" fill="none" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" d="M10 19l-7-7m0 0l7-7m-7 7h18" />
            </svg>
          </button>
          <img src="/brand/trama-logo.png" alt="Trama" style={{ height: 24, width: 'auto' }} className="hidden sm:block" />
          <div className="hidden sm:block h-4 w-px" style={{ background: C.border }} aria-hidden="true" />
          <div className="flex-1 min-w-0">
            <h1 className="text-sm font-semibold" style={{ color: C.ink }}>Administración</h1>
            <p className="text-xs" style={{ color: C.muted }}>
              Acceso privado{AUTH_MODE === 'demo' ? ' · demo de desarrollo' : ''}
            </p>
          </div>
          {session?.role === 'admin' && (
            <button onClick={signOut} className="text-xs font-semibold px-3 py-2 rounded-xl border" style={{ color: C.ink, borderColor: C.border }}>
              Cerrar sesión
            </button>
          )}
        </div>
      </header>

      <main className="max-w-4xl mx-auto px-4 py-6">
        {WRITES_MODE === 'unavailable' ? (
          <Notice title="Administración no disponible" text={UNAVAILABLE_MESSAGE} />
        ) : session?.role === 'admin' ? (
          <Panel user={session.user} onOpenSheet={onOpenSheet} />
        ) : (
          <AdminLogin citizenUser={session?.role === 'citizen' ? session.user : undefined} />
        )}
      </main>
    </div>
  );
}

function Notice({ title, text }: { title: string; text: string }) {
  return (
    <div className="max-w-sm mx-auto bg-white rounded-2xl border p-6 text-center" style={{ borderColor: C.border }}>
      <h2 className="text-base font-semibold mb-2" style={{ color: C.ink }}>{title}</h2>
      <p className="text-sm" style={{ color: C.muted }}>{text}</p>
    </div>
  );
}

function AdminLogin({ citizenUser }: { citizenUser?: string }) {
  const [user, setUser] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (busy) return;
    setBusy(true);
    setError('');
    try {
      const s = await signIn(user, password);
      if (s.role !== 'admin') setError('Esta cuenta no tiene permisos de administración.');
    } catch (err) {
      setError(err instanceof AuthError ? err.message : 'No se pudo iniciar sesión.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={submit} className="max-w-sm mx-auto bg-white rounded-2xl border p-6 space-y-3" style={{ borderColor: C.border }}>
      <h2 className="text-base font-semibold" style={{ color: C.ink }}>Ingreso de administración</h2>
      {citizenUser && (
        <p role="alert" className="text-xs rounded-lg px-3 py-2" style={{ background: '#FEF2F2', color: '#991B1B' }}>
          La cuenta {citizenUser} es ciudadana y no tiene acceso a esta sección.
        </p>
      )}
      <label className="block text-xs font-medium" style={{ color: C.muted }}>
        {AUTH_MODE === 'cognito' ? 'Correo' : 'Usuario'}
        <input
          value={user}
          onChange={(e) => setUser(e.target.value)}
          autoComplete="username"
          className="mt-1 w-full border rounded-xl px-4 py-3 text-base sm:text-sm focus:outline-none focus:ring-2"
          style={{ borderColor: C.border, color: C.ink }}
        />
      </label>
      <label className="block text-xs font-medium" style={{ color: C.muted }}>
        Contraseña
        <input
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          type="password"
          autoComplete="current-password"
          className="mt-1 w-full border rounded-xl px-4 py-3 text-base sm:text-sm focus:outline-none focus:ring-2"
          style={{ borderColor: C.border, color: C.ink }}
        />
      </label>
      {error && <p role="alert" className="text-xs" style={{ color: '#B91C1C' }}>{error}</p>}
      <button type="submit" disabled={busy} className="w-full text-white font-semibold py-3 rounded-xl text-sm disabled:opacity-60" style={{ background: C.green }}>
        {busy ? 'Ingresando…' : 'Ingresar'}
      </button>
      {AUTH_MODE === 'demo' && (
        <p className="text-[11px] leading-snug rounded-lg px-3 py-2 border" style={{ background: '#F3E8FF', color: '#6B21A8', borderColor: '#E9D5FF' }}>
          Demo de desarrollo · acceso de prueba: <strong>{DEMO_ACCOUNTS.admin.user}</strong> / <strong>{DEMO_ACCOUNTS.admin.password}</strong>
        </p>
      )}
    </form>
  );
}

function Panel({ user, onOpenSheet }: { user: string; onOpenSheet: (id: string) => void }) {
  const demoRevision = useDemoRevision();
  const [items, setItems] = useState<AdminItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [showRetired, setShowRetired] = useState(true);

  const load = useCallback(async () => {
    try {
      setItems(await loadAdminIncidents());
      setError('');
    } catch (e) {
      setError(e instanceof ApiError ? e.message : 'No se pudieron cargar los incidentes.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { load(); }, [load, demoRevision]);

  const visible = items.filter((i) => showRetired || !i.retired);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <h2 className="text-base font-semibold mr-auto" style={{ color: C.ink }}>Incidentes</h2>
        <label className="flex items-center gap-1.5 text-xs" style={{ color: C.muted }}>
          <input type="checkbox" checked={showRetired} onChange={(e) => setShowRetired(e.target.checked)} />
          Mostrar retirados
        </label>
        <span className="text-xs" style={{ color: C.muted }}>Sesión: {user}</span>
      </div>
      <p className="text-xs" style={{ color: C.muted }}>
        Los cambios de administración se guardan directamente, sin foto ni verificación por IA, y quedan en el historial.
      </p>
      {loading && <p className="text-sm" role="status" style={{ color: C.muted }}>Cargando…</p>}
      {error && (
        <div role="alert" className="rounded-xl px-4 py-3 text-sm" style={{ background: '#FEF2F2', color: '#991B1B' }}>
          {error} <button onClick={() => { setLoading(true); load(); }} className="ml-1 font-semibold underline">Reintentar</button>
        </div>
      )}
      {visible.map((inc) => (
        <Row key={inc.id + ':' + inc.version} item={inc} onOpenSheet={onOpenSheet} onSaved={load} />
      ))}
      {AUTH_MODE === 'demo' && (
        <div className="pt-4 border-t" style={{ borderColor: C.border }}>
          <button
            onClick={() => { if (confirm('¿Borrar altas, retiros, ediciones y solicitudes de la demo en este navegador?')) resetDemo(); }}
            className="text-xs font-medium underline"
            style={{ color: C.muted }}
          >
            Restablecer datos de la demo
          </button>
        </div>
      )}
    </div>
  );
}

type Pending = null | 'retire' | 'restore';

function Row({ item, onOpenSheet, onSaved }: { item: AdminItem; onOpenSheet: (id: string) => void; onSaved: () => void }) {
  const [title, setTitle] = useState(item.title);
  const [status, setStatus] = useState<IncidentStatus>(item.status);
  const [pending, setPending] = useState<Pending>(null);
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [showHistory, setShowHistory] = useState(false);

  const dirty = title.trim() !== item.title || status !== item.status;

  async function run(change: Parameters<typeof saveAdminChange>[1], okText: string) {
    setBusy(true);
    setMsg(null);
    try {
      await saveAdminChange(item.id, change);
      setMsg({ ok: true, text: okText });
      setPending(null);
      setReason('');
      onSaved();
    } catch (e) {
      setMsg({ ok: false, text: e instanceof ApiError ? e.message : 'No se pudo guardar.' });
    } finally {
      setBusy(false);
    }
  }

  function save() {
    const change: Parameters<typeof saveAdminChange>[1] = { expectedVersion: item.version };
    if (title.trim() !== item.title) change.title = title.trim();
    if (status !== item.status) change.status = status;
    run(change, 'Guardado. El mapa, el monitor y la ficha ya muestran el cambio.');
  }

  return (
    <div className="bg-white rounded-2xl border p-4 space-y-3" style={{ borderColor: item.retired ? '#FECACA' : C.border }} data-incident-id={item.id}>
      <div className="flex flex-wrap items-center gap-2 text-xs" style={{ color: C.muted }}>
        <span className="font-mono break-all">{item.id}</span>
        <span>· {CATEGORY_LABEL[item.category as IncidentCategory] ?? item.category} · {item.district} · {item.eventDate ? formatDate(item.eventDate) : ''}</span>
        <span>· versión {item.version}</span>
        {item.retired && (
          <span className="font-semibold px-2 py-0.5 rounded-full" style={{ background: '#FEF2F2', color: '#B91C1C' }}>Retirado</span>
        )}
        {item.simulatedVerification && <SimulatedBadge small />}
      </div>

      {item.retired && item.retirementReason && (
        <p className="text-xs" style={{ color: C.muted }}>
          Retirado {item.retiredAt ? `el ${formatDateTime(item.retiredAt)}` : ''}. Motivo: {item.retirementReason}
        </p>
      )}

      <div className="grid grid-cols-1 sm:grid-cols-[1fr_220px] gap-2">
        <label className="block text-xs font-medium" style={{ color: C.muted }}>
          Título
          <input
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            aria-label={`Título de ${item.id}`}
            className="mt-1 w-full border rounded-xl px-3 py-2.5 text-base sm:text-sm focus:outline-none focus:ring-2"
            style={{ borderColor: C.border, color: C.ink }}
          />
        </label>
        <label className="block text-xs font-medium" style={{ color: C.muted }}>
          Estado
          <select
            value={status}
            onChange={(e) => setStatus(e.target.value as IncidentStatus)}
            aria-label={`Estado de ${item.id}`}
            className="mt-1 w-full border rounded-xl px-3 py-2.5 text-base sm:text-sm bg-white focus:outline-none focus:ring-2"
            style={{ borderColor: C.border, color: C.ink }}
          >
            {STATUSES.map((s) => <option key={s} value={s}>{STATUS_LABEL[s]}</option>)}
          </select>
        </label>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <button
          onClick={save}
          disabled={!dirty || busy}
          className="text-white text-sm font-semibold px-4 py-2.5 rounded-xl disabled:opacity-40 disabled:cursor-not-allowed"
          style={{ background: C.green }}
        >
          Guardar
        </button>
        {item.retired ? (
          <button
            onClick={() => setPending(pending === 'restore' ? null : 'restore')}
            className="text-sm font-semibold px-4 py-2.5 rounded-xl border"
            style={{ color: C.green, borderColor: C.greenBorder, background: C.greenLight }}
          >
            Restaurar
          </button>
        ) : (
          <button
            onClick={() => setPending(pending === 'retire' ? null : 'retire')}
            className="text-sm font-semibold px-4 py-2.5 rounded-xl border"
            style={{ color: '#B91C1C', borderColor: '#FECACA', background: '#fff' }}
          >
            Retirar
          </button>
        )}
        <button onClick={() => setShowHistory((v) => !v)} className="text-sm font-medium px-2 py-2.5" style={{ color: C.ink }} aria-expanded={showHistory}>
          {showHistory ? 'Ocultar historial' : 'Historial'}
        </button>
        {!item.retired && (
          <button onClick={() => onOpenSheet(item.id)} className="text-sm font-medium underline-offset-2 hover:underline px-2 py-2.5" style={{ color: C.green }}>
            Ver ficha
          </button>
        )}
      </div>

      {pending && (
        <div className="rounded-xl border p-3 space-y-2" style={{ borderColor: pending === 'retire' ? '#FECACA' : C.greenBorder, background: pending === 'retire' ? '#FEF2F2' : C.greenLight }}>
          <label className="block text-xs font-medium" style={{ color: C.ink }}>
            {pending === 'retire' ? 'Motivo del retiro' : 'Motivo de la restauración'}
            <textarea
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              rows={2}
              maxLength={500}
              aria-label={pending === 'retire' ? 'Motivo del retiro' : 'Motivo de la restauración'}
              className="mt-1 w-full border rounded-xl px-3 py-2 text-base sm:text-sm bg-white focus:outline-none focus:ring-2"
              style={{ borderColor: C.border, color: C.ink }}
            />
          </label>
          <div className="flex flex-wrap gap-2">
            <button
              onClick={() => run(
                { expectedVersion: item.version, action: pending, reason: reason.trim() },
                pending === 'retire' ? 'Incidente retirado del mapa y del monitor.' : 'Incidente restaurado en el mapa y el monitor.',
              )}
              disabled={reason.trim().length < 5 || busy}
              className="text-white text-sm font-semibold px-4 py-2.5 rounded-xl disabled:opacity-40 disabled:cursor-not-allowed"
              style={{ background: pending === 'retire' ? '#B91C1C' : C.green }}
            >
              {pending === 'retire' ? 'Confirmar retiro' : 'Confirmar restauración'}
            </button>
            <button onClick={() => { setPending(null); setReason(''); }} className="text-sm font-medium px-3 py-2.5" style={{ color: C.muted }}>
              Cancelar
            </button>
          </div>
          <p className="text-[11px]" style={{ color: C.muted }}>Mínimo 5 caracteres. Queda registrado en el historial.</p>
        </div>
      )}

      {msg && <p role="status" className="text-xs" style={{ color: msg.ok ? C.green : '#B91C1C' }}>{msg.text}</p>}

      {showHistory && (
        <div className="border-t pt-3 space-y-3" style={{ borderColor: C.border }}>
          <ol className="space-y-2">
            {[...item.history].reverse().map((h, i) => (
              <li key={i} className="text-xs">
                <span style={{ color: C.muted }}>{formatDateTime(h.date)}</span>
                <span className="block" style={{ color: C.ink }}>{h.event}</span>
              </li>
            ))}
          </ol>
          {item.audit.length > 0 && (
            <div>
              <p className="text-xs font-semibold mb-1" style={{ color: C.ink }}>Auditoría (privada)</p>
              <ul className="space-y-1">
                {[...item.audit].reverse().map((a, i) => (
                  <li key={i} className="text-[11px]" style={{ color: C.muted }}>
                    {formatDateTime(a.at)} · {a.actorName} · {a.via === 'admin' ? 'administración' : 'solicitud ciudadana'} · {a.action}
                    {Object.keys(a.changes).length > 0 && ` · ${Object.entries(a.changes).map(([k, v]) => `${k}: ${String(v.from)} → ${String(v.to)}`).join('; ')}`}
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
