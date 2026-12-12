import { useState } from 'react';
import { Plus, Trash2 } from 'lucide-react';
import { Card } from '../components/Card';
import { Badge } from '../components/Badge';
import { Button } from '../components/Button';
import { PriorityBadge } from '../components/PriorityBadge';
import { Report, ReportType, TYPE_LABELS, STATUS_LABELS, ReportStatus } from '../types';
import { priorityOf } from '../lib/priority';
import { HelpPoint, SAMPLE_HELP_POINTS } from '../lib/sampleData';

const Wrap = ({ title, sub, children }: { title: string; sub: string; children: React.ReactNode }) => (
  <div className="max-w-7xl mx-auto w-full px-6 py-5">
    <h1 className="text-3xl font-bold" style={{ color: 'var(--color-text)' }}>{title}</h1>
    <p className="text-sm mb-4" style={{ color: 'var(--color-text-soft)' }}>{sub}</p>
    {children}
  </div>
);

function Bar({ label, n, max }: { label: string; n: number; max: number }) {
  return (
    <li className="grid gap-1">
      <div className="flex justify-between text-xs" style={{ color: 'var(--color-text)' }}><span>{label}</span><span className="font-semibold">{n}</span></div>
      <div className="h-2 rounded-full overflow-hidden" style={{ backgroundColor: 'var(--color-border)' }}>
        <div className="h-full rounded-full" style={{ width: `${max ? (n / max) * 100 : 0}%`, backgroundColor: 'var(--color-primary)' }} />
      </div>
    </li>
  );
}

export function StatsPage({ reports, demo }: { reports: Report[]; demo: boolean }) {
  const byType = (Object.keys(TYPE_LABELS) as ReportType[]).map(t => ({ label: TYPE_LABELS[t], n: reports.filter(r => r.type === t).length }));
  const unclassified = reports.filter(r => !r.type).length;
  const byStatus = (Object.keys(STATUS_LABELS) as ReportStatus[]).map(s => ({ label: STATUS_LABELS[s], n: reports.filter(r => r.status === s).length }));
  const max = Math.max(1, ...byType.map(x => x.n), ...byStatus.map(x => x.n), unclassified);
  return (
    <Wrap title="Estadísticas" sub="Conteos sobre los reportes cargados.">
      {demo && <Badge variant="demo" className="mb-3">Modo demo · datos de ejemplo</Badge>}
      <div className="grid grid-cols-2 gap-4">
        <Card><h2 className="text-sm font-semibold mb-3" style={{ color: 'var(--color-text)' }}>Por tipo</h2>
          <ul className="grid gap-3">{byType.map(x => <Bar key={x.label} {...x} max={max} />)}<Bar label="Sin clasificar" n={unclassified} max={max} /></ul></Card>
        <Card><h2 className="text-sm font-semibold mb-3" style={{ color: 'var(--color-text)' }}>Por estado</h2>
          <ul className="grid gap-3">{byStatus.map(x => <Bar key={x.label} {...x} max={max} />)}</ul></Card>
      </div>
    </Wrap>
  );
}

export function HistoryPage({ reports, onOpen }: { reports: Report[]; onOpen: (r: Report) => void }) {
  const [status, setStatus] = useState<'' | ReportStatus>('');
  const rows = [...reports].filter(r => !status || r.status === status).sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  return (
    <Wrap title="Historial" sub="Todos los reportes, del más reciente al más antiguo.">
      <label className="text-sm inline-flex items-center gap-2 mb-3" style={{ color: 'var(--color-text)' }}>Estado
        <select value={status} onChange={e => setStatus(e.target.value as '' | ReportStatus)} className="rounded-card border px-3 min-h-[44px] text-sm"
          style={{ backgroundColor: 'var(--color-card)', borderColor: 'var(--color-border)', color: 'var(--color-text)' }}>
          <option value="">Todos</option>
          {(Object.keys(STATUS_LABELS) as ReportStatus[]).map(s => <option key={s} value={s}>{STATUS_LABELS[s]}</option>)}
        </select>
      </label>
      <Card padding="none" className="overflow-hidden">
        <table className="w-full text-sm" style={{ color: 'var(--color-text)' }}>
          <thead><tr className="text-left text-xs" style={{ color: 'var(--color-text-soft)' }}>
            <th className="p-3">Fecha</th><th className="p-3">Tipo</th><th className="p-3">Prioridad</th><th className="p-3">Estado</th><th className="p-3">Descripción</th></tr></thead>
          <tbody>
            {rows.map(r => (
              <tr key={r.reportId} className="border-t cursor-pointer" style={{ borderColor: 'var(--color-border)' }} tabIndex={0}
                onClick={() => onOpen(r)} onKeyDown={e => e.key === 'Enter' && onOpen(r)}>
                <td className="p-3 whitespace-nowrap">{new Date(r.createdAt).toLocaleString('es-PE')}</td>
                <td className="p-3">{r.type ? TYPE_LABELS[r.type] : 'Sin clasificar'}{r.sample && <Badge variant="demo" className="ml-2">Ejemplo</Badge>}</td>
                <td className="p-3"><PriorityBadge priority={priorityOf(r)} /></td>
                <td className="p-3">{STATUS_LABELS[r.status]}</td>
                <td className="p-3 max-w-xs truncate">{r.description}</td>
              </tr>
            ))}
            {rows.length === 0 && <tr><td className="p-4" colSpan={5} style={{ color: 'var(--color-text-soft)' }}>No hay reportes.</td></tr>}
          </tbody>
        </table>
      </Card>
    </Wrap>
  );
}

