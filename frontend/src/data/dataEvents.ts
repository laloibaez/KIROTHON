/**
 * Aviso de «los incidentes cambiaron». Lo emiten las escrituras aprobadas por el
 * servidor (alta, retiro, edición) para que mapa, monitor y ficha recarguen.
 */
import { useSyncExternalStore } from 'react';

let revision = 0;
const listeners = new Set<() => void>();

export function bumpData() {
  revision++;
  listeners.forEach((l) => l());
}

export function useDataRevision(): number {
  return useSyncExternalStore(
    (cb) => { listeners.add(cb); return () => { listeners.delete(cb); }; },
    () => revision,
    () => 0,
  );
}
