import { useMemo, useState } from 'react';
import { Globe, MapPin, Plus, X } from 'lucide-react';
import { ALL_PERU, departments, districts, provinces, useZones, zoneName, setZoneFilter, useZoneFilter } from '../lib/zones';
import { Button } from './Button';
import { inputCls } from './Field';

interface SelectProps {
  /** Código elegido: '' = sin zona, 2 dígitos = departamento, 4 = provincia, 6 = distrito. */
  value: string;
  onChange: (code: string) => void;
  /** Texto de la primera opción de cada lista cuando no se elige nada. */
  anyLabel?: string;
  compact?: boolean;
  idPrefix?: string;
  disabled?: boolean;
}

/** Departamento → provincia → distrito. El valor es la zona más específica que se eligió. */
export function ZoneSelect({ value, onChange, anyLabel = 'Todos', compact = false, idPrefix = 'zona', disabled }: SelectProps) {
  const zones = useZones();
  const dept = value.slice(0, 2), prov = value.length >= 4 ? value.slice(0, 4) : '', dist = value.length === 6 ? value : '';
  const depts = useMemo(() => (zones ? departments(zones) : []), [zones]);
  const provs = useMemo(() => (zones && dept ? provinces(zones, dept) : []), [zones, dept]);
  const dists = useMemo(() => (zones && prov ? districts(zones, prov) : []), [zones, prov]);
  const cls = `${inputCls} ${compact ? 'min-h-touch text-sm' : ''}`;
  return (
    <div className={`grid gap-2 ${compact ? 'sm:grid-cols-3' : 'sm:grid-cols-3'}`}>
      <label className="block">
        <span className="block text-xs font-semibold text-text-soft mb-1">Departamento</span>
        <select id={`${idPrefix}-dept`} className={cls} value={dept} disabled={disabled || !zones} onChange={e => onChange(e.target.value)}>
          <option value="">{zones ? `${anyLabel}` : 'Cargando…'}</option>
          {depts.map(o => <option key={o.code} value={o.code}>{o.name}</option>)}
        </select>
      </label>
      <label className="block">
        <span className="block text-xs font-semibold text-text-soft mb-1">Provincia</span>
        <select id={`${idPrefix}-prov`} className={cls} value={prov} disabled={disabled || !dept} onChange={e => onChange(e.target.value || dept)}>
          <option value="">{dept ? anyLabel : '—'}</option>
          {provs.map(o => <option key={o.code} value={o.code}>{o.name}</option>)}
        </select>
      </label>
      <label className="block">
        <span className="block text-xs font-semibold text-text-soft mb-1">Distrito</span>
        <select id={`${idPrefix}-dist`} className={cls} value={dist} disabled={disabled || !prov} onChange={e => onChange(e.target.value || prov)}>
          <option value="">{prov ? anyLabel : '—'}</option>
          {dists.map(o => <option key={o.code} value={o.code}>{o.name}</option>)}
        </select>
      </label>
    </div>
  );
}

/** Zonas destino de una alerta: «Todo el Perú» o varias zonas (departamento, provincia o distrito). */
export function ZonePicker({ value, onChange }: { value: string[]; onChange: (v: string[]) => void }) {
  const zones = useZones();
  const [draft, setDraft] = useState('');
  const all = value.includes(ALL_PERU);
  const add = () => { if (draft && !value.includes(draft)) { onChange([...value, draft]); setDraft(''); } };
  return (
    <div className="grid gap-3">
      <label className="flex items-center gap-3 min-h-touch text-sm cursor-pointer">
        <input type="checkbox" className="w-5 h-5 accent-[var(--color-primary)]" checked={all} onChange={e => onChange(e.target.checked ? [ALL_PERU] : [])} />
        <span className="flex items-center gap-1.5 font-medium text-text"><Globe size={16} aria-hidden="true" />Todo el Perú</span>
      </label>
      {!all && (
        <>
          <ZoneSelect value={draft} onChange={setDraft} anyLabel="Elegir" idPrefix="destino" />
          <Button type="button" variant="secondary" disabled={!draft} onClick={add} className="justify-self-start">
            <Plus size={16} aria-hidden="true" />Agregar zona
          </Button>
        </>
      )}
      <ul className="flex flex-wrap gap-2" aria-label="Zonas destino">
        {value.length === 0 && <li className="text-xs text-text-soft">Aún no elegiste zonas.</li>}
        {value.map(c => (
          <li key={c} className="inline-flex items-center gap-1 rounded-full border border-border bg-bg pl-3 pr-1 min-h-9 text-xs font-semibold text-text">
            <MapPin size={12} aria-hidden="true" />{zoneName(zones, c)}
            <button type="button" aria-label={`Quitar ${zoneName(zones, c)}`} onClick={() => onChange(value.filter(x => x !== c))} className="min-h-touch min-w-9 flex items-center justify-center text-text-soft hover:text-high"><X size={14} /></button>
          </li>
        ))}
      </ul>
    </div>
  );
}

/** Filtro de zona compartido por las pantallas del usuario (se recuerda en el dispositivo). */
export function ZoneFilter({ className = '' }: { className?: string }) {
  const zones = useZones();
  const value = useZoneFilter();
  return (
    <details className={`rounded-card border border-border bg-card ${className}`} open={Boolean(value)}>
      <summary className="flex items-center gap-2 px-4 min-h-touch cursor-pointer text-sm font-semibold text-text list-none">
        <MapPin size={16} className="text-primary" aria-hidden="true" />
        <span className="flex-1">Zona: {value ? zoneName(zones, value) : 'todo el país'}</span>
        {value && <button type="button" onClick={e => { e.preventDefault(); setZoneFilter(''); }} className="text-xs font-semibold text-primary min-h-touch px-2">Quitar</button>}
      </summary>
      <div className="px-4 pb-4"><ZoneSelect value={value} onChange={setZoneFilter} anyLabel="Todos" idPrefix="filtro" compact /></div>
    </details>
  );
}
