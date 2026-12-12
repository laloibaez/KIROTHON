import { Waves, Construction, UserRound, TriangleAlert, CircleHelp, Clock, Check } from 'lucide-react';
import { Card } from './Card';
import { IconChip } from './IconChip';
import { PriorityBadge } from './PriorityBadge';
import { Badge } from './Badge';
import { PublicReport, ReportType, TYPE_LABELS } from '../types';
import { reportPriority, timeAgo } from '../lib/priority';
import { reportState, STATE_SHORT } from '../lib/reportState';

const ICON: Record<ReportType, typeof Waves> = { inundacion: Waves, puente_dañado: Construction, persona_en_riesgo: UserRound, corte_vial: TriangleAlert, otro: CircleHelp };

/** Tarjeta de un reporte vecinal en su versión pública (sin descripción ni autor; foto solo si pasó la revisión). */
export function ReportRow({ r, onClick, selected }: { r: PublicReport; onClick?: () => void; selected?: boolean }) {
  const p = reportPriority(r);
  const st = reportState(r);
  const Icon = r.type ? ICON[r.type] : CircleHelp;
  return (
    <Card onClick={onClick} selected={selected} padding="sm" accent={p} className="shadow-none">
      <div className="flex items-center gap-3">
        {r.photoUrl
          ? <img src={r.photoUrl} alt="" loading="lazy" className="w-10 h-10 rounded-card object-cover shrink-0 border border-border" />
          : <IconChip size="sm" tone={p === 'high' ? 'high' : p === 'amber' ? 'amber' : 'neutral'}><Icon size={16} /></IconChip>}
        <div className="min-w-0 flex-1">
          <p className="text-sm font-semibold truncate text-text">{r.type ? TYPE_LABELS[r.type] : 'Sin clasificar aún'}</p>
          <p className="text-xs text-text-soft">{timeAgo(r.createdAt)}{r.mine ? ' · Tu reporte' : ''}</p>
        </div>
        <div className="flex flex-col items-end gap-1 shrink-0">
          <PriorityBadge priority={p} />
          <Badge variant={st === 'confirmed' ? 'verified' : 'neutral'}>{st === 'confirmed' ? <Check size={12} aria-hidden="true" /> : <Clock size={12} aria-hidden="true" />}{STATE_SHORT[st]}</Badge>
        </div>
      </div>
    </Card>
  );
}
