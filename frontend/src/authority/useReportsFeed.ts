/**
 * Reportes del panel de autoridades en tiempo real.
 *  - Carga inicial y consulta de respaldo por REST (GET /authority/reports): cada 60 s con el
 *    WebSocket conectado y cada 15 s sin él.
 *  - WebSocket (VITE_WS_URL): autenticado con el ID token de Cognito. Cada alta o cambio de un reporte
 *    llega como {type:"report.upsert"}. Reconecta solo (espera creciente con azar) y, al volver, pide
 *    la lista completa para recuperar lo que pasó mientras estaba caído.
 *  - Nunca hay dos consultas a la vez, y `loading` siempre se apaga (tiempo máximo por página).
 *  - Un error del servidor se conserva en `error`; la pantalla debe mostrarlo, no una lista vacía.
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import { request, ApiError, errorText } from '../lib/api';
import { WS_URL } from '../config';
import { freshToken } from '../lib/auth';
import type { AuthorityReport } from '../types';

export type AReport = AuthorityReport & { photoUrl?: string | null };
export type FeedStatus = 'connecting' | 'live' | 'reconnecting' | 'polling';

const POLL_LIVE_MS = 60_000;
const POLL_FALLBACK_MS = 15_000;
const PING_MS = 4 * 60_000;
const PAGE_TIMEOUT_MS = 15_000;

/** Une dos listas por reportId y conserva la versión más reciente (updatedAt) de cada reporte. */
export function mergeReports(prev: AReport[], next: AReport[]): AReport[] {
  const map = new Map<string, AReport>();
  for (const r of prev) map.set(r.reportId, r);
  for (const r of next) {
    const old = map.get(r.reportId);
    map.set(r.reportId, !old || (r.updatedAt ?? '') >= (old.updatedAt ?? '') ? { ...old, ...r, photoUrl: r.photoUrl ?? old?.photoUrl ?? null } : old);
  }
  return [...map.values()];
}

