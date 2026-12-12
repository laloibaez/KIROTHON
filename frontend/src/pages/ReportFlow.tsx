import { useState, useEffect, useRef } from 'react';
import { ArrowLeft, Camera, Image as ImageIcon, MapPin, Waves, TriangleAlert, Mountain, Construction, Send, Check, Loader, Clock, WifiOff, Map as MapIcon, Navigation, CircleAlert, LocateFixed, Flag } from 'lucide-react';
import { MapContainer, TileLayer, Marker, Circle, useMapEvents, useMap } from 'react-leaflet';
import L from 'leaflet';
import imageCompression from 'browser-image-compression';
import { Button } from '../components/Button';
import { Card } from '../components/Card';
import { Badge } from '../components/Badge';
import { LAMBAYEQUE } from '../components/MapView';
import { submitOrQueue, SubmitOutcome } from '../lib/submitReport';
import { readPhotoMeta, DeclaredPhotoMeta } from '../lib/photoMeta';
import { PHOTO_STATUS_LABELS } from '../types';
import { useSession } from '../lib/session';
import { submitRequest, newClientRequestId, WriteError, RequestView, DEPARTAMENTOS } from '../lib/writes';
import { nearestPlace, suggestPlaces } from '../lib/places';
import { navigate } from '../router';
import { ShieldCheck, LogIn } from 'lucide-react';
import { distanceMeters } from '../lib/priority';
import { ZoneSelect } from '../components/ZoneSelect';
import { useZones, zoneCenter } from '../lib/zones';

