import { ReactNode, useState } from 'react';
import { ChevronDown, ChevronUp, MapPin, Plus, SlidersHorizontal } from 'lucide-react';
import { GLYPH, STATE_GLYPH } from './MapView';
import { ZoneSelect } from './ZoneSelect';
import { useZones, zoneName } from '../lib/zones';
import { PRIORITY_LABEL, PRIORITY_SYMBOL, Priority } from '../lib/priority';
import { LIVE_KIND_LABELS, LiveKind } from '../types';

/**
 * Marco común de los mapas (público, monitor, autoridades y administración).
 * Disposición tomada del mapa de referencia: barra de controles arriba, mapa protagonista,
 * panel lateral en PC (≥ 1024 px) y panel debajo en pantallas menores. Solo usa tokens.
 */
interface ShellProps {
  /** Fila de controles sobre el mapa: búsqueda, zona, filtros, acciones. */
  toolbar?: ReactNode;
  /** Franja opcional bajo la barra (resumen con cifras). */
  strip?: ReactNode;
  /** El mapa (ocupa todo el espacio). */
  map: ReactNode;
  /** Elementos flotantes sobre el mapa: leyenda, botón de agregar, avisos. */
  overlay?: ReactNode;
  /** Panel lateral (pestañas, lista, ficha). */
  panel?: ReactNode;
  panelLabel?: string;
  /** Alto fijo al de la ventana en PC. Con false, el mapa mide 70 dvh. */
  fill?: boolean;
  className?: string;
}

export function MapShell({ toolbar, strip, map, overlay, panel, panelLabel = 'Panel del mapa', fill = true, className = '' }: ShellProps) {
  return (
    <section className={`isolate flex flex-col bg-bg ${fill ? 'lg:h-[max(36rem,calc(100dvh-4.2rem))]' : ''} ${className}`}>
      {toolbar && <div className="relative z-10 shrink-0 bg-card border-b border-border px-3 md:px-4 py-2 flex flex-wrap items-center gap-2">{toolbar}</div>}
      {strip && <div className="shrink-0 border-b border-border bg-bg px-3 md:px-4 py-2">{strip}</div>}
      <div className="flex flex-col lg:flex-row flex-1 min-h-0">
        <div className="relative z-0 h-[62dvh] min-h-[22rem] lg:h-auto lg:min-h-0 lg:flex-1 min-w-0">
          <div className="absolute inset-0">{map}</div>
          {overlay}
        </div>
        {panel && (
          <aside aria-label={panelLabel} className="shrink-0 min-w-0 border-t lg:border-t-0 lg:border-l border-border bg-card flex flex-col lg:w-[22rem] xl:w-[26rem] lg:min-h-0">
            {panel}
          </aside>
        )}
      </div>
    </section>
  );
}

/** Botón flotante de acción principal sobre el mapa (p. ej. «Agregar incidente»). */
export function MapFab({ label, onClick, className = 'bottom-10 right-4' }: { label: string; onClick: () => void; className?: string }) {
  return (
    <button onClick={onClick}
      className={`absolute z-map-ui inline-flex items-center gap-2 min-h-touch px-4 rounded-card bg-gradient-brand text-primary-fg text-sm font-semibold shadow-glow hover:brightness-110 active:translate-y-px transition-[filter,transform] duration-fast ${className}`}>
      <Plus size={16} aria-hidden="true" />{label}
    </button>
  );
}

