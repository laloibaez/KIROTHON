import { Map, Plus, MapPin } from 'lucide-react';
import { Logo } from '../components/Logo';
import { Button } from '../components/Button';
import { Badge } from '../components/Badge';
import { ThemeToggle } from '../components/ThemeToggle';
import { MapView } from '../components/MapView';
import { IncidentSummary } from '../types';

interface Props { incidents: IncidentSummary[]; onMap: () => void; onReport: () => void }

export default function Welcome({ incidents, onMap, onReport }: Props) {
  return (
    <div className="min-h-[100dvh] flex flex-col bg-bg">
      <header className="flex items-center justify-between px-5 py-3 max-w-6xl mx-auto w-full">
        <Logo size="md" />
        <ThemeToggle compact />
      </header>
      <main className="flex-1 w-full max-w-6xl mx-auto px-5 pb-8 grid gap-8 lg:grid-cols-2 lg:items-center">
        <section className="flex flex-col">
          <div className="flex items-center gap-1.5 mt-2 mb-4">
            <MapPin size={14} className="text-text-soft" aria-hidden="true" />
            <span className="text-xs text-text-soft">Lambayeque, Perú · piloto</span>
            <Badge variant="demo" className="ml-1">Demo</Badge>
          </div>
          <h1 className="text-3xl lg:text-5xl font-bold leading-tight mb-3 text-text">Tu comunidad,<br />mejor informada.</h1>
          <p className="text-sm lg:text-base mb-6 leading-relaxed text-text-soft max-w-lg">
            Trama reúne registros oficiales y reportes de vecinos en una sola ficha por incidente, con la fuente y la fecha de cada dato.
          </p>
          <p className="text-sm font-semibold text-primary mb-1">Tú reportas. La comunidad confirma.</p>
          <p className="text-xs text-text-soft mb-6 max-w-lg">Un reporte aislado queda como pendiente hasta que otra fuente lo respalde.</p>
          <div className="flex flex-col sm:flex-row gap-3">
            <Button size="lg" onClick={onMap}><Map size={18} aria-hidden="true" />Ver mapa como invitado</Button>
            <Button size="lg" variant="secondary" onClick={onReport}><Plus size={18} aria-hidden="true" />Reportar un incidente</Button>
          </div>
          <p className="text-xs mt-4 text-text-soft">Tu ubicación solo se usa para mostrar y enviar reportes.</p>
        </section>
        <section aria-label="Vista previa del mapa">
          <div className="w-full rounded-card overflow-hidden border border-border h-56 lg:h-[28rem]">
            <MapView incidents={incidents} interactive={false} zoom={9} />
          </div>
          <p className="text-xs mt-2 text-text-soft">Incidentes del piloto de Lambayeque.</p>
        </section>
      </main>
    </div>
  );
}