const KEY = 'trama-help-points';
function load(): HelpPoint[] {
  try { const v = localStorage.getItem(KEY); return v ? (JSON.parse(v) as HelpPoint[]) : SAMPLE_HELP_POINTS; } catch { return SAMPLE_HELP_POINTS; }
}

/** Gestión de puntos de ayuda. No hay endpoint: se guarda solo en este navegador. */
export function HelpManagePage() {
  const [pts, setPts] = useState<HelpPoint[]>(load);
  const [name, setName] = useState('');
  const [kind, setKind] = useState<HelpPoint['kind']>('shelter');
  const [lat, setLat] = useState('-6.7714');
  const [lng, setLng] = useState('-79.8409');
  const persist = (n: HelpPoint[]) => { setPts(n); try { localStorage.setItem(KEY, JSON.stringify(n)); } catch { /* ignorar */ } };
  const add = (e: React.FormEvent) => {
    e.preventDefault();
    const la = Number(lat), lo = Number(lng);
    if (!name.trim() || Number.isNaN(la) || Number.isNaN(lo)) return;
    persist([...pts, { id: crypto.randomUUID(), name: name.trim(), kind, latitude: la, longitude: lo, note: 'Agregado por autoridad. Confirma antes de ir.' }]);
    setName('');
  };
  const f = 'rounded-card border px-3 min-h-[44px] text-sm';
  const fs = { backgroundColor: 'var(--color-card)', borderColor: 'var(--color-border)', color: 'var(--color-text)' };
  return (
    <Wrap title="Puntos de ayuda" sub="Gestión de albergues y centros de salud.">
      <p className="text-sm rounded-card p-2 mb-4" style={{ backgroundColor: 'var(--color-amber-bg)', color: 'var(--color-amber-fg)' }}>
        Aún no hay servicio para guardar puntos en el servidor. Los cambios quedan solo en este navegador.
      </p>
      <Card className="mb-4">
        <form onSubmit={add} className="flex flex-wrap items-end gap-3">
          <label className="grid gap-1 text-xs" style={{ color: 'var(--color-text-soft)' }}>Nombre<input value={name} onChange={e => setName(e.target.value)} className={f} style={fs} required /></label>
          <label className="grid gap-1 text-xs" style={{ color: 'var(--color-text-soft)' }}>Tipo
            <select value={kind} onChange={e => setKind(e.target.value as HelpPoint['kind'])} className={f} style={fs}><option value="shelter">Albergue</option><option value="health">Centro de salud</option></select></label>
          <label className="grid gap-1 text-xs" style={{ color: 'var(--color-text-soft)' }}>Latitud<input value={lat} onChange={e => setLat(e.target.value)} className={`${f} w-32`} style={fs} /></label>
          <label className="grid gap-1 text-xs" style={{ color: 'var(--color-text-soft)' }}>Longitud<input value={lng} onChange={e => setLng(e.target.value)} className={`${f} w-32`} style={fs} /></label>
          <Button type="submit"><Plus size={16} aria-hidden="true" />Agregar</Button>
        </form>
      </Card>
      <ul className="grid gap-2">
        {pts.map(p => (
          <li key={p.id}><Card padding="sm" className="flex items-center gap-3">
            <span className="flex-1 text-sm font-medium" style={{ color: 'var(--color-text)' }}>{p.name}</span>
            <Badge variant="neutral">{p.kind === 'shelter' ? 'Albergue' : 'Centro de salud'}</Badge>
            {p.sample && <Badge variant="demo">Ejemplo</Badge>}
            <button onClick={() => persist(pts.filter(x => x.id !== p.id))} aria-label={`Eliminar ${p.name}`}
              className="min-h-[44px] min-w-[44px] flex items-center justify-center" style={{ color: 'var(--color-high)' }}><Trash2 size={16} /></button>
          </Card></li>
        ))}
      </ul>
    </Wrap>
  );
}
