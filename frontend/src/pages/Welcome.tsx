import { Map, Plus, MapPin, ShieldCheck, Layers, Camera, ArrowRight, Radio } from 'lucide-react';
import { Logo } from '../components/Logo';
import { ThemeToggle } from '../components/ThemeToggle';
import { MapView } from '../components/MapView';
import { IconChip } from '../components/IconChip';
import { IncidentSummary } from '../types';
import { isClosed } from '../lib/priority';

interface Props { incidents: IncidentSummary[]; onMap: () => void; onReport: () => void }

const FEATURES = [
  { Icon: Layers, tone: 'primary' as const, t: 'Una ficha por incidente', d: 'Registros oficiales y aportes de vecinos reunidos en un solo lugar, cada uno con su fuente y su fecha.' },
  { Icon: ShieldCheck, tone: 'verified' as const, t: 'Qué es oficial, a la vista', d: 'Distinguimos lo que viene de INDECI de lo que reportan los vecinos. Un aviso aislado queda como pendiente.' },
  { Icon: Camera, tone: 'amber' as const, t: 'Fotos verificadas', d: 'Cada foto pasa por una revisión antes de publicarse, y la ubicación se muestra aproximada.' },
];

export default function Welcome({ incidents, onMap, onReport }: Props) {
  const abiertas = incidents.filter(i => i.category === 'emergencia' && !isClosed(i.status)).length;
  const avisos = incidents.filter(i => i.category === 'aviso').length;
  return (
    <div className="min-h-[100dvh] flex flex-col">
      <section className="relative bg-gradient-hero hero-weave text-on-hero overflow-hidden rounded-b-xl2 shadow-card-hover">
        <div aria-hidden="true" className="pointer-events-none absolute -right-24 -top-24 h-72 w-72 rounded-full bg-accent opacity-10 blur-3xl" />
        <div aria-hidden="true" className="pointer-events-none absolute -left-24 bottom-0 h-64 w-64 rounded-full bg-primary opacity-20 blur-3xl" />
        <header className="relative flex items-center justify-between px-5 py-4 max-w-6xl mx-auto w-full">
          <Logo size="md" tone="hero" />
          <ThemeToggle compact />
        </header>
        <div className="relative max-w-6xl mx-auto w-full px-5 pt-6 pb-12 lg:pb-16 grid gap-10 lg:grid-cols-[1.05fr_1fr] lg:items-center">
          <div className="animate-fade-up">
            <p className="inline-flex items-center gap-2 rounded-full border border-on-hero px-3 py-1 text-xs font-semibold mb-5">
              <MapPin size={14} aria-hidden="true" />Lambayeque, Perú · piloto
              <span className="rounded-full bg-on-hero text-hero-from px-2 py-0.5 text-xs">Demo</span>
            </p>
            <h1 className="text-4xl lg:text-6xl font-bold leading-[1.05] mb-4">Tu comunidad,<br />mejor informada.</h1>
            <p className="text-base lg:text-lg leading-relaxed max-w-xl mb-2">Emergencias e inundaciones en un solo mapa, con la fuente y la fecha de cada dato.</p>
            <p className="text-sm font-semibold mb-7 max-w-xl"><span className="text-accent">Tú reportas. La comunidad confirma.</span> Un reporte aislado queda pendiente hasta que otra fuente lo respalde.</p>
            <div className="flex flex-col sm:flex-row gap-3">
              <button onClick={onMap} className="inline-flex items-center justify-center gap-2 min-h-12 px-7 rounded-card font-semibold text-base bg-card text-primary shadow-card-hover hover:-translate-y-0.5 active:translate-y-0 transition-transform duration-fast">
                <Map size={18} aria-hidden="true" />Ver mapa como invitado<ArrowRight size={16} aria-hidden="true" />
              </button>
              <button onClick={onReport} className="inline-flex items-center justify-center gap-2 min-h-12 px-7 rounded-card font-semibold text-base text-on-hero border-2 border-on-hero hover:bg-on-hero hover:text-hero-from transition-colors duration-fast">
                <Plus size={18} aria-hidden="true" />Reportar un incidente
              </button>
            </div>
            <p className="text-xs mt-4">Consultar no requiere cuenta. Tu ubicación solo se usa para mostrar y enviar reportes.</p>
          </div>
          <div className="animate-fade-up" style={{ animationDelay: '80ms' }} aria-label="Vista previa del mapa" role="region">
            <div className="relative rounded-xl2 overflow-hidden border-4 border-card shadow-card-hover h-60 lg:h-[26rem] bg-card">
              <MapView incidents={incidents} interactive={false} zoom={9} />
              <div className="absolute left-3 bottom-3 z-map-ui flex gap-2">
                <span className="inline-flex items-center gap-1.5 rounded-full bg-card text-text text-xs font-semibold px-3 py-1.5 shadow-card"><Radio size={12} className="text-high" aria-hidden="true" />{abiertas} emergencias abiertas</span>
                <span className="hidden sm:inline-flex items-center rounded-full bg-card text-text text-xs font-semibold px-3 py-1.5 shadow-card">{avisos} avisos</span>
              </div>
            </div>
          </div>
        </div>
      </section>
      <main className="flex-1 w-full max-w-6xl mx-auto px-5 py-10">
        <h2 className="text-2xl font-bold text-text mb-1">Información que puedes comprobar</h2>
        <p className="text-sm text-text-soft mb-6 max-w-2xl">Trama no reemplaza a los servicios de emergencia. Reúne lo que ya existe y te muestra de dónde viene.</p>
        <ul className="grid gap-4 md:grid-cols-3 stagger">
          {FEATURES.map(({ Icon, tone, t, d }) => (
            <li key={t} className="rounded-card border border-border bg-card p-5 shadow-card hover:shadow-card-hover hover:-translate-y-0.5 transition-[transform,box-shadow] duration-base">
              <IconChip tone={tone} size="lg" className="mb-3"><Icon size={24} /></IconChip>
              <h3 className="text-base font-semibold text-text mb-1">{t}</h3>
              <p className="text-sm text-text-soft">{d}</p>
            </li>
          ))}
        </ul>
        <p className="text-xs text-text-soft mt-8">Piloto en Lambayeque · Hackathon Kirothon · AWS User Group Chiclayo</p>
      </main>
    </div>
  );
}
