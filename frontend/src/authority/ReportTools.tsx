/**
 * Herramientas del panel de autoridades: crear un reporte, editarlo (con historial) y ver la foto en grande.
 * El servidor vuelve a validar todo (grupo, campos y foto): esto solo arma la petición.
 * Las fotos se ven con URL firmada temporal; el bucket sigue privado.
 */
import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { MapContainer, Marker, TileLayer, useMap, useMapEvents } from 'react-leaflet';
import L from 'leaflet';
import imageCompression from 'browser-image-compression';
import { Camera, ImagePlus, LocateFixed, Maximize2, Save, Send, X } from 'lucide-react';
import { Button } from '../components/Button';
import { SheetModal } from '../components/SheetModal';
import { inputCls } from '../components/Field';
import { request, ApiError, errorText } from '../lib/api';
import { freshToken } from '../lib/auth';
import { readPhotoMeta, DeclaredPhotoMeta } from '../lib/photoMeta';
import { formatDateTime } from '../lib/priority';
import { LAMBAYEQUE } from '../components/MapView';
import { ReportStatus, ReportType, TYPE_LABELS, REPORT_STATUS_LABELS, PhotoCheck } from '../types';
import type { AReport } from './useReportsFeed';

export const EDITABLE_STATUSES: ReportStatus[] = ['classified', 'attended', 'resolved', 'discarded'];
const STATUS_TEXT: Partial<Record<ReportStatus, string>> = { classified: 'Por atender', attended: 'Atendido', resolved: 'Resuelto', discarded: 'Descartado (falso)' };
const URGENCY: Record<number, string> = { 1: 'Informativo', 2: 'Moderado', 3: 'Severo', 4: 'Crítico', 5: 'Riesgo de vida' };
const FIELD_LABEL: Record<string, string> = { status: 'Estado', type: 'Tipo', urgency: 'Urgencia', description: 'Descripción' };
const IMAGE_TYPES = ['image/jpeg', 'image/png', 'image/webp'];
const MAX_SOURCE = 15 * 1024 * 1024;

const show = (field: string, v: unknown): string => {
  if (v === null || v === undefined || v === '') return '—';
  if (field === 'status') return REPORT_STATUS_LABELS[v as ReportStatus] ?? String(v);
  if (field === 'type') return TYPE_LABELS[v as ReportType] ?? String(v);
  if (field === 'urgency') return `${v} · ${URGENCY[v as number] ?? ''}`;
  return String(v);
};

// ── Foto: miniatura y visor en grande ────────────────────────────────────────
export function PhotoViewer({ src, alt, onClose }: { src: string; alt: string; onClose: () => void }) {
  useEffect(() => {
    // Captura Escape antes que el formulario de abajo: cierra solo la foto, sin perder lo escrito.
    const k = (e: KeyboardEvent) => { if (e.key === 'Escape') { e.stopImmediatePropagation(); e.preventDefault(); onClose(); } };
    window.addEventListener('keydown', k, true);
    return () => window.removeEventListener('keydown', k, true);
  }, [onClose]);
  return createPortal(
    <div role="dialog" aria-modal="true" aria-label="Foto en grande" className="fixed inset-0 z-modal bg-scrim flex items-center justify-center p-3 animate-fade-in" onClick={onClose}>
      <img src={src} alt={alt} className="max-w-full max-h-[90dvh] object-contain rounded-card shadow-card-hover bg-card" onClick={e => e.stopPropagation()} />
      <button onClick={onClose} aria-label="Cerrar foto" className="absolute top-3 right-3 min-h-touch min-w-touch rounded-full bg-card text-text flex items-center justify-center shadow-card"><X size={20} /></button>
    </div>,
    document.body,
  );
}

/** Miniatura completa (sin recortar) que abre la foto en grande. */
export function PhotoThumb({ src, alt, className = '' }: { src: string; alt: string; className?: string }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button type="button" onClick={() => setOpen(true)} aria-label={`Ver en grande: ${alt}`}
        className={`group relative block w-full overflow-hidden rounded-card border border-border bg-bg ${className}`}>
        <img src={src} alt={alt} className="w-full h-48 object-contain" />
        <span className="absolute bottom-2 right-2 inline-flex items-center gap-1 rounded-full bg-card/90 px-2.5 py-1 text-xs font-semibold text-text shadow-card"><Maximize2 size={12} aria-hidden="true" />Ver en grande</span>
      </button>
      {open && <PhotoViewer src={src} alt={alt} onClose={() => setOpen(false)} />}
    </>
  );
}

