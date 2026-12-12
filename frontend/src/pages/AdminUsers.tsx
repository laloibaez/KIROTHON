import { useCallback, useEffect, useState } from 'react';
import { MapPin, Search, User, Users } from 'lucide-react';
import { Card } from '../components/Card';
import { Button } from '../components/Button';
import { EmptyState } from '../components/EmptyState';
import { StatCard } from '../components/StatCard';
import { ZoneSelect } from '../components/ZoneSelect';
import { authed } from '../lib/authedApi';
import { errorText } from '../lib/api';
import { formatDateTime } from '../lib/priority';

interface Row { userId: string; email: string; displayName: string | null; zoneUbigeo: string | null; zoneLabel: string | null; createdAt: string; status: string }
interface Page { total: number; matched: number; items: Row[]; offset: number; limit: number }
const PAGE = 25;

/** Usuarios registrados: total, lista, búsqueda por nombre o correo y filtro por zona. */
export default function AdminUsers() {
  const [q, setQ] = useState('');
  const [debounced, setDebounced] = useState('');
  const [zone, setZone] = useState('');
  const [rows, setRows] = useState<Row[]>([]);
  const [total, setTotal] = useState<number | null>(null);
  const [matched, setMatched] = useState(0);
  const [loading, setLoading] = useState(true);
  const [more, setMore] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => { const id = setTimeout(() => setDebounced(q.trim()), 300); return () => clearTimeout(id); }, [q]);

  const load = useCallback(async (offset: number) => {
    const p = new URLSearchParams({ limit: String(PAGE), offset: String(offset) });
    if (debounced) p.set('q', debounced);
    if (zone) p.set('zone', zone);
    if (offset === 0) setLoading(true); else setMore(true);
    try {
      const r = await authed<Page>(`/api/admin/users?${p}`);
      setRows(prev => (offset === 0 ? r.items : [...prev, ...r.items]));
      setTotal(r.total); setMatched(r.matched); setError('');
    } catch (e) { setError(errorText(e)); } finally { setLoading(false); setMore(false); }
  }, [debounced, zone]);
  useEffect(() => { void load(0); }, [load]);

  return (
    <div className="grid gap-4">
      <div className="grid grid-cols-2 gap-3">
        <StatCard tone="primary" icon={<Users size={22} />} value={total ?? 0} title="Usuarios registrados" note="Total de cuentas" />
        <StatCard tone="verified" icon={<Search size={22} />} value={matched} title="Coinciden con el filtro" />
      </div>
      <Card as="section" className="grid gap-3">
        <label className="flex items-center gap-2 rounded-full px-4 border border-border bg-card min-h-touch focus-within:border-primary transition-colors duration-fast">
          <Search size={14} className="text-text-soft" aria-hidden="true" />
          <input type="search" value={q} onChange={e => setQ(e.target.value)} placeholder="Buscar por nombre o correo" aria-label="Buscar usuario" className="flex-1 bg-transparent text-sm outline-none text-text placeholder:text-text-soft" />
        </label>
        <ZoneSelect value={zone} onChange={setZone} anyLabel="Todas" idPrefix="usuarios" compact />
        {zone && <button onClick={() => setZone('')} className="justify-self-start text-xs font-semibold text-primary min-h-touch">Quitar filtro de zona</button>}
      </Card>

      {error && <p role="alert" className="rounded-card px-4 py-3 text-sm bg-high-bg text-high-fg">{error} <button onClick={() => void load(0)} className="ml-1 font-semibold underline">Reintentar</button></p>}
      {loading && <p className="text-sm text-text-soft" role="status">Cargando usuarios…</p>}
      {!loading && !error && rows.length === 0 && <EmptyState icon={<Users size={26} />} title="Sin resultados" text="Cambia la búsqueda o la zona." />}

      {rows.length > 0 && (
        <>
          <div className="hidden md:block overflow-x-auto rounded-card border border-border bg-card">
            <table className="w-full text-sm text-left">
              <caption className="sr-only">Usuarios registrados</caption>
              <thead className="text-xs uppercase text-text-soft border-b border-border">
                <tr><th scope="col" className="p-3">Nombre</th><th scope="col" className="p-3">Correo</th><th scope="col" className="p-3">Zona</th><th scope="col" className="p-3">Registro</th></tr>
              </thead>
              <tbody>
                {rows.map(r => (
                  <tr key={r.userId} className="border-b border-border last:border-0">
                    <td className="p-3 font-medium text-text">{r.displayName ?? <span className="text-text-soft font-normal">Sin nombre</span>}</td>
                    <td className="p-3 text-text">{r.email}</td>
                    <td className="p-3 text-text">{r.zoneLabel ?? <span className="text-text-soft">Sin zona</span>}</td>
                    <td className="p-3 text-text-soft whitespace-nowrap">{formatDateTime(r.createdAt)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <ul className="grid gap-2 md:hidden" aria-label="Usuarios registrados">
            {rows.map(r => (
              <li key={r.userId}>
                <Card padding="sm" className="grid gap-1">
                  <p className="flex items-center gap-2 text-sm font-semibold text-text"><User size={14} className="text-text-soft" aria-hidden="true" />{r.displayName ?? 'Sin nombre'}</p>
                  <p className="text-xs text-text break-all">{r.email}</p>
                  <p className="text-xs text-text-soft flex items-center gap-1"><MapPin size={12} aria-hidden="true" />{r.zoneLabel ?? 'Sin zona'}</p>
                  <p className="text-xs text-text-soft">Registro: {formatDateTime(r.createdAt)}</p>
                </Card>
              </li>
            ))}
          </ul>
          <p className="text-xs text-text-soft" role="status">Mostrando {rows.length} de {matched}.</p>
          {rows.length < matched && <Button variant="secondary" loading={more} onClick={() => void load(rows.length)} className="justify-self-center">Cargar más</Button>}
        </>
      )}
    </div>
  );
}
