import { useCallback, useEffect, useMemo, useState } from 'react';
import { Users, ShieldCheck, UserCheck, Search, RefreshCw, Mail } from 'lucide-react';
import { Card } from '../components/Card';
import { Badge } from '../components/Badge';
import { Button } from '../components/Button';
import { EmptyState } from '../components/EmptyState';
import { IconChip } from '../components/IconChip';
import { StatCard } from '../components/StatCard';
import { AdminUser, WriteError, loadAdminUsers } from '../lib/writes';
import { formatDateTime, timeAgo } from '../lib/priority';

const ROLE = { admin: { label: 'Administración', v: 'primary' }, autoridad: { label: 'Autoridad', v: 'amber' }, ciudadano: { label: 'Ciudadano', v: 'neutral' } } as const;
const STATUS: Record<string, string> = { CONFIRMED: 'Confirmada', UNCONFIRMED: 'Sin confirmar correo', FORCE_CHANGE_PASSWORD: 'Debe cambiar contraseña', RESET_REQUIRED: 'Restablecer contraseña', ARCHIVED: 'Archivada', COMPROMISED: 'Comprometida' };

/** Usuarios registrados en Trama (cuentas de Cognito). Solo lectura. */
export default function AdminUsers() {
  const [items, setItems] = useState<AdminUser[]>([]);
  const [next, setNext] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [q, setQ] = useState('');
  const [role, setRole] = useState<'all' | AdminUser['role']>('all');

  const load = useCallback(async (more?: string) => {
    setLoading(true);
    try {
      const r = await loadAdminUsers(more);
      setItems(prev => (more ? [...prev, ...r.items] : r.items)); setNext(r.nextToken); setError('');
    } catch (e) { setError(e instanceof WriteError ? e.message : 'No se pudo cargar la lista de usuarios.'); }
    finally { setLoading(false); }
  }, []);
  useEffect(() => { void load(); }, [load]);

  const ql = q.trim().toLowerCase();
  const visible = useMemo(() => items.filter(u => (role === 'all' || u.role === role) && (!ql || [u.email, u.username].some(v => v?.toLowerCase().includes(ql)))), [items, role, ql]);
  const count = (r: AdminUser['role']) => items.filter(u => u.role === r).length;
  const sorted = useMemo(() => [...visible].sort((a, b) => String(b.createdAt ?? '').localeCompare(String(a.createdAt ?? ''))), [visible]);

  return (
    <div className="grid gap-4">
      <div className="grid grid-cols-3 gap-3 stagger">
        <StatCard tone="primary" icon={<Users size={22} />} value={items.length} title="Usuarios" note={next ? 'Hay más por cargar' : 'Registrados'} />
        <StatCard tone="verified" icon={<UserCheck size={22} />} value={count('ciudadano')} title="Ciudadanos" />
        <StatCard tone="amber" icon={<ShieldCheck size={22} />} value={count('admin') + count('autoridad')} title="Equipo" note="Admin y autoridades" />
      </div>
      <div className="flex flex-wrap items-center gap-3">
        <label className="flex items-center gap-2 rounded-full px-4 border border-border bg-card min-h-touch flex-1 min-w-48 focus-within:border-primary transition-colors duration-fast">
          <Search size={14} className="text-text-soft" aria-hidden="true" />
          <input type="search" value={q} onChange={e => setQ(e.target.value)} placeholder="Buscar por correo" aria-label="Buscar usuario" className="flex-1 bg-transparent text-sm outline-none text-text placeholder:text-text-soft" />
        </label>
        <div className="flex gap-2 overflow-x-auto no-scrollbar" role="group" aria-label="Filtrar por rol">
          {([['all', 'Todos'], ['ciudadano', 'Ciudadanos'], ['autoridad', 'Autoridades'], ['admin', 'Admin']] as const).map(([id, label]) => (
            <button key={id} onClick={() => setRole(id)} aria-pressed={role === id} className={`px-4 min-h-touch rounded-full text-xs font-semibold border whitespace-nowrap ${role === id ? 'bg-primary text-primary-fg border-primary' : 'bg-card text-text border-border'}`}>{label}</button>
          ))}
        </div>
        <Button variant="secondary" size="sm" onClick={() => void load()} loading={loading}><RefreshCw size={14} aria-hidden="true" />Actualizar</Button>
      </div>
      {error && <p role="alert" className="rounded-card px-4 py-3 text-sm bg-high-bg text-high-fg">{error}</p>}
      {!loading && !error && sorted.length === 0 && <EmptyState icon={<Users size={26} />} title="Sin usuarios" text="Cambia el filtro o la búsqueda." />}
      <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {sorted.map(u => (
          <li key={u.username}>
            <Card accent={u.role === 'admin' ? 'primary' : u.role === 'autoridad' ? 'amber' : 'neutral'} className="h-full">
              <div className="flex items-start gap-3">
                <IconChip tone={u.role === 'admin' ? 'primary' : u.role === 'autoridad' ? 'amber' : 'neutral'}><span className="text-sm font-bold">{(u.email ?? u.username).slice(0, 1).toUpperCase()}</span></IconChip>
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-semibold text-text truncate flex items-center gap-1.5"><Mail size={12} className="shrink-0 text-text-soft" aria-hidden="true" />{u.email ?? u.username}</p>
                  <p className="text-xs text-text-soft">{u.createdAt ? `Registrado ${timeAgo(u.createdAt)} · ${formatDateTime(u.createdAt)}` : 'Fecha no disponible'}</p>
                  <div className="flex flex-wrap gap-1.5 mt-2">
                    <Badge variant={ROLE[u.role].v}>{ROLE[u.role].label}</Badge>
                    <Badge variant={u.status === 'CONFIRMED' ? 'verified' : 'amber'}>{STATUS[u.status] ?? u.status}</Badge>
                    {!u.enabled && <Badge variant="high">Deshabilitada</Badge>}
                  </div>
                </div>
              </div>
            </Card>
          </li>
        ))}
      </ul>
      {next && <Button variant="secondary" onClick={() => void load(next)} loading={loading}>Cargar más usuarios</Button>}
    </div>
  );
}