// ── Historial ────────────────────────────────────────────────────────────────
export function HistoryList({ r }: { r: AReport }) {
  const items = [...(r.history ?? [])].reverse();
  if (!items.length) return <p className="text-xs text-text-soft">Sin cambios registrados.</p>;
  return (
    <ol className="grid gap-2" aria-label="Historial de cambios">
      {items.map((h, i) => (
        <li key={`${h.at}-${i}`} className="text-xs border-l-2 border-border pl-3">
          <p className="font-semibold text-text">{h.action === 'create' ? 'Creado' : 'Editado'} por {h.by}</p>
          <p className="text-text-soft">{formatDateTime(h.at)}</p>
          {Object.entries(h.changes ?? {}).map(([f, c]) => (
            <p key={f} className="text-text"><span className="text-text-soft">{FIELD_LABEL[f] ?? f}:</span> <s className="text-text-soft">{show(f, c.from)}</s> → <strong>{show(f, c.to)}</strong></p>
          ))}
        </li>
      ))}
    </ol>
  );
}

// ── Editar ───────────────────────────────────────────────────────────────────
export function EditForm({ r, token, onSaved, onCancel, onLogout }: { r: AReport; token: string; onSaved: (r: AReport) => void; onCancel: () => void; onLogout: () => void }) {
  const [status, setStatus] = useState<ReportStatus>(r.status === 'new' ? 'classified' : r.status);
  const [type, setType] = useState<ReportType | ''>(r.type ?? '');
  const [urgency, setUrgency] = useState<number>(r.urgency ?? 3);
  const [description, setDescription] = useState(r.description);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const body: Record<string, unknown> = { createdAt: r.createdAt, expectedUpdatedAt: r.updatedAt };
  if (status !== r.status) body.status = status;
  if (type && type !== r.type) body.type = type;
  if (urgency !== r.urgency) body.urgency = urgency;
  if (description.trim() !== r.description) body.description = description.trim();
  const dirty = Object.keys(body).length > 2;
  const valid = description.trim().length >= 1 && description.length <= 500;

  async function save() {
    if (!dirty || !valid || busy) return;
    setBusy(true); setErr('');
    try {
      const updated = await request<AReport>(`/reports/${encodeURIComponent(r.reportId)}`, {
        method: 'PATCH', token: (await freshToken(token)) ?? token, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body),
      });
      onSaved(updated);
    } catch (e) {
      if (e instanceof ApiError && e.status === 401) { onLogout(); return; }
      setErr(errorText(e)); setBusy(false);
    }
  }
  return (
    <form onSubmit={e => { e.preventDefault(); void save(); }} className="grid gap-3 mt-3" aria-label="Editar reporte">
      <label className="grid gap-1 text-xs font-semibold text-text">Estado
        <select className={inputCls} value={status} onChange={e => setStatus(e.target.value as ReportStatus)}>
          {EDITABLE_STATUSES.map(s => <option key={s} value={s}>{STATUS_TEXT[s]}</option>)}
        </select>
      </label>
      {status === 'discarded' && <p className="text-xs rounded-card p-2 bg-amber-bg text-amber-fg">Descartado: el reporte no se borra. Deja de verse en el mapa público y queda en el historial.</p>}
      <label className="grid gap-1 text-xs font-semibold text-text">Tipo
        <select className={inputCls} value={type} onChange={e => setType(e.target.value as ReportType)}>
          {!type && <option value="">Sin clasificar</option>}
          {(Object.keys(TYPE_LABELS) as ReportType[]).map(t => <option key={t} value={t}>{TYPE_LABELS[t]}</option>)}
        </select>
      </label>
      <UrgencyPicker value={urgency} onChange={setUrgency} />
      <label className="grid gap-1 text-xs font-semibold text-text">Descripción
        <textarea className={`${inputCls} py-3 min-h-24`} value={description} maxLength={500} onChange={e => setDescription(e.target.value)} />
      </label>
      <p className="text-xs text-text-soft">Lo que cambies a mano ya no lo modifica la clasificación automática.</p>
      {err && <p role="alert" className="text-sm rounded-card p-2 bg-high-bg text-high-fg">{err}</p>}
      <div className="flex gap-2">
        <Button type="button" variant="secondary" fullWidth onClick={onCancel} disabled={busy}>Cancelar</Button>
        <Button type="submit" fullWidth loading={busy} disabled={!dirty || !valid}><Save size={16} aria-hidden="true" />Guardar</Button>
      </div>
    </form>
  );
}

