import { Waves, Construction, UserRound, TriangleAlert, CircleHelp } from 'lucide-react';
import { Card } from './Card';
import { IconChip } from './IconChip';
import { PriorityBadge } from './PriorityBadge';
import { Badge } from './Badge';
import { PublicReport, ReportType, TYPE_LABELS, REPORT_STATUS_LABELS } from '../types';
import { reportPriority, timeAgo } from '../lib/priority';

const ICON: Record<ReportType, typeof Waves> = { inundacion: Waves, puente_dañado: Construction, persona_en_riesgo: UserRound, corte_vial: TriangleAlert, otro: CircleHelp };

/** Tarjeta de un reporte vecinal en su versión pública (sin descripción ni foto). */
export function ReportRow({ r, onClick, selected }: { r: PublicReport; onClick?: () => void; selected?: boolean }) {
  const p = reportPriority(r);
  const Icon = r.type ? ICON[r.type] : CircleHelp;
  return (
    <Card onClick={onClick} selected={selected} padding="sm" accent={p} className="shadow-none">
      <div className="flex items-center gap-3">
        <IconChip size="sm" tone={p === 'high' ? 'high' : p === 'amber' ? 'amber' : 'neutral'}><Icon size={16} /></IconChip>
        <div className="min-w-0 flex-1">
          <p className="text-sm font-semibold truncate text-text">{r.type ? TYPE_LABELS[r.type] : 'Sin clasificar'}</p>
          <p className="text-xs text-text-soft">{timeAgo(r.createdAt)} · {r.status ? REPORT_STATUS_LABELS[r.status] : 'Sin estado'}</p>
        </div>
        <div className="flex flex-col items-end gap-1 shrink-0">
          <PriorityBadge priority={p} />
          <Badge variant="neutral">Sin corroborar</Badge>
        </div>
      </div>
    </Card>
  );
}
