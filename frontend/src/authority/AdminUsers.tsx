import { useCallback, useEffect, useState } from 'react';
import { MapPin, Search, ShieldCheck, User, UserCheck, Users } from 'lucide-react';
import { Badge } from '../components/Badge';
import { FilterChips } from '../components/FilterChips';
import { Card } from '../components/Card';
import { Button } from '../components/Button';
import { EmptyState } from '../components/EmptyState';
import { StatCard } from '../components/StatCard';
import { ZoneSelect } from '../components/ZoneSelect';
import { authed } from '../lib/authedApi';
import { errorText } from '../lib/api';
import { formatDateTime } from '../lib/priority';

type Role = 'admin' | 'autoridad' | 'ciudadano';
interface Row { userId: string; email: string; displayName: string | null; zoneUbigeo: string | null; zoneLabel: string | null; createdAt: string; status: string; enabled: boolean; role: Role }
interface Page { total: number; matched: number; byRole: Record<Role, number>; items: Row[]; offset: number; limit: number }
const ROLE = { admin: { label: 'Administración', v: 'primary' }, autoridad: { label: 'Autoridad', v: 'amber' }, ciudadano: { label: 'Ciudadano', v: 'neutral' } } as const;
const STATUS: Record<string, string> = { CONFIRMED: 'Confirmada', UNCONFIRMED: 'Sin confirmar correo', FORCE_CHANGE_PASSWORD: 'Debe cambiar contraseña', RESET_REQUIRED: 'Restablecer contraseña', ARCHIVED: 'Archivada', COMPROMISED: 'Comprometida' };
function Tags({ r }: { r: Row }) {
  return (
    <span className="flex flex-wrap gap-1.5">
      <Badge variant={ROLE[r.role].v}>{ROLE[r.role].label}</Badge>
      <Badge variant={r.status === 'CONFIRMED' ? 'verified' : 'amber'}>{STATUS[r.status] ?? r.status}</Badge>
      {!r.enabled && <Badge variant="high">Deshabilitada</Badge>}
    </span>
  );
}
const PAGE = 25;

/** Usuarios registrados: total, lista, búsqueda por nombre o correo y filtro por zona. */
export default function AdminUsers() {
  const [q, setQ] = useState('');
  const [debounced, setDebounced] = useState('');
  const [zone, setZone] = useState('');
  const [role, setRole] = useState<'all' | Role>('all');
  const [byRole, setByRole] = useState<Record<Role, number>>({ admin: 0, autoridad: 0, ciudadano: 0 });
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
    if (role !== 'all') p.set('role', role);
    if (offset === 0) setLoading(true); else setMore(true);
    try {
      const r = await authed<Page>(`/api/admin/users?${p}`);
      setRows(prev => (offset === 0 ? r.items : [...prev, ...r.items]));
      setTotal(r.total); setMatched(r.matched); setByRole(r.byRole); setError('');
    } catch (e) { setError(errorText(e)); } finally { setLoading(false); setMore(false); }
  }, [debounced, zone, role]);
  useEffect(() => { void load(0); }, [load]);

  return (
    <div className="grid gap-4">
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <StatCard tone="primary" icon={<Users size={22} />} value={total ?? 0} title="Usuarios registrados" note="Total de cuentas" />
        <StatCard tone="verified" icon={<UserCheck size={22} />} value={byRole.ciudadano} title="Ciudadanos" />
        <StatCard tone="amber" icon={<ShieldCheck size={22} />} value={byRole.admin + byRole.autoridad} title="Equipo" note="Admin y autoridades" />
        <StatCard tone="neutral" icon={<Search size={22} />} value={matched} title="Coinciden con el filtro" />
      </div>
      <Card as="section" className="grid gap-3">
        <label className="flex items-center gap-2 rounded-full px-4 border border-border bg-card min-h-touch focus-within:border-primary transition-colors duration-fast">
          <Search size={14} className="text-text-soft" aria-hidden="true" />
          <input type="search" value={q} onChange={e => setQ(e.target.value)} placeholder="Buscar por nombre o correo" aria-label="Buscar usuario" className="flex-1 bg-transparent text-sm outline-none text-text placeholder:text-text-soft" />
        </label>
        <FilterChips chips={[{ id: 'all', label: 'Todos', count: total ?? 0 }, { id: 'ciudadano', label: 'Ciudadanos', count: byRole.ciudadano }, { id: 'autoridad', label: 'Autoridades', count: byRole.autoridad }, { id: 'admin', label: 'Admin', count: byRole.admin }]} value={role} onChange={setRole} label="Filtrar por rol" />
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
                <tr><th scope="col" className="p-3">Nombre</th><th scope="col" className="p-3">Correo</th><th scope="col" className="p-3">Zona</th><th scope="col" className="p-3">Rol y estado</th><th scope="col" className="p-3">Registro</th></tr>
              </thead>
              <tbody>
                {rows.map(r => (
                  <tr key={r.userId} className="border-b border-border last:border-0">
                    <td className="p-3 font-medium text-text">{r.displayName ?? <span className="text-text-soft font-normal">Sin nombre</span>}</td>
                    <td className="p-3 text-text">{r.email}</td>
                    <td className="p-3 text-text">{r.zoneLabel ?? <span className="text-text-soft">Sin zona</span>}</td>
                    <td className="p-3"><Tags r={r} /></td>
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
                  <Tags r={r} />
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