/** Filtro de zona (departamento → provincia → distrito) como menú desplegable de la barra. */
export function ZoneMenu({ value, onChange, idPrefix }: { value: string; onChange: (code: string) => void; idPrefix: string }) {
  const zones = useZones();
  const [open, setOpen] = useState(false);
  return (
    <div className="relative">
      <button onClick={() => setOpen(v => !v)} aria-expanded={open} aria-haspopup="true"
        className={`inline-flex items-center gap-2 px-4 min-h-touch rounded-full border text-xs font-semibold whitespace-nowrap transition-colors duration-fast ${value ? 'bg-primary text-primary-fg border-primary' : 'bg-card text-text border-border hover:border-primary'}`}>
        <MapPin size={14} aria-hidden="true" />
        <span className="max-w-[12rem] truncate">Zona: {value ? zoneName(zones, value) : 'todo el país'}</span>
        <ChevronDown size={14} aria-hidden="true" />
      </button>
      {open && (
        <div className="absolute left-0 top-full mt-2 z-modal w-[min(34rem,calc(100vw-1.5rem))] rounded-card border border-border bg-card shadow-card-hover p-4 grid gap-2">
          <ZoneSelect value={value} onChange={onChange} anyLabel="Todos" idPrefix={idPrefix} compact />
          <div className="flex items-center justify-between gap-2">
            {value ? <button onClick={() => onChange('')} className="text-xs font-semibold text-primary min-h-touch px-1">Quitar filtro</button> : <span />}
            <button onClick={() => setOpen(false)} className="text-xs font-semibold text-text min-h-touch px-3 rounded-full border border-border">Cerrar</button>
          </div>
        </div>
      )}
    </div>
  );
}

const PRIORITIES: Priority[] = ['high', 'amber', 'neutral'];
const KINDS: LiveKind[] = ['sismo', 'lluvia', 'evento', 'prensa', 'emergencia'];

/** Leyenda flotante: significado de cada pin, alerta y zona. Usa las mismas clases que los pines reales. */
export function MapLegend({ defaultOpen, className = 'bottom-8 left-3' }: { defaultOpen?: boolean; className?: string }) {
  // Abierta por defecto solo en PC; en celular empieza cerrada para no tapar el mapa.
  const [open, setOpen] = useState(() => defaultOpen ?? (typeof window !== 'undefined' && !!window.matchMedia?.('(min-width: 1024px)').matches));
  return (
    <div className={`absolute z-map-ui max-w-[15rem] max-h-[calc(100%-5rem)] overflow-y-auto rounded-card border border-border bg-card shadow-card text-xs text-text ${className}`}>
      <button onClick={() => setOpen(v => !v)} aria-expanded={open} aria-controls="map-legend-body"
        className="w-full flex items-center justify-between gap-2 px-3 min-h-touch font-semibold uppercase tracking-wide text-text-soft">
        <span className="inline-flex items-center gap-1.5"><SlidersHorizontal size={12} aria-hidden="true" />Leyenda</span>
        {open ? <ChevronDown size={14} aria-hidden="true" /> : <ChevronUp size={14} aria-hidden="true" />}
      </button>
      {open && (
        <div id="map-legend-body" className="px-3 pb-3 grid gap-2 trama-legend">
          <ul className="grid gap-1.5" aria-label="Prioridad de incidentes y reportes">
            {PRIORITIES.map(p => (
              <li key={p} className="flex items-center gap-2"><span className={`trama-marker ${p}`} aria-hidden="true">{PRIORITY_SYMBOL[p]}</span>{PRIORITY_LABEL[p]}</li>
            ))}
          </ul>
          <ul className="grid gap-1.5 border-t border-border pt-2" aria-label="Reportes vecinales">
            {([['pending', 'Reporte pendiente de confirmar', false], ['confirmed', 'Reporte confirmado por autoridades', false], ['pending', 'Tu reporte', true]] as const).map(([st, label, mine]) => (
              <li key={label} className="flex items-center gap-2">
                <span className={`trama-marker neutral is-report is-${st}${mine ? ' is-mine' : ''}`} aria-hidden="true">
                  <svg viewBox="0 0 24 24" width="12" height="12" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" dangerouslySetInnerHTML={{ __html: STATE_GLYPH[st] }} />
                </span>{label}
              </li>
            ))}
          </ul>
          <ul className="grid gap-1.5 border-t border-border pt-2" aria-label="Alertas en vivo">
            {KINDS.map(k => (
              <li key={k} className="flex items-center gap-2">
                <span className="trama-marker neutral is-alert" aria-hidden="true">
                  <svg viewBox="0 0 24 24" width="12" height="12" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" dangerouslySetInnerHTML={{ __html: GLYPH[k] }} />
                </span>{LIVE_KIND_LABELS[k]}
              </li>
            ))}
          </ul>
          <p className="flex items-center gap-2 border-t border-border pt-2"><span className="trama-legend-zone" aria-hidden="true" />Zona de influencia</p>
        </div>
      )}
    </div>
  );
}