export function useReportsFeed(token: string, onUnauthorized: () => void) {
  const [items, setItems] = useState<AReport[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [updatedAt, setUpdatedAt] = useState<Date | null>(null);
  const [status, setStatus] = useState<FeedStatus>(WS_URL ? 'connecting' : 'polling');
  const [fresh, setFresh] = useState<AReport | null>(null);
  const inflight = useRef<Promise<void> | null>(null);
  const tokenRef = useRef(token);
  tokenRef.current = token;
  const unauthorized = useRef(onUnauthorized);
  unauthorized.current = onUnauthorized;
  const known = useRef<Set<string>>(new Set());
  const photoTimer = useRef<ReturnType<typeof setTimeout>>();

  const refresh = useCallback((manual = false): Promise<void> => {
    if (inflight.current) return inflight.current;
    if (manual) setLoading(true);
    const run = (async () => {
      try {
        const tk = await freshToken(tokenRef.current);   // renueva el token vencido (Cognito)
        if (!tk) { unauthorized.current(); return; }
        const all: AReport[] = [];
        let next: string | null = null;
        for (let i = 0; i < 5; i++) {
          const q = new URLSearchParams({ limit: '200' });
          if (next) q.set('nextToken', next);
          const r: { items: AReport[]; nextToken: string | null } = await request(`/authority/reports?${q}`, { token: tk, timeoutMs: PAGE_TIMEOUT_MS });
          all.push(...r.items); next = r.nextToken;
          if (!next) break;
        }
        all.forEach(r => known.current.add(r.reportId));
        setItems(prev => mergeReports(prev, all));
        setError(''); setUpdatedAt(new Date());
      } catch (e) {
        if (e instanceof ApiError && e.status === 401) { unauthorized.current(); return; }
        setError(e instanceof ApiError && e.status === 403
          ? 'Tu cuenta no tiene permisos para ver los reportes del panel.'
          : `No se pudieron cargar los reportes: ${errorText(e)}`);
      } finally {
        setLoading(false);
        inflight.current = null;
      }
    })();
    inflight.current = run;
    return run;
  }, []);
  const refreshRef = useRef(refresh);
  refreshRef.current = refresh;

  // Carga inicial
  useEffect(() => { void refresh(true); }, [refresh]);

  // Consulta de respaldo
  useEffect(() => {
    const id = setInterval(() => { void refreshRef.current(false); }, status === 'live' ? POLL_LIVE_MS : POLL_FALLBACK_MS);
    return () => clearInterval(id);
  }, [status]);

  // WebSocket
  useEffect(() => {
    if (!WS_URL) { setStatus('polling'); return; }
    let ws: WebSocket | null = null;
    let closed = false;
    let attempt = 0;
    let retryTimer: ReturnType<typeof setTimeout> | undefined;
    let pingTimer: ReturnType<typeof setInterval> | undefined;

    const connect = async () => {
      if (closed) return;
      setStatus(attempt === 0 ? 'connecting' : 'reconnecting');
      // Cada conexión usa un token vigente: si el guardado venció, Cognito lo renueva antes de abrir el socket.
      const tk = await freshToken(tokenRef.current);
      if (closed) return;
      if (!tk) { unauthorized.current(); return; }
      try { ws = new WebSocket(`${WS_URL}?token=${encodeURIComponent(tk)}`); } catch { schedule(); return; }
      ws.onopen = () => {
        attempt = 0;
        setStatus('live');
        void refreshRef.current(false);   // recupera lo ocurrido mientras estuvo caído
        pingTimer = setInterval(() => { try { ws?.send(JSON.stringify({ action: 'ping' })); } catch { /* se reconecta en onclose */ } }, PING_MS);
      };
      ws.onmessage = ev => {
        let msg: { type?: string; report?: AReport };
        try { msg = JSON.parse(String(ev.data)); } catch { return; }
        if (msg.type !== 'report.upsert' || !msg.report?.reportId) return;
        const r = msg.report;
        const isNew = !known.current.has(r.reportId);
        known.current.add(r.reportId);
        setItems(prev => mergeReports(prev, [r]));
        setUpdatedAt(new Date());
        if (isNew) setFresh(r);
        // La URL firmada de la foto solo la da la API REST: se pide una vez, sin ráfagas.
        if ((r as AReport & { hasPhoto?: boolean }).hasPhoto && !r.photoUrl) {
          clearTimeout(photoTimer.current);
          photoTimer.current = setTimeout(() => { void refreshRef.current(false); }, 800);
        }
      };
      ws.onerror = () => { try { ws?.close(); } catch { /* ya cerrado */ } };
      ws.onclose = () => {
        clearInterval(pingTimer);
        if (closed) return;
        setStatus('reconnecting');
        schedule();
      };
    };
    const schedule = () => {
      const delay = Math.min(30_000, 1000 * 2 ** attempt) * (0.5 + Math.random() / 2);
      attempt++;
      clearTimeout(retryTimer);
      retryTimer = setTimeout(() => { void connect(); }, delay);
    };
    const wake = () => {
      if (closed || document.visibilityState === 'hidden') return;
      if (!ws || ws.readyState === WebSocket.CLOSED) { attempt = 0; clearTimeout(retryTimer); void connect(); }
      void refreshRef.current(false);
    };
    void connect();
    window.addEventListener('online', wake);
    document.addEventListener('visibilitychange', wake);
    return () => {
      closed = true;
      clearTimeout(retryTimer); clearInterval(pingTimer); clearTimeout(photoTimer.current);
      window.removeEventListener('online', wake);
      document.removeEventListener('visibilitychange', wake);
      try { ws?.close(); } catch { /* ya cerrado */ }
    };
  }, []);

  return { items, setItems, loading, error, updatedAt, status, fresh, clearFresh: () => setFresh(null), refresh };
}