type Step = 1 | 2 | 3 | 4;
type Kind = 'flood' | 'blocked' | 'huaico' | 'bridge';
const KINDS: { id: Kind; label: string; Icon: typeof Waves }[] = [
  { id: 'flood', label: 'Calle inundada', Icon: Waves },
  { id: 'blocked', label: 'Vía bloqueada', Icon: TriangleAlert },
  { id: 'huaico', label: 'Huaico', Icon: Mountain },
  { id: 'bridge', label: 'Puente dañado', Icon: Construction },
];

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
  const [publish, setPublish] = useState(true);
  const [departamento, setDepartamento] = useState('Lambayeque');
  const [district, setDistrict] = useState('');
  const [districtEdited, setDistrictEdited] = useState(false);
  const [incident, setIncident] = useState<{ view?: RequestView; error?: string } | null>(null);
  const [step, setStep] = useState<Step>(1);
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
  const canPublish = !!session && !!photo && publish;
  const districtOk = district.trim().length >= 2;

  const pick = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const f = e.target.files?.[0];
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
    setStep(2);
  };

  const submit = async () => {
    setStep(3);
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
    setIncident(inc);
    setOutcome(r);
    setStep(r.kind === 'error' ? 2 : 4);
  };

  const Header = ({ title, sub, back }: { title: string; sub: string; back: () => void }) => (
    <header className="flex items-center gap-2 px-3 py-3">
      <button onClick={back} aria-label="Volver" className="min-h-touch min-w-touch flex items-center justify-center text-text"><ArrowLeft size={20} /></button>
      <div>
        <h1 className="text-base font-semibold leading-tight text-text">{title}</h1>
        <p className="text-xs tracking-wide uppercase text-text-soft">{sub}</p>
      </div>
    </header>
  );
  const shell = 'min-h-[100dvh] max-w-lg mx-auto w-full flex flex-col text-text';

  if (step === 1) return (
    <div className={shell}>
      <Header title="Reportar incidente" sub="Paso 1 de 3 · Foto" back={onExit} />
      <div className="px-4 flex-1 flex flex-col gap-4 pb-8">
        <div className="rounded-card flex flex-col items-center justify-center text-center p-6 border border-border bg-card min-h-64">
          <Camera size={40} className="text-primary" aria-hidden="true" />
          <p className="text-sm mt-3">Muestra la vía y el agua desde un lugar seguro. Evita rostros y placas.</p>
        </div>
        <div className="flex items-center gap-2 rounded-card px-3 py-2 text-sm border border-border bg-card" role="status">
          {gpsState === 'ok' ? <MapPin size={16} className="text-verified" aria-hidden="true" /> : gpsState === 'wait' ? <Loader size={16} className="animate-spin" aria-hidden="true" /> : <Navigation size={16} className="text-amber" aria-hidden="true" />}
          <span>{gpsState === 'ok' ? `GPS obtenido · precisión ±${gps?.acc} m` : gpsState === 'wait' ? 'Obteniendo ubicación…' : 'GPS no disponible: marcarás el punto en el mapa'}</span>
        </div>
        <input ref={camRef} type="file" accept="image/*" capture="environment" className="hidden" onChange={pick} aria-label="Tomar foto" />
        <input ref={galRef} type="file" accept="image/*" className="hidden" onChange={pick} aria-label="Elegir de la galería" />
        <Button size="lg" fullWidth loading={preparing} onClick={() => camRef.current?.click()}><Camera size={18} aria-hidden="true" />Tomar foto</Button>
        <Button size="lg" fullWidth variant="secondary" disabled={preparing} onClick={() => galRef.current?.click()}><ImageIcon size={18} aria-hidden="true" />Galería</Button>
        <button onClick={() => setStep(2)} className="text-sm min-h-touch text-text-soft">Continuar sin foto</button>
      </div>
    </div>
  );

  if (step === 2) return (
    <div className={shell}>
      <Header title="Reportar incidente" sub="Paso 2 de 3 · Tipo, lugar y descripción" back={() => setStep(1)} />
      <div className="px-4 flex-1 flex flex-col gap-4 pb-8">
        {outcome?.kind === 'error' && (
          <p role="alert" className="flex gap-2 text-sm rounded-card p-3 bg-high-bg text-high-fg border border-high">
            <CircleAlert size={16} className="shrink-0 mt-0.5" aria-hidden="true" />
            <span>No se envió: {outcome.message}{outcome.status ? ` (código ${outcome.status})` : ''}. Revisa los datos e inténtalo otra vez.</span>
          </p>
        )}
        {preview && <img src={preview} alt="Foto del reporte" className="w-full h-32 object-cover rounded-card" />}
        {photoMeta && (
          <p className="text-xs text-text-soft">
            {photoMeta.dateTimeOriginal ? `Fecha de toma según la foto: ${photoMeta.dateTimeOriginal}` : 'La foto no trae fecha de toma: quedará “por verificar”.'}
          </p>
        )}
        <fieldset>
          <legend className="text-sm font-semibold mb-2">¿Qué está pasando?</legend>
          <div className="grid grid-cols-2 gap-2">
            {KINDS.map(({ id, label, Icon }) => {
              const on = kind === id;
              return (
                <button key={id} onClick={() => setKind(id)} aria-pressed={on}
                  className={`flex items-center gap-2 px-3 rounded-card border text-sm font-medium min-h-12 text-left transition-colors duration-fast ${on ? 'bg-primary text-primary-fg border-primary' : 'bg-card text-text border-border'}`}>
                  <Icon size={16} aria-hidden="true" />{label}
                </button>
              );
            })}
          </div>
        </fieldset>
        <section aria-labelledby="loc-incidente" className="rounded-card border border-border bg-card p-3 grid gap-2 animate-fade-in">
          <div className="flex items-start gap-2">
            <span className="mt-0.5 w-6 h-6 shrink-0 rounded-full bg-high text-on-high text-xs font-bold flex items-center justify-center" aria-hidden="true">B</span>
            <div className="min-w-0 flex-1">
              <h3 id="loc-incidente" className="text-sm font-semibold text-text">Lugar del incidente</h3>
              <p className="text-xs text-text-soft">Es lo que verán los demás. Arrastra el pin o toca el mapa para corregirlo.</p>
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
          <div className="rounded-card overflow-hidden border border-border h-44">
            <MapContainer center={pin} zoom={16} zoomControl={false} style={{ height: '100%', width: '100%' }}>
              <TileLayer url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png" attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>' />
              <Recenter to={pin} />
              <ClickToMove onMove={setPin} />
              <Marker position={pin} icon={pinIcon} draggable eventHandlers={{ dragend: e => { const l = (e.target as L.Marker).getLatLng(); setPin([l.lat, l.lng]); } }} />
              {origin && <Marker position={origin} icon={originIcon} interactive={false} />}
            </MapContainer>
          </div>
        </section>

        <section aria-labelledby="loc-origen" className="rounded-card border border-border bg-card p-3 grid gap-2 animate-fade-in">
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
          {origin && (
            <>
              <div className="rounded-card overflow-hidden border border-border h-24" aria-hidden="true">
                <MapContainer center={origin} zoom={15} zoomControl={false} dragging={false} scrollWheelZoom={false} doubleClickZoom={false} touchZoom={false} keyboard={false} style={{ height: '100%', width: '100%' }}>
                  <TileLayer url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png" attribution="" />
                  <Circle center={origin} radius={110} pathOptions={{ color: '#6B7280', fillOpacity: 0.15, dashArray: '4 4' }} />
                  <Marker position={origin} icon={originIcon} interactive={false} />
                </MapContainer>
              </div>
              {(() => {
                const d = distanceMeters(origin[0], origin[1], pin[0], pin[1]);
                return (
                  <p className="flex items-center gap-2 text-xs text-text" role="status">
                    <Flag size={14} className="text-text-soft shrink-0" aria-hidden="true" />
                    {d < 150 ? 'El incidente está en tu ubicación.' : `El incidente está a ${fmtDist(d)} de donde reportas.`}
                    {d > 3000 && <span className="text-amber-fg">¿Seguro que el pin B es correcto?</span>}
                  </p>
                );
              })()}
            </>
          )}
        </section>
        <label className="block">
          <span className="text-sm font-semibold">Descripción opcional</span>
          <textarea value={text} onChange={e => setText(e.target.value)} maxLength={400} rows={3} placeholder="Ej: el agua cubre la mitad de la vía"
            className="w-full mt-1 rounded-card border border-border bg-card text-text p-3 text-sm resize-none" />
        </label>
        <label className="flex items-center gap-3 min-h-touch text-sm cursor-pointer">
          <input type="checkbox" checked={danger} onChange={e => setDanger(e.target.checked)} className="w-5 h-5 accent-[var(--color-high)]" />
          Hay personas en peligro
        </label>
        {danger && <p className="text-xs rounded-card p-2 bg-high-bg text-high-fg">Si hay riesgo para la vida, llama también a emergencias (105 / 116). Trama no reemplaza esa llamada.</p>}
        <section className="rounded-card border border-border bg-card p-3 grid gap-2" aria-labelledby="pub-incidente">
          <h3 id="pub-incidente" className="flex items-center gap-2 text-sm font-semibold text-text"><ShieldCheck size={16} className="text-primary" aria-hidden="true" />Publicar en el mapa como incidente verificado</h3>
          {!session ? (
            <>
              <p className="text-xs text-text-soft">Tu reporte llega a las autoridades de todos modos. Con una cuenta, además se publica en el mapa tras verificar la foto con IA.</p>
              {onLogin && <button type="button" onClick={onLogin} className="inline-flex items-center gap-1.5 text-sm font-semibold text-primary min-h-touch w-fit"><LogIn size={14} aria-hidden="true" />Iniciar sesión</button>}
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
        <Button size="lg" fullWidth onClick={submit} disabled={canPublish && !districtOk}><Send size={18} aria-hidden="true" />{canPublish ? 'Enviar reporte y publicar' : 'Enviar y analizar'}</Button>
        <p className="text-xs text-center text-text-soft">No publiques datos personales ni rostros. El aporte queda sujeto a análisis.</p>
      </div>
    </div>
  );

  if (step === 3) return (
    <div className={shell}>
      <Header title="Reportar incidente" sub="Paso 3 de 3 · Envío" back={onExit} />
      <div className="px-4 flex-1 flex flex-col items-center gap-5 pb-8">
        <div className="w-20 h-20 rounded-full flex items-center justify-center mt-4 bg-primary-soft"><Waves size={36} className="text-primary" aria-hidden="true" /></div>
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
        <Button size="lg" fullWidth variant="secondary" onClick={onOpenMap} className="mt-auto"><MapIcon size={18} aria-hidden="true" />Volver al mapa</Button>
      </div>
    </div>
  );

  const queued = outcome?.kind === 'queued';
  const ph = outcome?.kind === 'sent' ? outcome.result.photo : null;
  return (
    <div className={shell}>
      <Header title="Resultado" sub="Reporte" back={onExit} />
      <div className="px-4 flex-1 flex flex-col items-center gap-4 pb-8">
        <div className={`w-20 h-20 rounded-full flex items-center justify-center mt-4 ${queued ? 'bg-amber-bg' : 'bg-verified-bg'}`}>
          {queued ? <WifiOff size={36} className="text-amber" aria-hidden="true" /> : <Check size={36} className="text-verified" aria-hidden="true" />}
        </div>
        <h2 className="text-2xl font-bold text-center">{queued ? 'Sin conexión: guardado en tu dispositivo' : 'Reporte recibido'}</h2>
        <p className="text-sm text-center text-text-soft">
          {queued
            ? `No hubo respuesta del servidor (${outcome.reason}). Lo reintentaremos solo, hasta 5 veces. Puedes verlo o descartarlo en Perfil › Pendientes.`
            : 'Tu reporte ya está en el sistema. Aparecerá en el mapa como pendiente de corroborar, con ubicación aproximada.'}
        </p>
        {outcome?.kind === 'sent' && (
          <Card className="w-full text-sm" accent="primary">
            <p className="flex items-center gap-2 font-semibold text-text"><MapPin size={16} className="text-primary" aria-hidden="true" />
              {outcome.result.zone ? `Zona: ${outcome.result.zone.distrito}, ${outcome.result.zone.provincia}, ${outcome.result.zone.departamento}` : 'Sin zona: el pin no cae en ningún distrito del Perú'}
            </p>
            <p className="text-xs text-text-soft mt-1">Estimada por las coordenadas. Las autoridades ven el reporte al instante.{session ? ' Tu cuenta queda asociada solo para que puedas eliminarla después; no se muestra a nadie.' : ''}</p>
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
          </Card>
        )}
        <Button size="lg" fullWidth onClick={onOpenMap} className="mt-auto"><MapIcon size={18} aria-hidden="true" />Ver el mapa</Button>
        <Button size="lg" fullWidth variant="secondary" onClick={() => { setStep(1); setPhoto(null); setPhotoMeta(null); setPreview(null); setText(''); setDanger(false); setOutcome(null); setIncident(null); setDistrictEdited(false); }}>Reportar otro incidente</Button>
      </div>
    </div>
  );
}
