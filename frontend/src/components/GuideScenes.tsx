import type { HazardId } from '../lib/guide';

/** Ilustraciones propias (no son fotos). Usan los colores del tema. */
const T = { fill: 'var(--color-text)', fontSize: 11, fontFamily: 'var(--font-sans)', fontWeight: 600 } as const;
function Person({ x, y }: { x: number; y: number }) {
  return (
    <g transform={`translate(${x} ${y})`} stroke="var(--color-text)" strokeWidth="2.4" strokeLinecap="round" fill="none">
      <circle cx="0" cy="-16" r="4.5" fill="var(--color-card)" />
      <path d="M0 -11 V4 M0 -7 L-6 0 M0 -7 L6 -2 M0 4 L-5 14 M0 4 L5 14" />
    </g>
  );
}
const Sky = () => <rect width="320" height="170" rx="12" fill="var(--color-primary-soft)" />;
const Arrow = ({ id }: { id: string }) => <defs><marker id={id} markerWidth="8" markerHeight="8" refX="6" refY="4" orient="auto"><path d="M0 0 L8 4 L0 8Z" fill="var(--color-high)" /></marker></defs>;

const Inundacion = () => (<>
  <Sky />
  <path d="M190 150 Q230 70 320 60 V170 H190Z" fill="var(--color-verified-bg)" stroke="var(--color-verified)" strokeWidth="2" />
  <rect x="22" y="78" width="70" height="62" fill="var(--color-card)" stroke="var(--color-text)" strokeWidth="2" />
  <path d="M14 80 L57 48 L100 80Z" fill="var(--color-amber-bg)" stroke="var(--color-text)" strokeWidth="2" />
  <rect x="48" y="104" width="18" height="36" fill="var(--color-primary-soft)" stroke="var(--color-text)" strokeWidth="1.5" />
  <path d="M0 118 q10 -8 20 0 t20 0 t20 0 t20 0 t20 0 t20 0 t20 0 t20 0 t20 0 t20 0 t20 0 t20 0 t20 0 t20 0 t20 0 t20 0 V170 H0Z" fill="var(--color-primary)" opacity="0.45" />
  <path d="M110 112 C140 100 160 92 190 84" fill="none" stroke="var(--color-high)" strokeWidth="3" strokeDasharray="7 5" markerEnd="url(#ai)" />
  <Arrow id="ai" /><Person x={250} y={72} />
  <text x="214" y="48" {...T}>Zona alta</text><text x="22" y="160" {...T}>El agua sube: sal antes</text>
</>);
const Huaico = () => (<>
  <Sky />
  <path d="M0 170 V60 Q80 40 150 90 T320 150 V170Z" fill="var(--color-verified-bg)" stroke="var(--color-verified)" strokeWidth="2" />
  <path d="M118 62 Q132 92 150 118 T196 170 H168 Q150 140 128 120 T104 66Z" fill="var(--color-amber)" opacity="0.8" />
  <circle cx="142" cy="108" r="4" fill="var(--color-text)" opacity="0.6" /><circle cx="166" cy="138" r="5" fill="var(--color-text)" opacity="0.6" /><circle cx="130" cy="86" r="3" fill="var(--color-text)" opacity="0.6" />
  <path d="M232 120 L262 82" fill="none" stroke="var(--color-high)" strokeWidth="3" strokeDasharray="7 5" markerEnd="url(#ah)" />
  <Arrow id="ah" /><Person x={226} y={134} />
  <text x="14" y="30" {...T}>Cauce del huaico</text><text x="196" y="40" {...T}>Sal de lado,</text><text x="196" y="54" {...T}>sube por la ladera</text>
</>);
const Lluvias = () => (<>
  <Sky />
  <path d="M70 52 a18 18 0 0 1 34 -6 a16 16 0 0 1 28 12 a13 13 0 0 1 -4 24 H80 a14 14 0 0 1 -10 -30Z" fill="var(--color-card)" stroke="var(--color-text)" strokeWidth="2" />
  {[84, 100, 116, 132, 92, 108, 124].map((x, i) => <path key={x} d={`M${x} ${92 + (i % 2) * 8} l-4 12`} stroke="var(--color-primary)" strokeWidth="2.4" strokeLinecap="round" />)}
  <rect x="196" y="76" width="82" height="64" fill="var(--color-card)" stroke="var(--color-text)" strokeWidth="2" />
  <path d="M188 78 L237 40 L286 78Z" fill="var(--color-amber-bg)" stroke="var(--color-text)" strokeWidth="2" />
  <rect x="0" y="140" width="320" height="30" fill="var(--color-neutral-bg)" />
  <text x="14" y="130" {...T}>Desagües y techos limpios</text><text x="14" y="164" {...T}>Quédate en lugar alto y seguro</text>
</>);
const Sismo = () => (<>
  <Sky />
  <rect x="0" y="140" width="320" height="30" fill="var(--color-neutral-bg)" />
  <rect x="86" y="96" width="120" height="10" rx="2" fill="var(--color-amber)" stroke="var(--color-text)" strokeWidth="2" />
  <path d="M94 106 V140 M198 106 V140" stroke="var(--color-text)" strokeWidth="4" strokeLinecap="round" />
  <g stroke="var(--color-text)" strokeWidth="2.6" strokeLinecap="round" fill="none">
    <circle cx="146" cy="124" r="5" fill="var(--color-card)" /><path d="M146 129 V138 M146 131 L137 126 M146 131 L156 126 M146 138 L138 140 M146 138 L154 140" /><path d="M135 117 Q146 111 157 117" />
  </g>
  <path d="M232 40 l8 14 -8 4 8 14 M252 46 l8 14 -8 4 8 14" fill="none" stroke="var(--color-high)" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" />
  <text x="86" y="30" {...T}>Agáchate · Cúbrete · Sujétate</text><text x="214" y="160" {...T}>Lejos de ventanas</text>
</>);
const SCENES: Record<HazardId, () => JSX.Element> = { inundacion: Inundacion, huaico: Huaico, lluvias: Lluvias, sismo: Sismo };
export function GuideScene({ hazard, label }: { hazard: HazardId; label: string }) {
  const Scene = SCENES[hazard];
  return <svg viewBox="0 0 320 170" role="img" aria-label={label} className="w-full h-auto rounded-card border border-border"><Scene /></svg>;
}
