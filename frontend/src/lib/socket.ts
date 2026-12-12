/**
 * WebSocket con reconexión para las pantallas de ciudadanos.
 * Cada conexión usa un ID token vigente (se renueva con la sesión). Si se corta, reintenta con espera
 * creciente y al volver avisa para que la pantalla pida lo que se perdió por REST.
 */
import { useEffect, useRef, useState } from 'react';
import { WS_URL } from '../config';

export type SocketStatus = 'off' | 'connecting' | 'live' | 'reconnecting';
const PING_MS = 4 * 60_000;

interface Opts {
  /** Sin sesión o sin WebSocket configurado, no se conecta. */
  enabled: boolean;
  getToken: () => Promise<string>;
  onMessage: (msg: { type?: string; [k: string]: unknown }) => void;
  /** Se llama cada vez que la conexión queda abierta (también tras reconectar). */
  onOpen?: () => void;
  /** Al cambiar, se vuelve a conectar (por ejemplo, al cambiar la zona del perfil). */
  reconnectKey?: string;
}

export function useSocket({ enabled, getToken, onMessage, onOpen, reconnectKey = '' }: Opts): SocketStatus {
  const [status, setStatus] = useState<SocketStatus>('off');
  const handlers = useRef({ getToken, onMessage, onOpen });
  handlers.current = { getToken, onMessage, onOpen };

  useEffect(() => {
    if (!enabled || !WS_URL) { setStatus('off'); return; }
    let ws: WebSocket | null = null;
    let closed = false;
    let attempt = 0;
    let retry: ReturnType<typeof setTimeout> | undefined;
    let ping: ReturnType<typeof setInterval> | undefined;

    const schedule = () => {
      const delay = Math.min(30_000, 1000 * 2 ** attempt) * (0.5 + Math.random() / 2);
      attempt++;
      clearTimeout(retry);
      retry = setTimeout(() => { void connect(); }, delay);
    };
    const connect = async () => {
      if (closed) return;
      setStatus(attempt === 0 ? 'connecting' : 'reconnecting');
      let token: string;
      try { token = await handlers.current.getToken(); } catch { setStatus('off'); return; }   // sesión vencida: no insistir
      if (closed) return;
      try { ws = new WebSocket(`${WS_URL}?token=${encodeURIComponent(token)}`); } catch { schedule(); return; }
      ws.onopen = () => {
        attempt = 0; setStatus('live'); handlers.current.onOpen?.();
        ping = setInterval(() => { try { ws?.send(JSON.stringify({ action: 'ping' })); } catch { /* se reconecta en onclose */ } }, PING_MS);
      };
      ws.onmessage = ev => {
        try { handlers.current.onMessage(JSON.parse(String(ev.data))); } catch { /* mensaje ajeno */ }
      };
      ws.onerror = () => { try { ws?.close(); } catch { /* ya cerrado */ } };
      ws.onclose = () => { clearInterval(ping); if (closed) return; setStatus('reconnecting'); schedule(); };
    };
    const wake = () => {
      if (closed || document.visibilityState === 'hidden') return;
      if (!ws || ws.readyState === WebSocket.CLOSED) { attempt = 0; clearTimeout(retry); void connect(); }
    };
    void connect();
    window.addEventListener('online', wake);
    document.addEventListener('visibilitychange', wake);
    return () => {
      closed = true; clearTimeout(retry); clearInterval(ping);
      window.removeEventListener('online', wake); document.removeEventListener('visibilitychange', wake);
      try { ws?.close(); } catch { /* ya cerrado */ }
    };
  }, [enabled, reconnectKey]);

  return status;
}
