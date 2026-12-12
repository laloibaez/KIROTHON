import { useEffect, useRef, useState } from 'react';
import { Camera, RefreshCw, RotateCcw, CameraOff } from 'lucide-react';
import { Button } from './Button';

type CamState = 'starting' | 'live' | 'denied' | 'unavailable';

/** Foto nueva con la cámara de Trama (sin galería), con vista previa y «Volver a tomar la foto». 1024 px JPEG 0.8 (< 5 MB). */
export default function CameraCapture({ photo, onChange }: { photo: string | null; onChange: (photo: string | null) => void }) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const [cam, setCam] = useState<CamState>('starting');
  const [attempt, setAttempt] = useState(0);
  const stop = () => { streamRef.current?.getTracks().forEach(t => t.stop()); streamRef.current = null; };

  useEffect(() => {
    if (photo) return;
    let cancelled = false;
    setCam('starting');
    if (!navigator.mediaDevices?.getUserMedia) { setCam('unavailable'); return; }
    navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: 'environment' } }, audio: false })
      .then(stream => {
        if (cancelled) { stream.getTracks().forEach(t => t.stop()); return; }
        streamRef.current = stream;
        if (videoRef.current) { videoRef.current.srcObject = stream; videoRef.current.play().catch(() => undefined); }
        setCam('live');
      })
      .catch((e: unknown) => {
        if (cancelled) return;
        const name = e instanceof DOMException ? e.name : '';
        setCam(name === 'NotAllowedError' || name === 'SecurityError' ? 'denied' : 'unavailable');
      });
    return () => { cancelled = true; stop(); };
  }, [photo, attempt]);

  function capture() {
    const v = videoRef.current;
    if (!v || !v.videoWidth) return;
    const scale = Math.min(1, 1024 / v.videoWidth);
    const canvas = document.createElement('canvas');
    canvas.width = Math.round(v.videoWidth * scale);
    canvas.height = Math.round(v.videoHeight * scale);
    canvas.getContext('2d')?.drawImage(v, 0, 0, canvas.width, canvas.height);
    const data = canvas.toDataURL('image/jpeg', 0.8);
    stop();
    onChange(data);
  }

  if (photo) {
    return (
      <div className="grid gap-2">
        <img src={photo} alt="Foto tomada en Trama" className="w-full rounded-card border border-border object-cover max-h-60 shadow-card" />
        <Button variant="secondary" fullWidth onClick={() => onChange(null)}><RotateCcw size={16} aria-hidden="true" />Volver a tomar la foto</Button>
      </div>
    );
  }
  return (
    <div className="grid gap-2">
      <div className="relative w-full rounded-card overflow-hidden flex items-center justify-center bg-hero-from border border-border" style={{ aspectRatio: '4 / 3' }}>
        <video ref={videoRef} playsInline muted aria-label="Vista de la cámara" className="w-full h-full object-cover" style={{ display: cam === 'live' ? 'block' : 'none' }} />
        {cam === 'starting' && <p className="text-xs text-on-hero px-4 text-center" role="status">Abriendo la cámara…</p>}
        {cam === 'denied' && (
          <div role="alert" className="text-xs text-on-hero px-5 text-center grid gap-2 justify-items-center">
            <CameraOff size={28} aria-hidden="true" />
            <p>Permiso de cámara denegado. Habilítalo en la configuración del navegador (ícono del candado) y reintenta. Lo que escribiste se conserva.</p>
          </div>
        )}
        {cam === 'unavailable' && (
          <div role="alert" className="text-xs text-on-hero px-5 text-center grid gap-2 justify-items-center">
            <CameraOff size={28} aria-hidden="true" /><p>No se encontró una cámara disponible en este dispositivo.</p>
          </div>
        )}
      </div>
      {cam === 'live' ? <Button fullWidth onClick={capture}><Camera size={16} aria-hidden="true" />Tomar foto</Button>
        : cam !== 'starting' ? <Button variant="secondary" fullWidth onClick={() => setAttempt(n => n + 1)}><RefreshCw size={16} aria-hidden="true" />Reintentar cámara</Button> : null}
    </div>
  );
}
