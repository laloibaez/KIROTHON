/**
 * «Ver en mapa»: deja indicado qué reporte debe mostrar el mapa al abrirse.
 * Se identifica por su hora de creación (única, la misma que ve el mapa público; no expone ningún id).
 */
import { useSyncExternalStore } from 'react';

export interface FocusReport { createdAt: string; lat: number | null; lng: number | null }
let current: FocusReport | null = null;
const listeners = new Set<() => void>();
export function focusReport(f: FocusReport | null) { current = f; listeners.forEach(l => l()); }
export function useFocusReport(): FocusReport | null {
  return useSyncExternalStore(cb => { listeners.add(cb); return () => { listeners.delete(cb); }; }, () => current);
}
