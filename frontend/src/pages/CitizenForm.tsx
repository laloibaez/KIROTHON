import { useState, useEffect, useRef } from 'react';
import imageCompression from 'browser-image-compression';
import { API_URL } from '../config';

interface Props {
  onBack: () => void;
}

type FormState = 'idle' | 'locating' | 'ready' | 'submitting' | 'success' | 'error';

async function uploadWithRetry(uploadUrl: string, file: File, maxAttempts = 3): Promise<void> {
  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    const res = await fetch(uploadUrl, {
      method: 'PUT',
      body: file,
      headers: { 'Content-Type': file.type },
    });
    if (res.ok) return;
    if (attempt === maxAttempts) throw new Error(`Error subiendo la foto (intento ${attempt})`);
    // Espera exponencial: 1s, 2s
    await new Promise(r => setTimeout(r, attempt * 1000));
  }
}

export default function CitizenForm({ onBack }: Props) {
  const [state, setState] = useState<FormState>('idle');
  const [description, setDescription] = useState('');
  const [lat, setLat] = useState<number | null>(null);
  const [lng, setLng] = useState<number | null>(null);
  const [photo, setPhoto] = useState<File | null>(null);
  const [photoPreview, setPhotoPreview] = useState<string | null>(null);
  const [reportId, setReportId] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState('');
  const fileInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    setState('locating');
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setLat(pos.coords.latitude);
        setLng(pos.coords.longitude);
        setState('ready');
      },
      () => {
        // Coordenadas del centro de Chiclayo por defecto
        setLat(-6.7714);
        setLng(-79.8409);
        setState('ready');
      },
      { timeout: 8000, enableHighAccuracy: false }
    );
  }, []);

  const handlePhoto = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    try {
      const compressed = await imageCompression(file, {
        maxSizeMB: 0.3,
        maxWidthOrHeight: 1200,
        useWebWorker: true,
      });
      setPhoto(compressed);
      setPhotoPreview(URL.createObjectURL(compressed));
    } catch {
      // Si falla la compresión, usar el archivo original
      setPhoto(file);
      setPhotoPreview(URL.createObjectURL(file));
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!description.trim() || lat === null || lng === null) return;

    setState('submitting');
    setErrorMsg('');

    try {
      let photoKey: string | null = null;

      if (photo) {
        // 1. Obtener URL prefirmada de S3
        const presignedRes = await fetch(
          `${API_URL}/presigned-url?filename=${encodeURIComponent(photo.name)}&contentType=${encodeURIComponent(photo.type || 'image/jpeg')}`,
        );
        if (!presignedRes.ok) throw new Error('Error obteniendo URL de subida');

        const { uploadUrl, photoKey: key } = (await presignedRes.json()) as {
          uploadUrl: string;
          photoKey: string;
        };
        photoKey = key;

        // 2. Subir foto directo a S3 con reintentos
        await uploadWithRetry(uploadUrl, photo, 3);
      }

      // 3. Crear reporte
      const reportRes = await fetch(`${API_URL}/reports`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          description: description.trim(),
          latitude: lat,
          longitude: lng,
          photoKey,
        }),
      });

      if (!reportRes.ok) {
        const errData = (await reportRes.json().catch(() => ({}))) as { error?: string };
        throw new Error(errData.error || 'Error enviando el reporte');
      }

      const data = (await reportRes.json()) as { reportId: string };
      setReportId(data.reportId);
      setState('success');
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : 'Error enviando reporte. Intenta de nuevo.'
      );
      setState('error');
    }
  };

  const clearPhoto = () => {
    setPhoto(null);
    if (photoPreview) {
      URL.revokeObjectURL(photoPreview);
      setPhotoPreview(null);
    }
    if (fileInputRef.current) fileInputRef.current.value = '';
  };

  if (state === 'success') {
    return (
      <div className="min-h-screen bg-green-50 flex flex-col items-center justify-center px-4">
        <div className="bg-white rounded-3xl shadow-xl p-8 max-w-sm w-full text-center">
          <div className="text-6xl mb-4">✅</div>
          <h2 className="text-2xl font-bold text-green-700 mb-2">¡Reporte enviado!</h2>
          <p className="text-gray-600 mb-4">
            Tu reporte fue registrado y está siendo procesado por el sistema.
          </p>
          <p className="text-xs text-gray-400 font-mono bg-gray-50 p-2 rounded mb-6 break-all">
            ID: {reportId}
          </p>
          <button
            onClick={onBack}
            className="w-full bg-green-500 hover:bg-green-600 text-white font-bold py-3 rounded-xl transition-colors"
          >
            Volver al inicio
          </button>
        </div>
      </div>
    );
  }

  const isSubmitting = state === 'submitting';
  const isLocating = state === 'locating';

  return (
    <div className="min-h-screen bg-blue-50">
      {/* Header */}
      <div className="bg-blue-800 text-white px-4 py-4 flex items-center gap-3">
        <button
          onClick={onBack}
          className="text-blue-200 hover:text-white text-xl leading-none"
          aria-label="Volver"
        >
          ←
        </button>
        <div>
          <h1 className="font-bold text-lg leading-tight">🚨 Reportar Incidente</h1>
          <p className="text-blue-300 text-xs">Fenómeno El Niño — Chiclayo</p>
        </div>
      </div>

      <form onSubmit={handleSubmit} className="p-4 max-w-lg mx-auto">
        {/* GPS Status */}
        <div
          className={`mb-4 p-3 rounded-xl text-sm ${
            isLocating
              ? 'bg-yellow-100 text-yellow-700'
              : lat !== null
              ? 'bg-green-100 text-green-700'
              : 'bg-gray-100 text-gray-600'
          }`}
        >
          {isLocating
            ? '📍 Obteniendo tu ubicación...'
            : lat !== null
            ? `📍 Ubicación obtenida: ${lat.toFixed(4)}, ${lng?.toFixed(4)}`
            : '📍 Ubicación no disponible'}
        </div>

        {/* Descripción */}
        <div className="mb-4">
          <label className="block text-sm font-semibold text-gray-700 mb-2">
            ¿Qué está pasando? <span className="text-red-500">*</span>
          </label>
          <textarea
            value={description}
            onChange={e => setDescription(e.target.value)}
            placeholder="Ej: La calle Bolívar está completamente inundada, el agua llega a las rodillas. Hay una familia atrapada en el segundo piso..."
            className="w-full border-2 border-gray-200 rounded-xl p-3 text-gray-800 focus:border-blue-400 focus:outline-none resize-none h-32"
            maxLength={500}
            required
            disabled={isSubmitting}
          />
          <div className="text-right text-xs text-gray-400 mt-1">{description.length}/500</div>
        </div>

        {/* Foto */}
        <div className="mb-6">
          <label className="block text-sm font-semibold text-gray-700 mb-2">
            📷 Foto (opcional)
          </label>
          {photoPreview ? (
            <div className="relative">
              <img
                src={photoPreview}
                alt="Vista previa"
                className="w-full h-40 object-cover rounded-xl"
              />
              <button
                type="button"
                onClick={clearPhoto}
                disabled={isSubmitting}
                className="absolute top-2 right-2 bg-red-500 hover:bg-red-600 text-white rounded-full w-7 h-7 flex items-center justify-center text-sm font-bold leading-none"
                aria-label="Eliminar foto"
              >
                ×
              </button>
            </div>
          ) : (
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              disabled={isSubmitting}
              className="w-full border-2 border-dashed border-gray-300 rounded-xl p-6 text-gray-500 hover:border-blue-400 hover:text-blue-500 transition-colors disabled:opacity-50"
            >
              <div className="text-3xl mb-1">📸</div>
              <div className="text-sm">Toca para agregar foto</div>
              <div className="text-xs text-gray-400 mt-1">Se comprimirá automáticamente</div>
            </button>
          )}
          <input
            ref={fileInputRef}
            type="file"
            accept="image/*"
            capture="environment"
            onChange={handlePhoto}
            className="hidden"
            aria-hidden="true"
          />
        </div>

        {/* Error */}
        {state === 'error' && errorMsg && (
          <div className="mb-4 p-3 bg-red-100 text-red-700 rounded-xl text-sm">
            ⚠️ {errorMsg}
          </div>
        )}

        {/* Submit */}
        <button
          type="submit"
          disabled={isSubmitting || isLocating || !description.trim()}
          className="w-full bg-red-500 hover:bg-red-600 disabled:bg-gray-300 disabled:cursor-not-allowed text-white font-bold py-4 rounded-2xl text-lg transition-colors"
        >
          {isSubmitting ? '⏳ Enviando...' : '🚨 Enviar Reporte'}
        </button>

        <p className="text-center text-xs text-gray-400 mt-3">
          Tu reporte es anónimo y llega directamente a las autoridades.
        </p>
      </form>
    </div>
  );
}
