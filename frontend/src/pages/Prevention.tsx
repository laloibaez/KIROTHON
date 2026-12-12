import { useState, ReactNode } from 'react';
import { ShieldAlert, Waves, Mountain, CloudRain, Activity, Phone, Backpack, ExternalLink, Clock, Siren, ShieldCheck, TriangleAlert, Ban, Eye } from 'lucide-react';
import { Card } from '../components/Card';
import { PageHeader } from '../components/PageHeader';
import { IconChip } from '../components/IconChip';
import { GuideScene } from '../components/GuideScenes';
import { BACKPACK, EMERGENCY_NUMBERS, HAZARDS, HazardId, OFFICIAL_LINKS } from '../lib/guide';

const ICON: Record<HazardId, typeof Waves> = { inundacion: Waves, huaico: Mountain, lluvias: CloudRain, sismo: Activity };
const KEY = 'trama-mochila';
function loadChecked(): string[] { try { return JSON.parse(localStorage.getItem(KEY) || '[]') as string[]; } catch { return []; } }

function Steps({ title, icon, tone, items }: { title: string; icon: ReactNode; tone: 'primary' | 'high' | 'verified'; items: string[] }) {
  return (
    <Card as="section" accent={tone} className="h-full">
      <h3 className="flex items-center gap-2 text-sm font-bold text-text mb-3"><IconChip size="sm" tone={tone}>{icon}</IconChip>{title}</h3>
      <ol className="grid gap-2.5">
        {items.map((t, n) => (
          <li key={n} className="flex gap-2.5 text-sm text-text">
            <span aria-hidden="true" className="shrink-0 w-6 h-6 rounded-full bg-primary-soft text-primary text-xs font-bold flex items-center justify-center">{n + 1}</span>
            <span>{t}</span>
          </li>
        ))}
      </ol>
    </Card>
  );
}