function UrgencyPicker({ value, onChange }: { value: number; onChange: (n: number) => void }) {
  return (
    <fieldset>
      <legend className="text-xs font-semibold text-text mb-1">Urgencia</legend>
      <div className="grid grid-cols-5 gap-1.5" role="radiogroup" aria-label="Urgencia de 1 a 5">
        {[1, 2, 3, 4, 5].map(n => (
          <button key={n} type="button" role="radio" aria-checked={value === n} title={URGENCY[n]} onClick={() => onChange(n)}
            className={`min-h-touch rounded-card border text-sm font-bold transition-colors duration-fast ${value === n ? (n >= 4 ? 'bg-high text-on-high border-high' : n === 3 ? 'bg-amber-bg text-amber-fg border-amber' : 'bg-primary text-primary-fg border-primary') : 'bg-card text-text border-border hover:border-primary'}`}>{n}</button>
        ))}
      </div>
      <p className="text-xs text-text-soft mt-1">{value} · {URGENCY[value]}</p>
    </fieldset>
  );
}

// ── Crear reporte ────────────────────────────────────────────────────────────
const pinIcon = L.divIcon({ className: '', html: '<div class="trama-marker high" role="img" aria-label="Lugar del reporte">!</div>', iconSize: [32, 32], iconAnchor: [16, 16] });
function ClickToMove({ onMove }: { onMove: (p: [number, number]) => void }) { useMapEvents({ click: e => onMove([e.latlng.lat, e.latlng.lng]) }); return null; }
function Recenter({ to }: { to: [number, number] }) { const m = useMap(); useEffect(() => { m.setView(to, m.getZoom()); }, [to, m]); return null; }

