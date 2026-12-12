import { useState, useEffect, useRef } from 'react';
import { ArrowLeft, Camera, Image as ImageIcon, MapPin, Waves, TriangleAlert, Mountain, Construction, Send, Check, Loader, Clock, WifiOff, Map as MapIcon, Navigation, CircleAlert, LocateFixed, Flag, ShieldCheck, LogIn, UserRound, Trash2, ImageOff, Info } from 'lucide-react';
import { MapContainer, TileLayer, Marker, Circle, useMapEvents, useMap } from 'react-leaflet';
import L from 'leaflet';
import imageCompression from 'browser-image-compression';
import { Button } from '../components/Button';
import { Card } from '../components/Card';
import { Badge } from '../components/Badge';
import { Modal } from '../components/Modal';
import { ZoneSelect } from '../components/ZoneSelect';
import { LAMBAYEQUE } from '../components/MapView';
import { submitOrQueue, SubmitOutcome } from '../lib/submitReport';
import { readPhotoMeta, DeclaredPhotoMeta } from '../lib/photoMeta';
import { PHOTO_STATUS_LABELS } from '../types';
import { useSession } from '../lib/session';
import { submitRequest, newClientRequestId, WriteError, RequestView, DEPARTAMENTOS } from '../lib/writes';
import { nearestPlace, suggestPlaces } from '../lib/places';
import { navigate } from '../router';
import { distanceMeters } from '../lib/priority';
import { useZones, zoneCenter } from '../lib/zones';
import { ACCOUNTS_ENABLED } from '../config';
import { useMediaQuery } from '../hooks/useApp';
import { rememberSent, secondsUntilNextSend } from '../lib/myReports';
import { focusReport } from '../lib/focus';

/** Pasos visibles: 1 Foto → 2 Detalles → 3 Confirmar. Después viene el envío y el resultado. */
type Step = 1 | 2 | 3;
type Phase = 'form' | 'sending' | 'done';
type Kind = 'flood' | 'blocked' | 'huaico' | 'bridge';
const KINDS: { id: Kind; label: string; Icon: typeof Waves }[] = [
  { id: 'flood', label: 'Calle inundada', Icon: Waves },
  { id: 'blocked', label: 'Vía bloqueada', Icon: TriangleAlert },
  { id: 'huaico', label: 'Huaico', Icon: Mountain },
  { id: 'bridge', label: 'Puente dañado', Icon: Construction },
];
const STEPS: { n: Step; label: string }[] = [{ n: 1, label: 'Foto' }, { n: 2, label: 'Detalles' }, { n: 3, label: 'Confirmar' }];

/** Punto de origen: se redondea en el dispositivo a 3 decimales (~110 m); el GPS exacto nunca sale del teléfono. */
const approx = (v: number) => Math.round(v * 1000) / 1000;
const fmtDist = (m: number) => (m < 1000 ? `${Math.round(m / 10) * 10} m` : `${(m / 1000).toFixed(1).replace('.', ',')} km`);

const originIcon = L.divIcon({ className: '', html: '<div class="trama-marker neutral" role="img" aria-label="Desde donde reportas">A</div>', iconSize: [32, 32], iconAnchor: [16, 16] });
const pinIcon = L.divIcon({ className: '', html: '<div class="trama-marker high" role="img" aria-label="Lugar del incidente">B</div>', iconSize: [32, 32], iconAnchor: [16, 16] });

function Recenter({ to }: { to: [number, number] }) {
  const map = useMap();
  useEffect(() => { map.setView(to, map.getZoom()); }, [to, map]);
  return null;
}
function ClickToMove({ onMove }: { onMove: (p: [number, number]) => void }) {
  useMapEvents({ click: e => onMove([e.latlng.lat, e.latlng.lng]) });
  return null;
}

const ALTA_TYPE: Record<Kind, string> = { flood: 'Inundación', blocked: 'Vía bloqueada', huaico: 'Huaico', bridge: 'Otro' };
const blobToDataUrl = (b: Blob) => new Promise<string>((ok, no) => { const r = new FileReader(); r.onload = () => ok(String(r.result)); r.onerror = () => no(new Error('No se pudo leer la foto.')); r.readAsDataURL(b); });

