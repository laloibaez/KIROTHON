import { ReactNode } from 'react';

export const inputCls = 'w-full rounded-card border border-border bg-card text-text px-4 min-h-12 text-base sm:text-sm placeholder:text-text-soft focus:border-primary';

export function Field({ label, hint, children }: { label: string; hint?: ReactNode; children: ReactNode }) {
  return (
    <label className="block">
      <span className="block text-sm font-semibold text-text mb-1">{label}</span>
      {children}
      {hint && <span className="block mt-1 text-xs text-text-soft">{hint}</span>}
    </label>
  );
}

export function StepTitle({ n, children }: { n: number; children: ReactNode }) {
  return (
    <h3 className="flex items-center gap-2 text-sm font-bold text-text mb-2">
      <span aria-hidden="true" className="inline-flex items-center justify-center w-6 h-6 rounded-full bg-gradient-brand text-primary-fg text-xs">{n}</span>
      {children}
    </h3>
  );
}