export function CreateReportModal({ token, onClose, onCreated, onLogout }: { token: string; onClose: () => void; onCreated: (r: AReport) => void; onLogout: () => void }) {
  const [type, setType] = useState<ReportType>('inundacion');
  const [urgency, setUrgency] = useState(3);
  const [description, setDescription] = useState('');
  const [pin, setPin] = useState<[number, number]>(LAMBAYEQUE);
  const [lat, setLat] = useState(LAMBAYEQUE[0].toFixed(5));
  const [lng, setLng] = useState(LAMBAYEQUE[1].toFixed(5));
  const [photo, setPhoto] = useState<Blob | null>(null);
  const [meta, setMeta] = useState<DeclaredPhotoMeta | null>(null);
  const [preview, setPreview] = useState<string | null>(null);
  const [viewer, setViewer] = useState(false);
  const [busy, setBusy] = useState(false);
  const [phase, setPhase] = useState('');
  const [err, setErr] = useState('');
  const [photoErr, setPhotoErr] = useState('');
  const fileRef = useRef<HTMLInputElement>(null);
  useEffect(() => () => { if (preview) URL.revokeObjectURL(preview); }, [preview]);
  const move = (p: [number, number]) => { setPin(p); setLat(p[0].toFixed(5)); setLng(p[1].toFixed(5)); };
  const typed = (a: string, b: string) => { const x = Number(a), y = Number(b); if (Number.isFinite(x) && Number.isFinite(y) && Math.abs(x) <= 90 && Math.abs(y) <= 180) setPin([x, y]); };
  const valid = description.trim().length >= 3 && Number.isFinite(Number(lat)) && Number.isFinite(Number(lng)) && Math.abs(Number(lat)) <= 90 && Math.abs(Number(lng)) <= 180;

  function locate() {
    if (!navigator.geolocation) { setErr('Este navegador no permite obtener la ubicación.'); return; }
    navigator.geolocation.getCurrentPosition(p => move([p.coords.latitude, p.coords.longitude]), () => setErr('No se pudo obtener tu ubicación: marca el punto en el mapa.'), { timeout: 8000, enableHighAccuracy: true });
  }
  async function pick(e: React.ChangeEvent<HTMLInputElement>) {
    const f = e.target.files?.[0]; e.target.value = '';
    if (!f) return;
    setPhotoErr('');
    if (!IMAGE_TYPES.includes(f.type)) { setPhotoErr('Formato no permitido. Usa JPG, PNG o WebP.'); return; }
    if (f.size > MAX_SOURCE) { setPhotoErr('La foto supera 15 MB.'); return; }
    const m = await readPhotoMeta(f);
    let out: Blob = f;
    try { out = await imageCompression(f, { maxSizeMB: 0.8, maxWidthOrHeight: 1600, useWebWorker: true, preserveExif: true, fileType: f.type === 'image/png' ? 'image/png' : 'image/jpeg' }); } catch { /* se usa la original */ }
    if (out.size > 5 * 1024 * 1024) { setPhotoErr('No se pudo reducir la foto a menos de 5 MB.'); return; }
    if (preview) URL.revokeObjectURL(preview);
    setPhoto(out); setMeta(m); setPreview(URL.createObjectURL(out));
  }
  const clearPhoto = () => { if (preview) URL.revokeObjectURL(preview); setPhoto(null); setMeta(null); setPreview(null); };

  async function submit() {
    if (!valid || busy) return;
    setBusy(true); setErr('');
    try {
      const tk = (await freshToken(token)) ?? token;
      let photoKey: string | null = null;
      if (photo) {
        setPhase('Subiendo la foto…');
        const ct = photo.type || 'image/jpeg';
        const up = await request<{ uploadUrl: string; photoKey: string }>(`/presigned-url?${new URLSearchParams({ filename: ct === 'image/png' ? 'foto.png' : 'foto.jpg', contentType: ct })}`);
        const put = await fetch(up.uploadUrl, { method: 'PUT', body: photo, headers: { 'Content-Type': ct } });
        if (!put.ok) throw new Error(`El almacenamiento rechazó la foto (${put.status})`);
        photoKey = up.photoKey;
      }
      setPhase('Guardando el reporte…');
      const r = await request<{ reportId: string; createdAt: string; status: ReportStatus; photo: (PhotoCheck & { message?: string }) | null }>('/authority/reports', {
        method: 'POST', token: tk, headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ type, urgency, description: description.trim(), latitude: Number(lat), longitude: Number(lng), photoKey, photoMeta: meta }),
      });
      onCreated({
        reportId: r.reportId, createdAt: r.createdAt, updatedAt: r.createdAt, status: r.status, type, urgency, description: description.trim(),
        latitude: Number(lat), longitude: Number(lng), photoCheck: r.photo, photoUrl: preview, classifiedBy: undefined, source: 'autoridad',
      } as AReport);
    } catch (e) {
      if (e instanceof ApiError && e.status === 401) { onLogout(); return; }
      setErr(errorText(e)); setBusy(false); setPhase('');
    }
  }

  return (
    <SheetModal title="Crear reporte" subtitle="Lo verán al instante las autoridades y, salvo que lo descartes, el mapa público" onClose={onClose} closable={!busy} size="lg"
      footer={<div className="flex gap-2 w-full">
        <Button variant="secondary" fullWidth onClick={onClose} disabled={busy}>Cancelar</Button>
        <Button fullWidth onClick={() => void submit()} loading={busy} disabled={!valid}><Send size={16} aria-hidden="true" />Crear reporte</Button>
      </div>}>
      <div className="p-5 grid gap-4">
        <label className="grid gap-1 text-sm font-semibold text-text">Tipo
          <select className={inputCls} value={type} onChange={e => setType(e.target.value as ReportType)} aria-label="Tipo de reporte">
            {(Object.keys(TYPE_LABELS) as ReportType[]).map(t => <option key={t} value={t}>{TYPE_LABELS[t]}</option>)}
          </select>
        </label>
        <UrgencyPicker value={urgency} onChange={setUrgency} />
        <label className="grid gap-1 text-sm font-semibold text-text">Descripción
          <textarea className={`${inputCls} py-3 min-h-24`} value={description} maxLength={500} onChange={e => setDescription(e.target.value)} placeholder="Qué pasa, dónde y si hay personas en riesgo" aria-label="Descripción" />
          <span className="text-xs font-normal text-text-soft">{description.length}/500</span>
        </label>
        <div className="grid gap-2">
          <div className="flex items-center justify-between gap-2">
            <span className="text-sm font-semibold text-text">Ubicación</span>
            <button type="button" onClick={locate} className="inline-flex items-center gap-1 text-xs font-semibold text-primary min-h-touch"><LocateFixed size={14} aria-hidden="true" />Usar mi ubicación</button>
          </div>
          <div className="rounded-card overflow-hidden border border-border h-48">
            <MapContainer center={pin} zoom={14} style={{ height: '100%', width: '100%' }}>
              <TileLayer url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png" attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>' />
              <Recenter to={pin} />
              <ClickToMove onMove={move} />
              <Marker position={pin} icon={pinIcon} draggable eventHandlers={{ dragend: e => { const l = (e.target as L.Marker).getLatLng(); move([l.lat, l.lng]); } }} />
            </MapContainer>
          </div>
          <div className="grid grid-cols-2 gap-2">
            <label className="grid gap-1 text-xs text-text-soft">Latitud<input className={inputCls} inputMode="decimal" value={lat} onChange={e => { setLat(e.target.value); typed(e.target.value, lng); }} aria-label="Latitud" /></label>
            <label className="grid gap-1 text-xs text-text-soft">Longitud<input className={inputCls} inputMode="decimal" value={lng} onChange={e => { setLng(e.target.value); typed(lat, e.target.value); }} aria-label="Longitud" /></label>
          </div>
          <p className="text-xs text-text-soft">Toca el mapa o arrastra el pin. La zona (distrito) se calcula con estas coordenadas.</p>
        </div>
        <div className="grid gap-2">
          <span className="text-sm font-semibold text-text">Foto (opcional)</span>
          <input ref={fileRef} type="file" accept="image/jpeg,image/png,image/webp" className="hidden" onChange={e => void pick(e)} aria-label="Elegir foto del reporte" />
          {preview ? (
            <div className="grid gap-2">
              <button type="button" onClick={() => setViewer(true)} aria-label="Ver la foto elegida en grande" className="relative block overflow-hidden rounded-card border border-border bg-bg">
                <img src={preview} alt="Vista previa de la foto elegida" className="w-full h-40 object-contain" />
                <span className="absolute bottom-2 right-2 inline-flex items-center gap-1 rounded-full bg-card/90 px-2.5 py-1 text-xs font-semibold text-text shadow-card"><Camera size={12} aria-hidden="true" />Ver en grande</span>
              </button>
              <div className="flex gap-2">
                <Button size="sm" variant="secondary" onClick={() => fileRef.current?.click()}><ImagePlus size={14} aria-hidden="true" />Cambiar</Button>
                <Button size="sm" variant="ghost" onClick={clearPhoto}><X size={14} aria-hidden="true" />Quitar</Button>
              </div>
              {meta && <p className="text-xs text-text-soft">{meta.dateTimeOriginal ? `Fecha de toma según la foto: ${meta.dateTimeOriginal}` : 'La foto no trae fecha de toma: quedará «por verificar».'}</p>}
            </div>
          ) : (
            <Button variant="secondary" onClick={() => fileRef.current?.click()} className="justify-self-start"><ImagePlus size={16} aria-hidden="true" />Elegir foto</Button>
          )}
          {photoErr && <p role="alert" className="text-sm rounded-card p-2 bg-high-bg text-high-fg">{photoErr}</p>}
        </div>
        {phase && <p role="status" className="text-sm text-text-soft">{phase}</p>}
        {err && <p role="alert" className="text-sm rounded-card p-3 bg-high-bg text-high-fg">No se creó el reporte: {err}</p>}
      </div>
      {viewer && preview && <PhotoViewer src={preview} alt="Foto elegida para el reporte" onClose={() => setViewer(false)} />}
    </SheetModal>
  );
}

