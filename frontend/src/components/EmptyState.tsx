import { ReactNode } from 'react';
import { IconChip } from './IconChip';

export function EmptyState({ icon, title, text, action }: { icon: ReactNode; title: string; text?: string; action?: ReactNode }) {
  return (
    <div className="flex flex-col items-center text-center gap-2 rounded-card border border-dashed border-border bg-card/60 px-6 py-8">
      <IconChip size="lg" tone="neutral">{icon}</IconChip>
      <p className="text-sm font-semibold text-text">{title}</p>
      {text && <p className="text-xs text-text-soft max-w-xs">{text}</p>}
      {action && <div className="mt-1">{action}</div>}
    </div>
  );
}
