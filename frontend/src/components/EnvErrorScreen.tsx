import { TriangleAlert } from 'lucide-react';
import { Logo } from './Logo';

/** Pantalla de bloqueo cuando faltan variables VITE_*. No deja continuar. */
export function EnvErrorScreen({ missing }: { missing: string[] }) {
  return (
    <div className="min-h-[100dvh] flex flex-col items-center justify-center px-6 py-12 bg-bg">
      <Logo size="lg" className="mb-8" />
      <div className="w-full max-w-md rounded-card border border-high bg-card p-6 shadow-card" role="alert">
        <div className="flex items-start gap-3 mb-4">
          <TriangleAlert size={22} className="shrink-0 mt-0.5 text-high" aria-hidden="true" />
          <div>
            <h1 className="font-semibold text-base text-text mb-1">Configuración incompleta</h1>
            <p className="text-sm text-text-soft">Trama no puede iniciar porque faltan variables de entorno del build.</p>
          </div>
        </div>
        <ul className="rounded-md p-3 mb-4 bg-high-bg text-high-fg space-y-1">
          {missing.map(v => <li key={v} className="font-mono text-xs">{v}</li>)}
        </ul>
        <p className="text-xs text-text-soft">Defínelas en <code>frontend/.env.production</code> con los outputs del stack y vuelve a ejecutar <code>npm run build</code>.</p>
      </div>
    </div>
  );
}
