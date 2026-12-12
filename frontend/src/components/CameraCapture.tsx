import { useEffect, useRef, useState } from 'react';

const C = {
  ink: '#102F42', green: '#00685F', greenLight: '#E6F2F1', greenBorder: '#B2D8D5',
  muted: '#5A7384', border: '#D6DDE2',
};

type CamState = 'starting' | 'live' | 'denied' | 'unavailable';

interface Props {
  photo: string | null;
  onChange: (photo: string | null) => void;
}

/**
 * Toma una foto nueva con la cámara desde Trama (sin galería).
 * Previsualiza el resultado y permite repetirla. La imagen se reduce a
 * 640 px y JPEG 0.7 para guardarla en la demo.
 */
export default function CameraCapture({ photo, onChange }: Props) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const [cam, setCam] = useState<CamState>('starting');
  const [attempt, setAttempt] = useState(0);

  function stop() {
    streamRef.current?.getTracks().forEach((t) => t.stop());
    streamRef.current = null;
  }

  useEffect(() => {
    if (photo) return; // con foto tomada, la cámara queda apagada
    let cancelled = false;
    setCam('starting');

    if (!navigator.mediaDevices?.getUserMedia) {
      setCam('unavailable');
      return;
    }
    navigator.mediaDevices
      .getUserMedia({ video: { facingMode: { ideal: 'environment' } }, audio: false })
      .then((stream) => {
        if (cancelled) { stream.getTracks().forEach((t) => t.stop()); return; }
        streamRef.current = stream;
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          videoRef.current.play().catch(() => undefined);
        }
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
    const scale = Math.min(1, 640 / v.videoWidth);
    const canvas = document.createElement('canvas');
    canvas.width = Math.round(v.videoWidth * scale);
    canvas.height = Math.round(v.videoHeight * scale);
    canvas.getContext('2d')?.drawImage(v, 0, 0, canvas.width, canvas.height);
    const data = canvas.toDataURL('image/jpeg', 0.7);
    stop();
    onChange(data);
  }

  if (photo) {
    return (
      <div className="space-y-2">
        <img
          src={photo}
          alt="Foto tomada en Trama"
          className="w-full rounded-xl border object-cover"
          style={{ borderColor: C.border, maxHeight: 240 }}
        />
        <button
          type="button"
          onClick={() => onChange(null)}
          className="w-full text-sm font-semibold py-2.5 rounded-xl border transition-colors focus:outline-none focus:ring-2"
          style={{ color: C.ink, borderColor: C.border, background: '#fff' }}
        >
          Repetir foto
        </button>
      </div>
    );
  }

  return (
    <div className="space-y-2">
      <div
        className="relative w-full rounded-xl overflow-hidden flex items-center justify-center"
        style={{ background: '#0B1F2C', aspectRatio: '4 / 3' }}
      >
        <video
          ref={videoRef}
          playsInline
          muted
          aria-label="Vista de la cámara"
          className="w-full h-full object-cover"
          style={{ display: cam === 'live' ? 'block' : 'none' }}
        />
        {cam === 'starting' && <p className="text-xs text-white/80 px-4 text-center">Abriendo la cámara…</p>}
        {cam === 'denied' && (
          <p role="alert" className="text-xs text-white px-4 text-center">
            Permiso de cámara denegado. Habilítalo en la configuración del navegador para tomar la foto.
          </p>
        )}
        {cam === 'unavailable' && (
          <p role="alert" className="text-xs text-white px-4 text-center">
            No se encontró una cámara disponible en este dispositivo.
          </p>
        )}
      </div>

      {cam === 'live' ? (
        <button
          type="button"
          onClick={capture}
          className="w-full text-white text-sm font-semibold py-2.5 rounded-xl transition-colors focus:outline-none focus:ring-2"
          style={{ background: C.green }}
        >
          Tomar foto
        </button>
      ) : cam !== 'starting' ? (
        <button
          type="button"
          onClick={() => setAttempt((n) => n + 1)}
          className="w-full text-sm font-semibold py-2.5 rounded-xl border focus:outline-none focus:ring-2"
          style={{ color: C.green, borderColor: C.greenBorder, background: C.greenLight }}
        >
          Reintentar cámara
        </button>
      ) : null}
    </div>
  );
}
