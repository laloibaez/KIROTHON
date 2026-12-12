import { useState } from 'react';
import { Search, X, MapPin } from 'lucide-react';
import { suggestPlaces } from '../lib/places';
import { clearSearch, pickPlace, setSearchText, useSearch } from '../hooks/useSearch';

/** Buscador por lugar: distritos de Lambayeque y ciudades de todo el Perú. También filtra por texto libre. */
export function PlaceSearch({ className = '', placeholder = 'Buscar lugar: Chiclayo, José Leonardo Ortiz, Tumán, Piura…' }: { className?: string; placeholder?: string }) {
  const s = useSearch();
  const [open, setOpen] = useState(false);
  const sug = open && !s.place ? suggestPlaces(s.text) : [];
  return (
    <div className={`relative ${className}`}>
      <label className="flex items-center gap-2 rounded-full px-4 border border-border bg-card min-h-touch focus-within:border-primary transition-colors duration-fast">
        <Search size={14} className="text-text-soft shrink-0" aria-hidden="true" />
        <input type="search" value={s.text} onChange={e => { setSearchText(e.target.value); setOpen(true); }} onFocus={() => setOpen(true)} onBlur={() => setTimeout(() => setOpen(false), 150)}
          placeholder={placeholder} aria-label="Buscar por lugar" role="combobox" aria-expanded={sug.length > 0} aria-autocomplete="list"
          className="flex-1 min-w-0 bg-transparent text-sm outline-none text-text placeholder:text-text-soft" />
        {(s.text || s.place) && <button type="button" onClick={clearSearch} aria-label="Borrar búsqueda" className="min-h-touch min-w-touch -mr-3 flex items-center justify-center text-text-soft hover:text-primary"><X size={14} /></button>}
      </label>
      {sug.length > 0 && (
        <ul role="listbox" className="absolute z-modal mt-1 w-full rounded-card border border-border bg-card shadow-card-hover overflow-hidden">
          {sug.map(pl => (
            <li key={pl.id} role="option" aria-selected={false}>
              <button type="button" onMouseDown={e => e.preventDefault()} onClick={() => { pickPlace(pl); setOpen(false); }}
                className="w-full flex items-center gap-2 px-4 min-h-touch text-left text-sm text-text hover:bg-primary-soft">
                <MapPin size={14} className="text-primary shrink-0" aria-hidden="true" />
                <span className="font-semibold">{pl.name}</span><span className="text-xs text-text-soft">· {pl.departamento}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
      {s.place && <p className="text-xs text-text-soft mt-1 pl-2">Mostrando lo que hay a menos de 25 km de {s.place.name}. Centro aproximado del lugar.</p>}
    </div>
  );
}