/** Qué hacer ante inundaciones, huaicos, lluvias y sismos: antes, durante y después. */
export default function Prevention({ onMap }: { onMap?: () => void }) {
  const [id, setId] = useState<HazardId>('inundacion');
  const [checked, setChecked] = useState<string[]>(loadChecked);
  const h = HAZARDS.find(x => x.id === id) ?? HAZARDS[0];
  const toggle = (item: string) => {
    const next = checked.includes(item) ? checked.filter(x => x !== item) : [...checked, item];
    setChecked(next);
    try { localStorage.setItem(KEY, JSON.stringify(next)); } catch { /* storage bloqueado */ }
  };
  return (
    <div className="max-w-7xl mx-auto w-full px-4 md:px-6 pt-5 pb-28 md:pb-10 grid gap-5">
      <PageHeader title="Qué hacer y cómo prevenir" sub="Guía rápida para antes, durante y después de una emergencia en el Perú" icon={<ShieldAlert size={26} />} />
      <Card as="section" accent="high" className="bg-high-bg">
        <div className="flex flex-wrap items-center gap-3">
          <IconChip tone="high"><Siren size={20} /></IconChip>
          <div className="flex-1 min-w-48">
            <p className="text-sm font-bold text-high-fg">¿Hay peligro ahora mismo? Llama primero, lee después.</p>
            <p className="text-xs text-high-fg">Toca un número para marcarlo desde tu celular.</p>
          </div>
          <ul className="flex flex-wrap gap-2">
            {EMERGENCY_NUMBERS.slice(0, 4).map(n => (
              <li key={n.number}><a href={`tel:${n.number}`} className="inline-flex items-center gap-2 px-4 min-h-touch rounded-card bg-high text-on-high text-sm font-bold shadow-card"><Phone size={14} aria-hidden="true" />{n.number} <span className="font-medium text-xs">{n.name.split(' · ')[0]}</span></a></li>
            ))}
          </ul>
        </div>
      </Card>
      <div role="tablist" aria-label="Elegir peligro" className="flex gap-2 overflow-x-auto no-scrollbar py-0.5">
        {HAZARDS.map(x => {
          const Icon = ICON[x.id]; const on = x.id === id;
          return (
            <button key={x.id} role="tab" aria-selected={on} onClick={() => setId(x.id)}
              className={`inline-flex items-center gap-2 px-4 min-h-touch rounded-full text-sm font-semibold whitespace-nowrap border transition-all duration-fast ${on ? 'bg-primary text-primary-fg border-primary shadow-glow' : 'bg-card text-text border-border hover:border-primary'}`}>
              <Icon size={16} aria-hidden="true" />{x.name}
            </button>
          );
        })}
      </div>
      <div key={h.id} className="grid gap-5 animate-fade-up" role="tabpanel">
        <div className="grid gap-4 md:grid-cols-[minmax(0,1fr)_minmax(0,1.1fr)] items-stretch">
          <div className="grid gap-3 content-start">
            <GuideScene hazard={h.id} label={`Ilustración: ${h.name}`} />
            {h.photo && (
              <figure className="rounded-card overflow-hidden border border-border">
                <img src={h.photo.src} alt={h.photo.alt} loading="lazy" className="w-full h-auto" />
                <figcaption className="text-xs text-text-soft px-3 py-1.5">{h.photo.credit}</figcaption>
              </figure>
            )}
          </div>
          <Card as="section" className="grid gap-3 content-start">
            <h2 className="text-xl font-bold text-text">{h.name}</h2>
            <p className="text-sm text-text">{h.tagline}</p>
            <div>
              <h3 className="flex items-center gap-2 text-sm font-bold text-text mb-2"><Eye size={16} className="text-primary" aria-hidden="true" />Señales de que llega</h3>
              <ul className="grid gap-1.5 text-sm text-text list-disc pl-5">{h.signs.map((s, n) => <li key={n}>{s}</li>)}</ul>
            </div>
            <div className="rounded-card bg-amber-bg text-amber-fg p-3">
              <h3 className="flex items-center gap-2 text-sm font-bold mb-1"><Ban size={16} aria-hidden="true" />Nunca</h3>
              <ul className="grid gap-1 text-sm list-disc pl-5">{h.never.map((s, n) => <li key={n}>{s}</li>)}</ul>
            </div>
            {onMap && <button onClick={onMap} className="inline-flex items-center gap-2 text-sm font-semibold text-primary min-h-touch w-fit"><TriangleAlert size={16} aria-hidden="true" />Ver alertas activas en el mapa</button>}
          </Card>
        </div>
        <div className="grid gap-4 md:grid-cols-3">
          <Steps title="Antes: prepárate" icon={<ShieldCheck size={16} />} tone="primary" items={h.before} />
          <Steps title="Durante: actúa" icon={<Siren size={16} />} tone="high" items={h.during} />
          <Steps title="Después: recupérate" icon={<Clock size={16} />} tone="verified" items={h.after} />
        </div>
      </div>
      <div className="grid gap-4 lg:grid-cols-2">
        <Card as="section">
          <h2 className="flex items-center gap-2 text-sm font-bold text-text mb-1"><Backpack size={16} className="text-primary" aria-hidden="true" />Mochila de emergencia</h2>
          <p className="text-xs text-text-soft mb-3">Marca lo que ya tienes. Se guarda en este dispositivo. {checked.length} de {BACKPACK.length} listo.</p>
          <div className="h-2 rounded-full bg-border overflow-hidden mb-3" aria-hidden="true"><div className="h-full bg-primary transition-all duration-base" style={{ width: `${(checked.length / BACKPACK.length) * 100}%` }} /></div>
          <ul className="grid gap-1">
            {BACKPACK.map(item => (
              <li key={item}>
                <label className="flex items-start gap-3 min-h-touch py-1 cursor-pointer text-sm text-text">
                  <input type="checkbox" checked={checked.includes(item)} onChange={() => toggle(item)} className="mt-1 h-5 w-5 accent-[var(--color-primary)]" />
                  <span className={checked.includes(item) ? 'line-through text-text-soft' : ''}>{item}</span>
                </label>
              </li>
            ))}
          </ul>
        </Card>
        <div className="grid gap-4 content-start">
          <Card as="section">
            <h2 className="flex items-center gap-2 text-sm font-bold text-text mb-3"><Phone size={16} className="text-primary" aria-hidden="true" />Teléfonos de emergencia</h2>
            <ul className="grid gap-2">
              {EMERGENCY_NUMBERS.map(n => (
                <li key={n.number}><a href={`tel:${n.number}`} className="flex items-center gap-3 rounded-card border border-border p-3 min-h-touch hover:border-primary transition-colors duration-fast">
                  <span className="w-14 text-center text-xl font-bold text-primary tabular-nums">{n.number}</span>
                  <span className="min-w-0"><span className="block text-sm font-semibold text-text">{n.name}</span><span className="block text-xs text-text-soft">{n.note}</span></span>
                </a></li>
              ))}
            </ul>
            <p className="text-xs text-text-soft mt-2">Confirma los números vigentes en gob.pe.</p>
          </Card>
          <Card as="section">
            <h2 className="flex items-center gap-2 text-sm font-bold text-text mb-3"><ShieldCheck size={16} className="text-primary" aria-hidden="true" />Fuentes oficiales para informarte</h2>
            <ul className="grid gap-2">
              {OFFICIAL_LINKS.map(l => (
                <li key={l.url}><a href={l.url} target="_blank" rel="noopener noreferrer" className="flex items-center justify-between gap-3 rounded-card border border-border p-3 min-h-touch hover:border-primary transition-colors duration-fast">
                  <span><span className="block text-sm font-semibold text-text">{l.name}</span><span className="block text-xs text-text-soft">{l.note}</span></span>
                  <ExternalLink size={14} className="shrink-0 text-primary" aria-hidden="true" />
                </a></li>
              ))}
            </ul>
          </Card>
        </div>
      </div>
    </div>
  );
}
