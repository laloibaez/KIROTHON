import { useCallback, useEffect, useRef, useState } from 'react';
import { ArrowLeft, ListChecks, LogIn, RefreshCw, ExternalLink } from 'lucide-react';
import { Card } from '../components/Card';
import { Button } from '../components/Button';
import { PageHeader } from '../components/PageHeader';
import { EmptyState } from '../components/EmptyState';
import { CardSkeleton } from '../components/Skeleton';
import { StatusBadge } from '../components/RequestOutcome';
import SessionModal from '../components/SessionModal';
import { ACCOUNTS_ENABLED } from '../config';
import { useSession } from '../lib/session';
import { loadMyRequests, getIncidentRequest, notifyDataChanged, RequestView, WriteError } from '../lib/writes';
import { formatDateTime } from '../lib/priority';

const OPEN = new Set(['pending', 'verifying']);

/** Solicitudes propias de alta y retiro, con sondeo mientras haya alguna en verificación. */
export default function MyRequests({ onBack, onOpenIncident }: { onBack: () => void; onOpenIncident: (id: string) => void }) {
  const session = useSession();
  const [items, setItems] = useState<RequestView[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [login, setLogin] = useState(false);
  const seen = useRef<Set<string> | null>(null);

  const load = useCallback(async () => {
    if (!session) { setItems([]); setLoading(false); return; }
    try {
      const list = await loadMyRequests();
      const approved = list.filter(r => r.status === 'approved').map(r => r.requestId);
      if (seen.current && approved.some(id => !seen.current!.has(id))) notifyDataChanged();
      seen.current = new Set(approved);
      setItems(list); setError('');
    } catch (e) { setError(e instanceof WriteError ? e.message : 'No se pudieron cargar tus solicitudes.'); } finally { setLoading(false); }
  }, [session]);
  useEffect(() => { void load(); }, [load]);

  const openIds = items.filter(r => OPEN.has(r.status)).map(r => r.requestId).join(',');
  useEffect(() => {
    if (!openIds) return;
    const t = setInterval(async () => {
      const fresh = await Promise.all(openIds.split(',').map(id => getIncidentRequest(id).catch(() => undefined)));
      setItems(prev => prev.map(r => fresh.find(f => f?.requestId === r.requestId) ?? r));
    }, 3000);
    return () => clearInterval(t);
  }, [openIds]);

  return (
    <div className="max-w-2xl mx-auto w-full px-4 pt-4 pb-28 md:pb-8">
      {login && <SessionModal onClose={() => setLogin(false)} onSignedIn={() => setLogin(false)} purpose="Inicia sesión para ver el estado de tus altas y retiros." />}
      <button onClick={onBack} className="flex items-center gap-1 text-sm font-medium min-h-touch text-primary mb-1"><ArrowLeft size={16} aria-hidden="true" />Volver</button>
      <PageHeader title="Mis solicitudes" sub={session ? session.user : 'Sin sesión'} icon={<ListChecks size={26} />}
        actions={session && <Button variant="secondary" size="sm" onClick={() => { setLoading(true); void load(); }}><RefreshCw size={14} aria-hidden="true" />Actualizar</Button>} />
      <div className="grid gap-3 mt-4 stagger">
        {!ACCOUNTS_ENABLED ? <EmptyState icon={<LogIn size={26} />} title="Cuentas no conectadas" text="Faltan VITE_USER_POOL_ID y VITE_USER_POOL_CLIENT_ID en esta instalación." />
          : !session ? <EmptyState icon={<LogIn size={26} />} title="Inicia sesión" text="Para ver el estado de tus altas y retiros." action={<Button onClick={() => setLogin(true)}>Iniciar sesión</Button>} />
          : loading ? <><CardSkeleton /><CardSkeleton /></>
          : error ? <p role="alert" className="rounded-card px-4 py-3 text-sm bg-high-bg text-high-fg">{error} <button onClick={() => { setLoading(true); void load(); }} className="ml-1 font-semibold underline">Reintentar</button></p>
          : items.length === 0 ? <EmptyState icon={<ListChecks size={26} />} title="Todavía no enviaste solicitudes" text="Agrega un incidente o solicita el retiro de uno desde su ficha." />
          : items.map(r => (
            <Card key={r.requestId} as="article" accent={r.status === 'approved' ? 'verified' : r.status === 'insufficient' || OPEN.has(r.status) ? 'amber' : r.status === 'rejected' || r.status === 'error' ? 'high' : 'neutral'}>
              <div className="flex flex-wrap items-center gap-2">
                <StatusBadge status={r.status} />
                <span className="text-xs font-semibold text-text">{r.type === 'alta' ? 'Alta' : 'Retiro'}</span>
                <span className="text-xs text-text-soft">{formatDateTime(r.createdAt)}</span>
              </div>
              <p className="text-sm font-semibold text-text mt-2">{r.type === 'alta' && r.alta ? `${r.alta.eventType} — ${r.alta.district}` : `Incidente ${r.retiro?.incidentId ?? ''}`}</p>
              {r.resultMessage && <p className="text-sm text-text-soft mt-1">{r.resultMessage}</p>}
              {r.result && (
                <button onClick={() => onOpenIncident(r.result!.incidentId)} className="mt-1 inline-flex items-center gap-1 text-sm font-semibold text-primary min-h-touch">
                  {r.result.action === 'retired' ? 'Ver enlace del incidente retirado' : 'Ver incidente'}<ExternalLink size={14} aria-hidden="true" />
                </button>
              )}
            </Card>
          ))}
      </div>
    </div>
  );
}
