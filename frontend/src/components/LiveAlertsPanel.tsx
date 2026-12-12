import { useMemo, useState } from 'react';
import { Activity, CloudRain, TriangleAlert, Newspaper, Siren, ExternalLink, RefreshCw, CircleCheck, CircleX, LoaderCircle, Pencil, MapPinOff, MapPin } from 'lucide-react';
import { Badge } from './Badge';
import { Card } from './Card';
import { IconChip } from './IconChip';
import { EmptyState } from './EmptyState';
import { FilterChips, Chip } from './FilterChips';
import { LiveAlert, LiveKind, LIVE_KIND_LABELS, LIVE_SEVERITY_LABELS } from '../types';
import { LiveSourceState } from '../lib/liveFeeds';
import { timeAgo } from '../lib/priority';

export const KIND_ICON: Record<LiveKind, typeof Activity> = { sismo: Activity, lluvia: CloudRain, evento: TriangleAlert, prensa: Newspaper, emergencia: Siren };
const TONE = { high: 'high', amber: 'amber', neutral: 'neutral' } as const;

export function LiveAlertRow({ a, selected, onSelect, onEdit }: { a: LiveAlert; selected?: boolean; onSelect?: (a: LiveAlert) => void; onEdit?: (a: LiveAlert) => void }) {
  const Icon = KIND_ICON[a.kind];
  const noPlace = a.precision === 'sin_ubicacion' || a.lat === null;
  return (
    <Card accent={TONE[a.severity]} selected={selected} padding="none" className="h-full flex flex-col overflow-hidden">
      <button type="button" onClick={() => onSelect?.(a)} aria-pressed={selected} className="text-left p-4 grid gap-2 flex-1 hover:bg-primary-soft/40 transition-colors duration-fast">
        <span className="flex items-center gap-2">
          <IconChip size="sm" tone={TONE[a.severity]}><Icon size={16} /></IconChip>
          <span className="text-xs font-semibold uppercase tracking-wide text-text-soft flex-1 min-w-0 truncate">{LIVE_KIND_LABELS[a.kind]}</span>
          <Badge variant={TONE[a.severity]}>{LIVE_SEVERITY_LABELS[a.severity]}</Badge>
        </span>
        <span className="block text-sm font-bold text-text leading-snug">{a.title}</span>
        {a.metric && <span className="inline-flex w-fit rounded-full bg-primary-soft text-primary text-sm font-bold px-3 py-1 tabular-nums">{a.metric}</span>}
        {a.summary && <span className="block text-xs text-text-soft line-clamp-3">{a.summary}</span>}
        <span className="flex items-center gap-1.5 text-xs text-text-soft mt-auto pt-1">
          <MapPin size={12} className="shrink-0" aria-hidden="true" /><span className="truncate">{a.place ?? 'Perú'}</span><span aria-hidden="true">·</span><span className="whitespace-nowrap">{timeAgo(a.time)}</span>
        </span>
      </button>
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 px-4 py-2 border-t border-border bg-bg/60">
        <span className="text-xs text-text-soft">{a.source}</span>
        {a.edited && <Badge variant="verified">Corregida</Badge>}
        {noPlace && <span className="inline-flex items-center gap-1 text-xs text-text-soft"><MapPinOff size={12} aria-hidden="true" />Sin punto en el mapa</span>}
        <span className="ml-auto flex items-center gap-3">
          {a.url && <a href={a.url} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 text-xs font-semibold text-primary min-h-touch">Fuente <ExternalLink size={12} aria-hidden="true" /></a>}
          {onEdit && <button onClick={() => onEdit(a)} className="inline-flex items-center gap-1 text-xs font-semibold text-primary min-h-touch"><Pencil size={12} aria-hidden="true" />Corregir</button>}
        </span>
      </div>
    </Card>
  );
}

/** Alertas en cards, con filtro por tipo. `columns` = 2 para páginas anchas. */
export function LiveAlertList({ alerts, selectedId, onSelect, onEdit, loading, max = 400, columns = 1 }: { alerts: LiveAlert[]; selectedId?: string | null; onSelect?: (a: LiveAlert) => void; onEdit?: (a: LiveAlert) => void; loading?: boolean; max?: number; columns?: 1 | 2 }) {
  const [kind, setKind] = useState<'all' | LiveKind>('all');
  const count = (k: LiveKind) => alerts.filter(a => a.kind === k).length;
  const chips: Chip<'all' | LiveKind>[] = [
    { id: 'all', label: 'Todas', count: alerts.length },
    ...(['sismo', 'lluvia', 'evento', 'emergencia', 'prensa'] as LiveKind[]).filter(k => count(k) > 0).map(k => ({ id: k, label: LIVE_KIND_LABELS[k].replace(' pronosticada', '').replace('Reporte de emergencia', 'COEN'), count: count(k) })),
  ];
  const shown = useMemo(() => alerts.filter(a => kind === 'all' || a.kind === kind).slice(0, max), [alerts, kind, max]);
  return (
    <div className="grid gap-3">
      <FilterChips chips={chips} value={kind} onChange={setKind} label="Filtrar alertas por tipo" />
      {shown.length === 0
        ? <EmptyState icon={<Activity size={24} />} title={loading ? 'Consultando fuentes…' : 'Sin alertas con este filtro'} text={loading ? undefined : 'Prueba otro lugar o tipo. Las fuentes se leen solas cada 5 minutos.'} />
        : <ul className={`grid gap-3 overflow-y-auto max-h-[28rem] pr-1 ${columns === 2 ? 'sm:grid-cols-2' : ''}`}>
            {shown.map(a => <li key={a.id}><LiveAlertRow a={a} selected={a.id === selectedId} onSelect={onSelect} onEdit={onEdit} /></li>)}
          </ul>}
    </div>
  );
}

export function LiveSourcesStrip({ sources, updatedAt, loading, onRefresh }: { sources: LiveSourceState[]; updatedAt: Date | null; loading: boolean; onRefresh: () => void }) {
  return (
    <div className="flex flex-wrap items-center gap-2" aria-live="polite">
      <span className="text-xs font-semibold text-text">En vivo:</span>
      {sources.map(s => {
        const Icon = s.status === 'ok' ? CircleCheck : s.status === 'error' ? CircleX : LoaderCircle;
        return (
          <a key={s.id} href={s.url} target="_blank" rel="noopener noreferrer" title={s.status === 'error' ? `No respondió: ${s.message ?? 'sin detalle'}` : s.message ?? `${s.count} registros`}
            className={`inline-flex items-center gap-1.5 px-2.5 min-h-touch rounded-full text-xs font-medium border ${s.status === 'ok' ? 'border-verified text-verified-fg bg-verified-bg' : s.status === 'error' ? 'border-high text-high-fg bg-high-bg' : 'border-border text-text-soft bg-card'}`}>
            <Icon size={12} className={s.status === 'loading' ? 'animate-spin' : ''} aria-hidden="true" />
            {s.name}{s.status === 'ok' ? ` · ${s.count}` : s.status === 'error' ? ' · sin respuesta' : ''}
          </a>
        );
      })}
      <button onClick={onRefresh} disabled={loading} className="inline-flex items-center gap-1.5 px-3 min-h-touch rounded-full text-xs font-semibold border border-border bg-card text-primary hover:border-primary disabled:opacity-60">
        <RefreshCw size={12} className={loading ? 'animate-spin' : ''} aria-hidden="true" />{loading ? 'Consultando…' : 'Actualizar'}
      </button>
      {updatedAt && <span className="text-xs text-text-soft">Última lectura {updatedAt.toLocaleTimeString('es-PE')}</span>}
    </div>
  );
}