export default function ReportFlow({ onExit, onOpenMap, onQueued, onLogin }: { onExit: () => void; onOpenMap: () => void; onQueued: () => void; onLogin?: () => void }) {
  const session = useSession();
  const wide = useMediaQuery('(min-width: 1024px)');
  const [publish, setPublish] = useState(true);
  const [departamento, setDepartamento] = useState('Lambayeque');
  const [district, setDistrict] = useState('');
  const [districtEdited, setDistrictEdited] = useState(false);
  const [incident, setIncident] = useState<{ view?: RequestView; error?: string } | null>(null);
  const [step, setStep] = useState<Step>(1);
  const [phase, setPhase] = useState<Phase>('form');
  const [photo, setPhoto] = useState<Blob | null>(null);
  const [photoName, setPhotoName] = useState('foto.jpg');
  const [photoMeta, setPhotoMeta] = useState<DeclaredPhotoMeta | null>(null);
  const [preview, setPreview] = useState<string | null>(null);
  const [preparing, setPreparing] = useState(false);
  const [gps, setGps] = useState<{ acc: number } | null>(null);
  const [origin, setOrigin] = useState<[number, number] | null>(null);
  const [gpsState, setGpsState] = useState<'wait' | 'ok' | 'denied'>('wait');
  const [pin, setPin] = useState<[number, number]>(LAMBAYEQUE);
  const [kind, setKind] = useState<Kind>('flood');
  const [text, setText] = useState('');
  const [danger, setDanger] = useState(false);
  const [outcome, setOutcome] = useState<SubmitOutcome | null>(null);
  const [zoneGo, setZoneGo] = useState('');
  const [choosing, setChoosing] = useState(false);          // ventana «con o sin cuenta»
  const [wentToLogin, setWentToLogin] = useState(false);    // se fue a iniciar sesión sin perder el borrador
  const [cool, setCool] = useState(() => secondsUntilNextSend());
  const zones = useZones();
  const camRef = useRef<HTMLInputElement>(null);
  const galRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!navigator.geolocation) { setGpsState('denied'); return; }
    navigator.geolocation.getCurrentPosition(
      p => { setGps({ acc: Math.round(p.coords.accuracy) }); setOrigin([approx(p.coords.latitude), approx(p.coords.longitude)]); setPin([p.coords.latitude, p.coords.longitude]); setGpsState('ok'); },
      () => setGpsState('denied'),
      { timeout: 8000, enableHighAccuracy: true },
    );
  }, []);
  useEffect(() => () => { if (preview) URL.revokeObjectURL(preview); }, [preview]);
  useEffect(() => {
    if (districtEdited) return;
    const n = nearestPlace(pin[0], pin[1]);
    if (n.km <= 20) { setDistrict(n.place.name); setDepartamento(n.place.departamento); }
  }, [pin, districtEdited]);
  // Freno entre envíos desde este dispositivo (el servidor aplica además su propio tope por hora y por día)
  useEffect(() => {
    if (cool <= 0) return;
    const id = setInterval(() => setCool(secondsUntilNextSend()), 1000);
    return () => clearInterval(id);
  }, [cool]);
  const canPublish = !!session && !!photo && publish;
  const districtOk = district.trim().length >= 2;

  const pick = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const f = e.target.files?.[0];
    e.target.value = '';
    if (!f) return;
    setPreparing(true);
    // 1) Metadatos de la foto ORIGINAL (antes de comprimir)
    const meta = await readPhotoMeta(f);
    // 2) Comprimir. preserveExif conserva el EXIF en JPEG para que el servidor lo revise;
    //    la copia pública que genera el servidor sale sin metadatos.
    let out: Blob = f;
    try {
      out = await imageCompression(f, { maxSizeMB: 0.4, maxWidthOrHeight: 1600, useWebWorker: true, preserveExif: true, fileType: f.type === 'image/png' ? 'image/png' : 'image/jpeg' });
    } catch { /* se usa la original */ }
    setPhoto(out); setPhotoMeta(meta); setPhotoName(f.name.replace(/\.[^.]+$/, '') + (out.type === 'image/png' ? '.png' : '.jpg'));
    setPreview(URL.createObjectURL(out));
    setPreparing(false);
    if (step === 1) setStep(2);
  };
  const removePhoto = () => { setPhoto(null); setPhotoMeta(null); setPreview(null); setPhotoName('foto.jpg'); };

  const submit = async () => {
    setChoosing(false);
    setPhase('sending');
    const label = KINDS.find(k => k.id === kind)!.label;
    const description = `[${label}]${danger ? ' [Hay personas en peligro]' : ''} ${text.trim()}`.trim();
    setIncident(null);
    const sendAlta = async () => {
      if (!canPublish || !photo) return null;
      try {
        const dataUrl = await blobToDataUrl(photo);
        const view = await submitRequest({ clientRequestId: newClientRequestId(), photo: dataUrl, type: 'alta',
          alta: { eventType: ALTA_TYPE[kind], description: description.length >= 10 ? description : `${description} en ${district.trim()}`, departamento, district: district.trim(), lat: pin[0], lng: pin[1] } },
          { clientRequestId: '', uploaded: false }, () => {});
        return { view };
      } catch (e) { return { error: e instanceof WriteError ? e.message : 'No se pudo publicar como incidente verificado.' }; }
    };
    const [r, inc] = await Promise.all([
      submitOrQueue({
        description, latitude: pin[0], longitude: pin[1], photo: photo ?? undefined, photoName, photoMeta: photoMeta ?? undefined,
        ...(origin ? { reporterLatitude: origin[0], reporterLongitude: origin[1], reporterAccuracy: gps?.acc } : {}),
      }),
      sendAlta(),
    ]);
    if (r.kind === 'queued') onQueued();
    // Al instante en el mapa público: se guarda la hora que devolvió el servidor y el pin sale como «Pendiente de confirmar».
    if (r.kind === 'sent' && r.result.createdAt) { rememberSent({ createdAt: r.result.createdAt, lat: pin[0], lng: pin[1] }); setCool(secondsUntilNextSend()); }
    setIncident(inc);
    setOutcome(r);
    if (r.kind === 'error') { setPhase('form'); setStep(3); } else setPhase('done');
  };

  /** «Enviar»: sin sesión, primero se pregunta cómo. Con sesión, se envía directo. */
  const tryEnviar = () => {
    if (cool > 0) return;
    if (!session && ACCOUNTS_ENABLED) { setChoosing(true); return; }
    void submit();
  };
  const goLogin = () => { setChoosing(false); setWentToLogin(true); onLogin?.(); };

  const next = () => {
    if (step === 1) setStep(2);
    else if (step === 2) setStep(3);
  };
  const back = () => { if (step === 1) onExit(); else setStep((step - 1) as Step); };

  // ── Piezas ──────────────────────────────────────────────────────────────
  const header = (
    <header className="sticky top-0 lg:top-[4.1rem] z-nav bg-card border-b border-border">
      <div className="max-w-5xl mx-auto flex items-center gap-2 px-3 py-2">
        <button onClick={phase === 'form' ? back : onExit} aria-label="Volver" className="min-h-touch min-w-touch flex items-center justify-center text-text"><ArrowLeft size={20} /></button>
        <div className="min-w-0 mr-auto">
          <h1 className="text-base font-semibold leading-tight text-text">Reportar incidente</h1>
          <p className="text-xs text-text-soft hidden sm:block">Tu reporte llega a las autoridades y aparece en el mapa como pendiente de confirmar.</p>
        </div>
             </div>
      <ol className="max-w-5xl mx-auto grid grid-cols-3 gap-2 px-3 pb-3" aria-label="Pasos del reporte">
        {STEPS.map(s => {
          const done = phase !== 'form' || s.n < step;
          const on = phase === 'form' && s.n === step;
          return (
            <li key={s.n}>
              <button type="button" disabled={phase !== 'form' || s.n > step} onClick={() => setStep(s.n)} aria-current={on ? 'step' : undefined}
                className={`w-full min-h-touch rounded-card border px-1.5 flex items-center justify-center gap-1.5 text-xs sm:text-sm font-semibold transition-colors duration-fast ${on ? 'bg-primary text-primary-fg border-primary' : done ? 'bg-primary-soft text-primary border-primary' : 'bg-card text-text-soft border-border'}`}>
                <span className={`w-5 h-5 sm:w-6 sm:h-6 rounded-full text-xs flex items-center justify-center shrink-0 ${on ? 'bg-primary-fg text-primary' : done ? 'bg-primary text-primary-fg' : 'bg-bg text-text-soft'}`}>{done && !on ? <Check size={12} aria-hidden="true" /> : s.n}</span>
                <span className="truncate">{s.label}</span>
              </button>
            </li>
          );
        })}
      </ol>
    </header>
  );

  const photoCard = (
    <Card as="section" className="grid gap-3" padding="md">
      <h2 className="text-sm font-semibold text-text flex items-center gap-2"><Camera size={16} className="text-primary" aria-hidden="true" />Foto del incidente</h2>
      <div className="rounded-card overflow-hidden border border-border bg-bg flex items-center justify-center min-h-56 lg:min-h-72">
        {preview
          ? <img src={preview} alt="Vista previa de la foto del reporte" className="w-full max-h-80 object-contain" />
          : <div className="text-center p-6 text-text-soft"><ImageOff size={36} className="mx-auto mb-2" aria-hidden="true" /><p className="text-sm">Muestra la vía y el agua desde un lugar seguro. Evita rostros y placas.</p></div>}
      </div>
      {photoMeta && <p className="text-xs text-text-soft">{photoMeta.dateTimeOriginal ? `Fecha de toma según la foto: ${photoMeta.dateTimeOriginal}` : 'La foto no trae fecha de toma: quedará «por verificar».'}</p>}
      <input ref={camRef} type="file" accept="image/*" capture="environment" className="hidden" onChange={pick} aria-label="Tomar foto" />
      <input ref={galRef} type="file" accept="image/*" className="hidden" onChange={pick} aria-label="Elegir de la galería" />
      <div className="grid grid-cols-2 gap-2">
        <Button fullWidth loading={preparing} onClick={() => camRef.current?.click()}><Camera size={18} aria-hidden="true" />{photo ? 'Otra foto' : 'Tomar foto'}</Button>
        <Button fullWidth variant="secondary" disabled={preparing} onClick={() => galRef.current?.click()}><ImageIcon size={18} aria-hidden="true" />Galería</Button>
      </div>
      {photo && <Button variant="ghost" size="sm" onClick={removePhoto} className="justify-self-start"><Trash2 size={14} aria-hidden="true" />Quitar foto</Button>}
      <div className="flex items-center gap-2 rounded-card px-3 py-2 text-sm border border-border bg-bg" role="status">
        {gpsState === 'ok' ? <MapPin size={16} className="text-verified shrink-0" aria-hidden="true" /> : gpsState === 'wait' ? <Loader size={16} className="animate-spin shrink-0" aria-hidden="true" /> : <Navigation size={16} className="text-amber shrink-0" aria-hidden="true" />}
        <span>{gpsState === 'ok' ? `GPS obtenido · precisión ±${gps?.acc} m` : gpsState === 'wait' ? 'Obteniendo ubicación…' : 'GPS no disponible: marcarás el punto en el mapa'}</span>
      </div>
    </Card>
  );

  const mapCard = (
    <div className="grid gap-3">
      <section aria-labelledby="loc-incidente" className="rounded-card border border-border bg-card p-3 grid gap-2">
        <div className="flex items-start gap-2">
          <span className="mt-0.5 w-6 h-6 shrink-0 rounded-full bg-high text-on-high text-xs font-bold flex items-center justify-center" aria-hidden="true">B</span>
          <div className="min-w-0 flex-1">
            <h3 id="loc-incidente" className="text-sm font-semibold text-text">Lugar del incidente</h3>
            <p className="text-xs text-text-soft">Es lo que verán los demás (aproximado). Arrastra el pin o toca el mapa para corregirlo.</p>
          </div>
          {origin && (
            <button type="button" onClick={() => setPin([origin[0], origin[1]])} className="shrink-0 inline-flex items-center gap-1 text-xs font-semibold text-primary min-h-touch">
              <LocateFixed size={14} aria-hidden="true" />Donde estoy
            </button>
          )}
        </div>
        <details className="rounded-card border border-border bg-bg">
          <summary className="px-3 min-h-touch flex items-center gap-2 text-xs font-semibold text-primary cursor-pointer list-none"><MapPin size={14} aria-hidden="true" />¿Es en otra zona? Elige departamento, provincia y distrito</summary>
          <div className="px-3 pb-3">
            <ZoneSelect value={zoneGo} idPrefix="reporte" anyLabel="Elegir" compact onChange={code => {
              setZoneGo(code);
              const c = zones && code ? zoneCenter(zones, code) : null;
              if (c) setPin(c);
            }} />
            <p className="text-xs text-text-soft mt-2">El mapa se mueve al centro de esa zona; ajusta el pin al lugar exacto. La zona final se calcula con las coordenadas del pin.</p>
          </div>
        </details>
        <div className="rounded-card overflow-hidden border border-border h-56 lg:h-80 isolate">
          <MapContainer center={pin} zoom={16} zoomControl={false} style={{ height: '100%', width: '100%' }}>
            <TileLayer url="https://tile.openstreetmap.org/{z}/{x}/{y}.png" attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>' />
            <Recenter to={pin} />
            <ClickToMove onMove={setPin} />
            <Marker position={pin} icon={pinIcon} draggable eventHandlers={{ dragend: e => { const l = (e.target as L.Marker).getLatLng(); setPin([l.lat, l.lng]); } }} />
            {origin && <Marker position={origin} icon={originIcon} interactive={false} />}
          </MapContainer>
        </div>
      </section>

      <section aria-labelledby="loc-origen" className="rounded-card border border-border bg-card p-3 grid gap-2">
        <div className="flex items-start gap-2">
          <span className="mt-0.5 w-6 h-6 shrink-0 rounded-full bg-neutral text-on-neutral text-xs font-bold flex items-center justify-center" aria-hidden="true">A</span>
          <div className="min-w-0 flex-1">
            <h3 id="loc-origen" className="text-sm font-semibold text-text">Desde dónde reportas</h3>
            {origin ? (
              <p className="text-xs text-text-soft">Punto aproximado (~110 m), solo para las autoridades. No se muestra en el mapa público.</p>
            ) : (
              <p className="text-xs text-text-soft">{gpsState === 'wait' ? 'Obteniendo tu ubicación…' : 'No se pudo obtener tu ubicación. El reporte se enviará solo con el lugar del incidente.'}</p>
            )}
          </div>
        </div>
        {origin && (() => {
          const d = distanceMeters(origin[0], origin[1], pin[0], pin[1]);
          return (
            <p className="flex items-center gap-2 text-xs text-text" role="status">
              <Flag size={14} className="text-text-soft shrink-0" aria-hidden="true" />
              {d < 150 ? 'El incidente está en tu ubicación.' : `El incidente está a ${fmtDist(d)} de donde reportas.`}
              {d > 3000 && <span className="text-amber-fg">¿Seguro que el pin B es correcto?</span>}
            </p>
          );
        })()}
        {origin && (
          <div className="rounded-card overflow-hidden border border-border h-20 isolate" aria-hidden="true">
            <MapContainer center={origin} zoom={15} zoomControl={false} dragging={false} scrollWheelZoom={false} doubleClickZoom={false} touchZoom={false} keyboard={false} style={{ height: '100%', width: '100%' }}>
              <TileLayer url="https://tile.openstreetmap.org/{z}/{x}/{y}.png" attribution="" />
              <Circle center={origin} radius={110} pathOptions={{ className: 'trama-origin-area', dashArray: '4 4' }} />
              <Marker position={origin} icon={originIcon} interactive={false} />
            </MapContainer>
          </div>
        )}
      </section>
    </div>
  );

  const kindPicker = (
    <fieldset>
      <legend className="text-sm font-semibold mb-2 text-text">¿Qué está pasando?</legend>
      <div className="grid grid-cols-2 gap-2">
        {KINDS.map(({ id, label, Icon }) => {
          const on = kind === id;
          return (
            <button key={id} onClick={() => setKind(id)} aria-pressed={on}
              className={`flex items-center gap-2 px-3 rounded-card border text-sm font-medium min-h-12 text-left transition-colors duration-fast ${on ? 'bg-primary text-primary-fg border-primary' : 'bg-card text-text border-border hover:border-primary'}`}>
              <Icon size={16} aria-hidden="true" />{label}
            </button>
          );
        })}
      </div>
    </fieldset>
  );

  const extraFields = (
    <div className="grid gap-4">
      <label className="block">
        <span className="text-sm font-semibold text-text">Descripción opcional</span>
        <textarea value={text} onChange={e => setText(e.target.value)} maxLength={400} rows={3} placeholder="Ej: el agua cubre la mitad de la vía"
          className="w-full mt-1 rounded-card border border-border bg-card text-text p-3 text-sm resize-none" />
      </label>
      <label className="flex items-center gap-3 min-h-touch text-sm cursor-pointer text-text">
        <input type="checkbox" checked={danger} onChange={e => setDanger(e.target.checked)} className="w-5 h-5 accent-[var(--color-high)]" />
        Hay personas en peligro
      </label>
      {danger && <p className="text-xs rounded-card p-2 bg-high-bg text-high-fg">Si hay riesgo para la vida, llama también a emergencias (105 / 116). Trama no reemplaza esa llamada.</p>}
      <section className="rounded-card border border-border bg-card p-3 grid gap-2" aria-labelledby="pub-incidente">
        <h3 id="pub-incidente" className="flex items-center gap-2 text-sm font-semibold text-text"><ShieldCheck size={16} className="text-primary" aria-hidden="true" />Publicar en el mapa como incidente verificado</h3>
        {!session ? (
          <>
            <p className="text-xs text-text-soft">Tu reporte llega a las autoridades de todos modos. Con una cuenta, además se publica en el mapa tras verificar la foto con IA.</p>
            {onLogin && <button type="button" onClick={() => { setWentToLogin(true); onLogin(); }} className="inline-flex items-center gap-1.5 text-sm font-semibold text-primary min-h-touch w-fit"><LogIn size={14} aria-hidden="true" />Iniciar sesión</button>}
          </>
        ) : !photo ? (
          <p className="text-xs text-text-soft">Para publicarlo en el mapa necesitas una foto (cámara o galería). <button type="button" onClick={() => setStep(1)} className="font-semibold text-primary underline">Agregar foto</button></p>
        ) : (
          <>
            <label className="flex items-center gap-3 min-h-touch text-sm cursor-pointer text-text">
              <input type="checkbox" checked={publish} onChange={e => setPublish(e.target.checked)} className="w-5 h-5 accent-[var(--color-primary)]" />
              Sí, publicarlo además del reporte
            </label>
            {publish && (
              <div className="grid grid-cols-2 gap-2 animate-fade-in">
                <label className="block text-xs font-semibold text-text">Departamento
                  <select value={departamento} onChange={e => { setDepartamento(e.target.value); setDistrictEdited(true); }} className="w-full mt-1 rounded-card border border-border bg-card text-text px-2 min-h-12 text-sm">
                    {DEPARTAMENTOS.map(d => <option key={d} value={d}>{d}</option>)}
                  </select>
                </label>
                <label className="block text-xs font-semibold text-text">Distrito
                  <input value={district} onChange={e => { setDistrict(e.target.value); setDistrictEdited(true); }} list="distritos-sugeridos" placeholder="Ej: Tumán" className="w-full mt-1 rounded-card border border-border bg-card text-text px-3 min-h-12 text-sm" />
                  <datalist id="distritos-sugeridos">{suggestPlaces(district, 8).map(pl => <option key={pl.id} value={pl.name} />)}</datalist>
                </label>
                {!districtOk && <p className="col-span-2 text-xs text-amber-fg">Escribe el distrito para poder publicarlo.</p>}
              </div>
            )}
          </>
        )}
      </section>
    </div>
  );

  const kindLabel = KINDS.find(k => k.id === kind)!.label;
  const placeName = (() => { const n = nearestPlace(pin[0], pin[1]); return n.km <= 20 ? `${n.place.name}, ${n.place.departamento}` : `${pin[0].toFixed(3)}, ${pin[1].toFixed(3)}`; })();
  const confirmStep = (
    <div className="grid gap-4">
      <Card as="section" accent="primary">
        <h2 className="text-sm font-semibold text-text mb-2">Revisa tu reporte</h2>
        <div className="flex gap-3">
          {preview ? <img src={preview} alt="Tu foto" className="w-24 h-24 rounded-card object-cover shrink-0 border border-border" />
            : <span className="w-24 h-24 rounded-card shrink-0 border border-dashed border-border bg-bg text-text-soft flex flex-col items-center justify-center text-xs gap-1"><ImageOff size={18} aria-hidden="true" />Sin imagen</span>}
          <dl className="grid gap-1 text-sm min-w-0">
            <div><dt className="text-xs text-text-soft">Qué pasa</dt><dd className="font-semibold text-text">{kindLabel}{danger ? ' · hay personas en peligro' : ''}</dd></div>
            <div><dt className="text-xs text-text-soft">Dónde (aproximado)</dt><dd className="text-text truncate">{placeName}</dd></div>
            {text.trim() && <div><dt className="text-xs text-text-soft">Descripción</dt><dd className="text-text line-clamp-3">{text.trim()}</dd></div>}
          </dl>
        </div>
        <p className="text-xs text-text-soft mt-3 flex gap-1.5"><Info size={14} className="shrink-0 mt-0.5" aria-hidden="true" /><span>Aparecerá en el mapa de todos como <strong className="text-text">Pendiente de confirmar</strong>, con ubicación aproximada y sin tu nombre. La foto solo se muestra si pasa la revisión automática.</span></p>
        {canPublish && <p className="text-xs text-text-soft mt-1">Además se publicará como incidente verificado en {district || departamento}.</p>}
      </Card>
      {session ? (
        <p className="text-xs rounded-card p-3 bg-verified-bg text-verified-fg flex gap-2"><UserRound size={14} className="shrink-0 mt-0.5" aria-hidden="true" />Enviarás con tu cuenta: podrás ver el estado y cuándo lo vio una autoridad en Perfil › Mis reportes.{wentToLogin ? ' Tu foto, tu texto y tu ubicación siguen aquí.' : ''}</p>
      ) : ACCOUNTS_ENABLED && (
        <p className="text-xs rounded-card p-3 bg-amber-bg text-amber-fg flex gap-2"><Info size={14} className="shrink-0 mt-0.5" aria-hidden="true" />Sin cuenta puedes reportar, pero no podrás ver el historial ni saber cuándo lo vio una autoridad.</p>
      )}
      {outcome?.kind === 'error' && (
        <p role="alert" className="flex gap-2 text-sm rounded-card p-3 bg-high-bg text-high-fg border border-high">
          <CircleAlert size={16} className="shrink-0 mt-0.5" aria-hidden="true" />
          <span>No se envió: {outcome.message}{outcome.status && outcome.status !== 429 ? ` (código ${outcome.status})` : ''}. {outcome.status === 429 ? '' : 'Revisa los datos e inténtalo otra vez.'}</span>
        </p>
      )}
      {cool > 0 && <p role="status" className="text-xs text-text-soft">Acabas de enviar un reporte. Podrás enviar otro en {cool} s.</p>}
    </div>
  );

  const primaryAction = step === 3
    ? <Button size="lg" fullWidth onClick={tryEnviar} disabled={cool > 0 || (canPublish && !districtOk)}><Send size={18} aria-hidden="true" />{canPublish ? 'Enviar reporte y publicar' : 'Enviar reporte'}</Button>
    : <Button size="lg" fullWidth onClick={next}>{step === 1 && !photo ? 'Continuar sin foto' : 'Continuar'}</Button>;
  const actions = (
    <div className="fixed inset-x-0 bottom-0 z-nav bg-card border-t border-border p-3 pb-[calc(0.75rem+env(safe-area-inset-bottom))] lg:sticky lg:bottom-3 lg:z-10 lg:border lg:rounded-card lg:shadow-card lg:p-2">
      <div className="max-w-5xl mx-auto flex gap-2 lg:max-w-none">
        {step > 1 && <Button size="lg" variant="secondary" onClick={back} className="shrink-0"><ArrowLeft size={18} aria-hidden="true" />Atrás</Button>}
        <div className="flex-1 min-w-0">{primaryAction}</div>
      </div>
    </div>
  );

  // ── Envío y resultado ────────────────────────────────────────────────────
  const shell = 'min-h-[100dvh] flex flex-col bg-bg text-text';
  if (phase === 'sending') return (
    <div className={shell}>
      {header}
      <main className="flex-1 w-full max-w-lg mx-auto px-4 py-8 flex flex-col items-center gap-5">
        <div className="w-20 h-20 rounded-full flex items-center justify-center bg-primary-soft"><Waves size={36} className="text-primary" aria-hidden="true" /></div>
        <div className="text-center">
          <h2 className="text-xl font-bold">Enviando tu reporte</h2>
          <p className="text-sm mt-1 text-text-soft">Puedes volver al mapa mientras terminamos.</p>
        </div>
        <ul className="w-full grid gap-2" role="status" aria-live="polite">
          {[
            { t: photo ? 'Foto preparada (metadatos leídos antes de comprimir)' : 'Sin foto', s: 'done' },
            { t: 'Guardando el reporte', s: 'doing' },
            { t: photo ? 'Revisión de la foto en el servidor' : 'Revisión de la foto: no aplica', s: 'wait' },
            { t: 'Evaluación automática por reglas', s: 'wait' },
          ].map((x, i) => (
            <li key={i}><Card padding="sm" className="flex items-center gap-3 text-sm">
              {x.s === 'done' ? <Check size={16} className="text-verified" aria-hidden="true" /> : x.s === 'doing' ? <Loader size={16} className="animate-spin" aria-hidden="true" /> : <Clock size={16} className="text-text-soft" aria-hidden="true" />}
              {x.t}
            </Card></li>
          ))}
        </ul>
        <Button size="lg" fullWidth variant="secondary" onClick={onOpenMap}><MapIcon size={18} aria-hidden="true" />Volver al mapa</Button>
      </main>
    </div>
  );

  if (phase === 'done') {
    const queued = outcome?.kind === 'queued';
    const sent = outcome?.kind === 'sent' ? outcome.result : null;
    const ph = sent?.photo ?? null;
    const seeOnMap = () => { if (sent?.createdAt) focusReport({ createdAt: sent.createdAt, lat: pin[0], lng: pin[1] }); onOpenMap(); };
    return (
      <div className={shell}>
        {header}
        <main className="flex-1 w-full max-w-lg mx-auto px-4 py-8 flex flex-col items-center gap-4">
          <div className={`w-20 h-20 rounded-full flex items-center justify-center ${queued ? 'bg-amber-bg' : 'bg-verified-bg'}`}>
            {queued ? <WifiOff size={36} className="text-amber" aria-hidden="true" /> : <Check size={36} className="text-verified" aria-hidden="true" />}
          </div>
          <h2 className="text-2xl font-bold text-center">{queued ? 'Sin conexión: guardado en tu dispositivo' : 'Reporte recibido'}</h2>
          <p className="text-sm text-center text-text-soft">
            {queued && outcome?.kind === 'queued'
              ? `No hubo respuesta del servidor (${outcome.reason}). Lo reintentaremos solo, hasta 5 veces. Puedes verlo o descartarlo en Perfil › Pendientes.`
              : 'Ya está en el mapa como «Pendiente de confirmar», con ubicación aproximada. Cuando una autoridad lo confirme, el pin cambia solo.'}
          </p>
          {sent && (
            <Card className="w-full text-sm" accent="primary">
              <p className="flex items-center gap-2 font-semibold text-text"><MapPin size={16} className="text-primary" aria-hidden="true" />
                {sent.zone ? `Zona: ${sent.zone.distrito}, ${sent.zone.provincia}, ${sent.zone.departamento}` : 'Sin zona: el pin no cae en ningún distrito del Perú'}
              </p>
              <p className="text-xs text-text-soft mt-1">Estimada por las coordenadas. Las autoridades ven el reporte al instante.{session ? ' Tu cuenta queda asociada solo para que veas tu historial y puedas eliminarla después; no se muestra a nadie.' : ' Enviaste sin cuenta: no podrás ver el historial de este reporte.'}</p>
            </Card>
          )}
          {incident && (
            <Card className="w-full text-sm" accent={incident.view?.status === 'approved' ? 'verified' : 'amber'}>
              <p className="font-semibold text-text flex items-center gap-1.5"><ShieldCheck size={14} aria-hidden="true" />Publicación en el mapa</p>
              <p className="text-text-soft mt-1">
                {incident.error ?? (incident.view?.stillProcessing ? 'Sigue en verificación. Revisa “Mis solicitudes” en un momento.' : incident.view?.resultMessage ?? (incident.view?.status === 'approved' ? 'Publicado en el mapa.' : 'La verificación no aprobó la publicación.'))}
              </p>
              {incident.view?.status === 'approved' && incident.view.result?.incidentId && (
                <button onClick={() => navigate(`/incidentes/${encodeURIComponent(incident.view!.result!.incidentId)}`)} className="mt-1 text-sm font-semibold text-primary min-h-touch">Ver el incidente</button>
              )}
            </Card>
          )}
          {ph && (
            <Card className="w-full text-sm">
              <div className="flex items-center gap-2 mb-1">
                <Badge variant={ph.status === 'sin_alertas' ? 'verified' : ph.status === 'rechazada' ? 'high' : 'amber'}>{PHOTO_STATUS_LABELS[ph.status]}</Badge>
              </div>
              <p className="text-text-soft">{ph.message}</p>
              <p className="text-xs text-text-soft mt-1">{ph.status === 'sin_alertas' ? 'La foto se mostrará en el mapa (sin metadatos).' : 'La foto no se mostrará en el mapa público.'}</p>
            </Card>
          )}
          <div className="w-full grid gap-2 mt-2">
            <Button size="lg" fullWidth onClick={seeOnMap}><MapIcon size={18} aria-hidden="true" />{sent?.createdAt ? 'Ver mi reporte en el mapa' : 'Ver el mapa'}</Button>
            {sent && session && <Button size="lg" fullWidth variant="secondary" onClick={() => navigate('/perfil')}><UserRound size={18} aria-hidden="true" />Ver en Mis reportes</Button>}
            <Button size="lg" fullWidth variant="secondary" onClick={() => { setStep(1); setPhase('form'); removePhoto(); setText(''); setDanger(false); setOutcome(null); setIncident(null); setDistrictEdited(false); setCool(secondsUntilNextSend()); }}>Reportar otro incidente</Button>
          </div>
        </main>
      </div>
    );
  }

  // ── Formulario (pasos 1–3) ───────────────────────────────────────────────
  return (
    <div className={shell}>
      {header}
      <main className="flex-1 w-full max-w-5xl mx-auto px-3 md:px-4 py-4 pb-32 lg:pb-8">
        {wide ? (
          <div className="grid grid-cols-2 gap-6 items-start">
            <div className="grid gap-4 min-w-0">
              {photoCard}
              {step === 2 && <>{kindPicker}{extraFields}</>}
              {step === 3 && confirmStep}
              {actions}
            </div>
            <div className="min-w-0 sticky top-48">{mapCard}</div>
          </div>
        ) : (
          <div className="grid gap-4">
            {step === 1 && photoCard}
            {step === 2 && <>{kindPicker}{mapCard}{extraFields}</>}
            {step === 3 && confirmStep}
            {actions}
          </div>
        )}
      </main>

      {choosing && (
        <Modal title="¿Cómo quieres enviar tu reporte?" onClose={() => setChoosing(false)}
          footer={<div className="grid gap-2 w-full">
            <Button size="lg" fullWidth variant="secondary" onClick={() => void submit()}><UserRound size={18} aria-hidden="true" />Enviar como ciudadano (sin cuenta)</Button>
            <Button size="lg" fullWidth onClick={goLogin}><LogIn size={18} aria-hidden="true" />Iniciar sesión / Registrarme</Button>
          </div>}>
          <p className="text-sm text-text">Tu foto, tu texto y tu ubicación se conservan en cualquiera de los dos caminos.</p>
          <ul className="grid gap-2 mt-3 text-sm text-text-soft">
            <li className="flex gap-2"><Info size={14} className="shrink-0 mt-1" aria-hidden="true" /><span><strong className="text-text">Sin cuenta:</strong> el reporte llega igual, pero no podrás ver tu historial ni cuándo lo vio una autoridad.</span></li>
            <li className="flex gap-2"><Info size={14} className="shrink-0 mt-1" aria-hidden="true" /><span><strong className="text-text">Con cuenta:</strong> verás el estado de cada reporte en Perfil › Mis reportes, y puedes publicarlo como incidente verificado.</span></li>
          </ul>
        </Modal>
      )}
    </div>
  );
}
