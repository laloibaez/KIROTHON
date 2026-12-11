import { TriangleAlert, Clock, CircleHelp } from 'lucide-react';
import { Badge } from './Badge';
import { Priority, PRIORITY_LABEL } from '../lib/priority';

const ICONS = { high: TriangleAlert, amber: Clock, neutral: CircleHelp } as const;

/** Prioridad siempre con ícono y texto, nunca solo color. */
export function PriorityBadge({ priority, label }: { priority: Priority; label?: string }) {
  const Icon = ICONS[priority];
  return (
    <Badge variant={priority}>
      <Icon size={12} aria-hidden="true" />
      {label ?? PRIORITY_LABEL[priority]}
    </Badge>
  );
}
