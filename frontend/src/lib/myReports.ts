/**
 * Reportes propios.
 *  1) `sent`: los que se enviaron DESDE ESTE DISPOSITIVO (con o sin cuenta). Sirve para que el pin salga en el mapa
 *     al instante (sin esperar al servidor) y se marque como «Tu reporte». Guarda solo hora y punto aproximado (~110 m).
 *  2) `useMyReports`: historial de la cuenta (GET /api/my-reports). Cada cuenta ve solo lo suyo; sin cuenta no hay historial.
 */
import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { authed } from './authedApi';
import { errorText } from './api';
import { useSession } from './session';
import type { MyReport } from '../types';

const KEY = 'trama-sent-reports';
const EVENT = 'trama:sent-reports';
const MAX_KEPT = 30;
const MAX_AGE_MS = 48 * 3600_000;

export interface SentReport { createdAt: string; lat: number; lng: number }

let cache: { raw: string; list: SentReport[] } = { raw: '[]', list: [] };
function read(): SentReport[] {
  let raw = '[]';
  try { raw = localStorage.getItem(KEY) ?? '[]'; } catch { /* storage bloqueado */ }
  if (raw === cache.raw) return cache.list;
  let list: SentReport[] = [];
  try {
    const v = JSON.parse(raw) as unknown;
    if (Array.isArray(v)) list = v.filter((x): x is SentReport => !!x && typeof (x as SentReport).createdAt === 'string' && Number.isFinite((x as SentReport).lat) && Number.isFinite((x as SentReport).lng));
  } catch { /* se ignora */ }
  const now = Date.now();
  list = list.filter(x => now - new Date(x.createdAt).getTime() < MAX_AGE_MS);
  cache = { raw, list };
  return list;
}

const approx = (v: number) => Math.round(v * 1000) / 1000;

/** Guarda un reporte recién enviado (el servidor devolvió su hora de creación). */
export function rememberSent(r: SentReport) {
  const next = [{ createdAt: r.createdAt, lat: approx(r.lat), lng: approx(r.lng) }, ...read().filter(x => x.createdAt !== r.createdAt)].slice(0, MAX_KEPT);
  try { localStorage.setItem(KEY, JSON.stringify(next)); } catch { /* storage bloqueado */ }
  window.dispatchEvent(new Event(EVENT));
}

export function useSentReports(): SentReport[] {
  return useSyncExternalStore(cb => { window.addEventListener(EVENT, cb); window.addEventListener('storage', cb); return () => { window.removeEventListener(EVENT, cb); window.removeEventListener('storage', cb); }; }, read);
}

// ── Envíos recientes: freno en el dispositivo (el servidor aplica además su propio tope) ──
const COOLDOWN_MS = 30_000;
export function secondsUntilNextSend(now = Date.now()): number {
  const last = read()[0];
  if (!last) return 0;
  const elapsed = now - new Date(last.createdAt).getTime();
  return elapsed < 0 ? 0 : Math.max(0, Math.ceil((COOLDOWN_MS - elapsed) / 1000));
}

// ── Historial de la cuenta ──
const POLL_MS = 10_000;
export function useMyReports() {
  const session = useSession();
  const user = session?.user ?? '';
  const [s, set] = useState<{ items: MyReport[]; loading: boolean; error: string; updatedAt: Date | null }>({ items: [], loading: !!user, error: '', updatedAt: null });
  const alive = useRef(true);
  const refresh = useCallback(async () => {
    if (!user) return;
    try {
      const r = await authed<{ items: MyReport[] }>('/api/my-reports');
      if (alive.current) set({ items: r.items, loading: false, error: '', updatedAt: new Date() });
    } catch (e) {
      if (alive.current) set(p => ({ ...p, loading: false, error: errorText(e) }));
    }
  }, [user]);
  useEffect(() => {
    alive.current = true;
    if (!user) { set({ items: [], loading: false, error: '', updatedAt: null }); return () => { alive.current = false; }; }
    set(p => ({ ...p, loading: true }));
    void refresh();
    // «Visto» y el estado cambian cuando una autoridad actúa: se consulta cada 10 s mientras la pantalla está a la vista.
    const tick = () => { if (document.visibilityState === 'visible') void refresh(); };
    const id = setInterval(tick, POLL_MS);
    document.addEventListener('visibilitychange', tick);
    return () => { alive.current = false; clearInterval(id); document.removeEventListener('visibilitychange', tick); };
  }, [user, refresh]);
  return { ...s, refresh };
}
