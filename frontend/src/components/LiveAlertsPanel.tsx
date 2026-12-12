import { useMemo, useState } from 'react';
import { Activity, CloudRain, TriangleAlert, Newspaper, Siren, ExternalLink, RefreshCw, CircleCheck, CircleX, LoaderCircle, Pencil, MapPinOff } from 'lucide-react';
import { Badge } from './Badge';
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
    <div className={`rounded-card border p-3 transition-colors duration-fast ${selected ? 'border-primary bg-primary-soft ring-1 ring-primary' : 'border-border bg-card hover:border-primary'}`}>
      <button type="button" onClick={() => onSelect?.(a)} aria-pressed={selected} className="w-full text-left flex items-start gap-3 min-h-touch">
        <IconChip size="sm" tone={TONE[a.severity]}><Icon size={16} /></IconChip>
        <span className="min-w-0 flex-1">
          <span className="block text-sm font-semibold text-text leading-snug">{a.title}</span>
          <span className="block text-xs text-text-soft">{LIVE_KIND_LABELS[a.kind]} · {a.place ?? 'Perú'}{a.metric ? ` · ${a.metric}` : ''}</span>
          <span className="block text-xs text-text-soft">{timeAgo(a.time)} · {a.source}</span>
          {a.summary && <span className="block text-xs text-text mt-1 line-clamp-3">{a.summary}</span>}
        </span>
        <Badge variant={TONE[a.severity]}>{LIVE_SEVERITY_LABELS[a.severity]}</Badge>
      </button>
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 mt-1 pl-11">
        {a.edited && <Badge variant="verified">Corregida por administración</Badge>}
        {noPlace && <span className="inline-flex items-center gap-1 text-xs text-text-soft"><MapPinOff size={12} aria-hidden="true" />Sin ubicación en el mapa</span>}
        {a.url && <a href={a.url} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 text-xs font-semibold text-primary min-h-touch">Ver fuente <ExternalLink size={12} aria-hidden="true" /></a>}
        {onEdit && <button onClick={() => onEdit(a)} className="inline-flex items-center gap-1 text-xs font-semibold text-primary min-h-touch"><Pencil size={12} aria-hidden="true" />Corregir</button>}
      </div>
    </div>
  );
}

export function LiveAlertList({ alerts, selectedId, onSelect, onEdit, loading, max = 400 }: { alerts: LiveAlert[]; selectedId?: string | null; onSelect?: (a: LiveAlert) => void; onEdit?: (a: LiveAlert) => void; loading?: boolean; max?: number }) {
  const [kind, setKind] = useState<'all' | LiveKind>('all');
  const count = (k: LiveKind) => alerts.filter(a => a.kind === k).length;
  const chips: Chip<'all' | LiveKind>[] = [
    { id: 'all', label: 'Todas', count: alerts.length },
    ...(['sismo', 'lluvia', 'evento', 'emergencia', 'prensa'] as LiveKind[]).filter(k => count(k) > 0).map(k => ({ id: k, label: LIVE_KIND_LABELS[k].replace(' pronosticada', '').replace('Reporte de emergencia', 'COEN'), count: count(k) })),
  ];
  const shown = useMemo(() => alerts.filter(a => kind === 'all' || a.kind === kind).slice(0, max), [alerts, kind, max]);
  return (
    <div className="grid gap-2">
      <FilterChips chips={chips} value={kind} onChange={setKind} label="Filtrar alertas por tipo" />
      <ul className="grid gap-2 overflow-y-auto max-h-[22rem] pr-1">
        {shown.length === 0 && <li><EmptyState icon={<Activity size={24} />} title={loading ? 'Consultando fuentes…' : 'Sin alertas en este alcance'} text={loading ? undefined : 'Las fuentes no reportan nada para esta zona ahora. Se revisa sola cada 5 minutos.'} /></li>}
        {shown.map(a => <li key={a.id}><LiveAlertRow a={a} selected={a.id === selectedId} onSelect={onSelect} onEdit={onEdit} /></li>)}
      </ul>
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
