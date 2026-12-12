import { useCallback, useEffect, useRef, useState } from 'react';
import { loadMyRequests, refreshRequest, RequestView, WRITES_MODE, UNAVAILABLE_MESSAGE, ApiError } from '../data/contributions';
import { useSession } from '../data/session';
import { useDemoRevision } from '../data/devDemo';
import { bumpData } from '../data/dataEvents';
import { formatDateTime } from '../data/demoData';
import { StatusBadge } from '../components/RequestOutcome';
import SimulatedBadge from '../components/SimulatedBadge';
import SessionModal from '../components/SessionModal';

const C = { bg: '#F5F7F3', ink: '#102F42', green: '#00685F', greenLight: '#E6F2F1', greenBorder: '#B2D8D5', muted: '#5A7384', border: '#D6DDE2' };
const OPEN = new Set(['pending', 'verifying']);

interface Props { onBack: () => void; onOpenIncident: (id: string) => void }

export default function MyRequests({ onBack, onOpenIncident }: Props) {
  const session = useSession();
  const demoRevision = useDemoRevision();
  const [items, setItems] = useState<RequestView[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [showLogin, setShowLogin] = useState(false);
  const seenApproved = useRef<Set<string> | null>(null);

  const load = useCallback(async () => {
    if (!session) { setItems([]); setLoading(false); return; }
    try {
      const list = await loadMyRequests();
      // Una aprobación que no estaba en la carga anterior actualiza mapa, monitor y ficha
      const approved = list.filter((r) => r.status === 'approved').map((r) => r.requestId);
      const prev = seenApproved.current;
      if (prev && WRITES_MODE === 'server' && approved.some((id) => !prev.has(id))) bumpData();
      seenApproved.current = new Set(approved);
      setItems(list);
      setError('');
    } catch (e) {
      setError(e instanceof ApiError ? e.message : 'No se pudieron cargar tus solicitudes.');
    } finally {
      setLoading(false);
    }
  }, [session]);

  useEffect(() => { load(); }, [load, demoRevision]);

  // Sondeo mientras haya solicitudes abiertas (solo servidor; la demo avisa por su almacén)
  const openIds = items.filter((r) => OPEN.has(r.status)).map((r) => r.requestId).join(',');
  useEffect(() => {
    if (WRITES_MODE !== 'server' || !openIds) return;
    const t = setInterval(async () => {
      const ids = openIds.split(',');
      const fresh = await Promise.all(ids.map((id) => refreshRequest(id).catch(() => undefined)));
      setItems((prev) => prev.map((r) => fresh.find((f) => f?.requestId === r.requestId) ?? r));
    }, 3000);
    return () => clearInterval(t);
  }, [openIds]);

  return (
    <div className="min-h-screen" style={{ background: C.bg, fontFamily: "'Inter', system-ui, sans-serif" }}>
      {showLogin && <SessionModal onClose={() => setShowLogin(false)} onSignedIn={() => setShowLogin(false)} purpose="Inicia sesión para ver tus solicitudes." />}
      <header className="sticky top-0 z-10" style={{ background: '#fff', borderBottom: `1px solid ${C.border}` }}>
        <div className="max-w-2xl mx-auto px-4 py-3 flex items-center gap-3">
          <button onClick={onBack} aria-label="Volver al mapa" className="p-2 rounded-xl focus:outline-none focus:ring-2" style={{ color: C.muted }}>
            <svg width="18" height="18" fill="none" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" d="M10 19l-7-7m0 0l7-7m-7 7h18" />
            </svg>
          </button>
          <img src="/brand/trama-logo.png" alt="Trama" style={{ height: 24, width: 'auto' }} className="hidden sm:block" />
          <div className="flex-1 min-w-0">
            <h1 className="text-sm font-semibold" style={{ color: C.ink }}>Mis solicitudes</h1>
            <p className="text-xs truncate" style={{ color: C.muted }}>{session ? session.user : 'Sin sesión'}</p>
          </div>
          {WRITES_MODE === 'server' && session && (
            <button onClick={() => { setLoading(true); load(); }} className="text-xs font-semibold px-3 py-2 rounded-xl border" style={{ color: C.ink, borderColor: C.border }}>
              Actualizar
            </button>
          )}
        </div>
      </header>

      <main className="max-w-2xl mx-auto px-4 py-5 space-y-3">
        {WRITES_MODE === 'unavailable' ? (
          <p className="text-sm" style={{ color: C.muted }}>{UNAVAILABLE_MESSAGE}</p>
        ) : !session ? (
          <div className="bg-white rounded-2xl border p-6 text-center space-y-3" style={{ borderColor: C.border }}>
            <p className="text-sm" style={{ color: C.muted }}>Inicia sesión para ver el estado de tus altas y retiros.</p>
            <button onClick={() => setShowLogin(true)} className="text-white font-semibold px-5 py-2.5 rounded-xl text-sm" style={{ background: C.green }}>
              Iniciar sesión
            </button>
          </div>
        ) : loading ? (
          <p className="text-sm" role="status" style={{ color: C.muted }}>Cargando…</p>
        ) : error ? (
          <div role="alert" className="rounded-xl px-4 py-3 text-sm" style={{ background: '#FEF2F2', color: '#991B1B' }}>
            {error} <button onClick={() => { setLoading(true); load(); }} className="ml-1 font-semibold underline">Reintentar</button>
          </div>
        ) : items.length === 0 ? (
          <p className="text-sm" style={{ color: C.muted }}>Todavía no enviaste solicitudes.</p>
        ) : (
          items.map((r) => (
            <article key={r.requestId} className="bg-white rounded-2xl border p-4 space-y-2" style={{ borderColor: C.border }} data-request-id={r.requestId}>
              <div className="flex flex-wrap items-center gap-2">
                <StatusBadge status={r.status} />
                <span className="text-xs font-semibold" style={{ color: C.ink }}>{r.type === 'alta' ? 'Alta' : 'Retiro'}</span>
                <span className="text-xs" style={{ color: C.muted }}>{formatDateTime(r.createdAt)}</span>
                {r.simulated && <SimulatedBadge small />}
              </div>
              <p className="text-sm font-medium" style={{ color: C.ink }}>
                {r.type === 'alta' && r.alta ? `${r.alta.eventType} — ${r.alta.district}` : `Incidente ${r.retiro?.incidentId ?? ''}`}
              </p>
              {r.resultMessage && <p className="text-sm" style={{ color: C.muted }}>{r.resultMessage}</p>}
              {r.result && r.result.action !== 'retired' && (
                <button onClick={() => onOpenIncident(r.result!.incidentId)} className="text-sm font-semibold underline-offset-2 hover:underline" style={{ color: C.green }}>
                  Ver incidente
                </button>
              )}
              {r.result?.action === 'retired' && (
                <button onClick={() => onOpenIncident(r.result!.incidentId)} className="text-sm font-semibold underline-offset-2 hover:underline" style={{ color: C.green }}>
                  Ver enlace del incidente retirado
                </button>
              )}
            </article>
          ))
        )}
      </main>
    </div>
  );
}
