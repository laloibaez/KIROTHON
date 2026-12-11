import { useState } from 'react';

// ─── Colores de marca ─────────────────────────────────────────────────────────
const C = {
  bg: '#F5F7F3',
  ink: '#102F42',
  green: '#00685F',
  greenHover: '#00534C',
  greenLight: '#E6F2F1',
  greenBorder: '#B2D8D5',
  muted: '#5A7384',
  border: '#D6DDE2',
  white: '#FFFFFF',
};

interface Props {
  onOpenMap: () => void;      // «Explorar el mapa» → nacional (marcadores Lambayeque visibles)
  onOpenMonitor: () => void;
}

// ─── Modal de perfil ──────────────────────────────────────────────────────────
function ProfileModal({ onClose }: { onClose: () => void }) {
  return (
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/40 p-4">
      <div
        className="rounded-2xl shadow-2xl w-full max-w-sm overflow-hidden"
        style={{ background: C.white }}
      >
        <div className="flex justify-center pt-3 pb-1 sm:hidden">
          <div className="w-10 h-1 rounded-full bg-gray-200" />
        </div>
        <div className="p-6">
          <div className="flex items-center justify-between mb-5">
            <h2 className="text-base font-semibold" style={{ color: C.ink }}>Perfil</h2>
            <button
              onClick={onClose}
              className="p-1.5 rounded-lg hover:bg-gray-100 transition-colors focus:outline-none focus:ring-2"
              style={{ color: C.muted }}
              aria-label="Cerrar"
            >
              <svg width="18" height="18" fill="none" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" d="M6 18L18 6M6 6l12 12" />
              </svg>
            </button>
          </div>
          <div className="flex flex-col items-center mb-6">
            <div
              className="w-16 h-16 rounded-full flex items-center justify-center mb-3"
              style={{ background: C.greenLight }}
            >
              <svg width="30" height="30" fill="none" stroke={C.green} strokeWidth="1.5" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" d="M16 7a4 4 0 11-8 0 4 4 0 018 0zM12 14a7 7 0 00-7 7h14a7 7 0 00-7-7z" />
              </svg>
            </div>
            <p className="text-sm text-center leading-snug" style={{ color: C.muted }}>
              Inicia sesión para enviar reportes<br />y agregar observaciones.
            </p>
          </div>
          <div className="space-y-3 mb-4">
            <input
              disabled
              placeholder="Correo electrónico"
              className="w-full border rounded-xl px-4 py-3 text-sm placeholder-gray-300 bg-gray-50"
              style={{ borderColor: C.border, color: C.muted }}
            />
            <input
              disabled
              type="password"
              placeholder="Contraseña"
              className="w-full border rounded-xl px-4 py-3 text-sm placeholder-gray-300 bg-gray-50"
              style={{ borderColor: C.border, color: C.muted }}
            />
          </div>
          <button
            disabled
            className="w-full text-white font-semibold py-3 rounded-xl opacity-40 cursor-not-allowed text-sm"
            style={{ background: C.green }}
          >
            Iniciar sesión
          </button>
          <p className="text-xs text-center mt-3" style={{ color: C.muted }}>
            Autenticación disponible próximamente
          </p>
          <button
            onClick={onClose}
            className="mt-4 w-full text-sm font-medium py-2 transition-colors focus:outline-none"
            style={{ color: C.muted }}
          >
            Cerrar
          </button>
        </div>
      </div>
    </div>
  );
}

// ─── Imagen de portada (costa) ────────────────────────────────────────────────
// Carga trama-costa-portada.jpg si existe; fallback a SVG ilustrativo.
function CostaImage({ className = '', heightPx }: { className?: string; heightPx?: number }) {
  const [imgError, setImgError] = useState(false);
  const style: React.CSSProperties = heightPx ? { height: heightPx } : {};

  if (!imgError) {
    return (
      <div
        className={`relative overflow-hidden rounded-2xl ${className}`}
        style={{ background: '#D4E8F0', ...style }}
      >
        <img
          src="/brand/trama-costa-portada.jpg"
          alt="Costa peruana"
          className="w-full h-full object-cover object-center"
          onError={() => setImgError(true)}
        />
        <div
          className="absolute bottom-3 left-3 rounded-full px-3 py-1 text-xs font-medium"
          style={{ background: 'rgba(16,47,66,0.72)', color: '#fff', backdropFilter: 'blur(4px)' }}
        >
          Costa peruana · Imagen ilustrativa
        </div>
      </div>
    );
  }

  return (
    <div className={`relative overflow-hidden rounded-2xl ${className}`} style={style}>
      <svg
        viewBox="0 0 698 532"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        className="w-full h-full"
        preserveAspectRatio="xMidYMid slice"
        role="img"
        aria-label="Costa peruana · Imagen ilustrativa"
      >
        <defs>
          <linearGradient id="gsky" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#B8D4E8" />
            <stop offset="100%" stopColor="#D4E8F0" />
          </linearGradient>
          <linearGradient id="gwater" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#2563EB" stopOpacity="0.7" />
            <stop offset="100%" stopColor="#1D4ED8" stopOpacity="0.9" />
          </linearGradient>
          <linearGradient id="gland" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#A3B899" />
            <stop offset="100%" stopColor="#7D9970" />
          </linearGradient>
        </defs>
        <rect width="698" height="532" fill="url(#gsky)" />
        <circle cx="580" cy="90" r="52" fill="#FEF3C7" opacity="0.8" />
        <circle cx="580" cy="90" r="38" fill="#FDE68A" opacity="0.9" />
        <ellipse cx="140" cy="70" rx="80" ry="28" fill="white" opacity="0.75" />
        <ellipse cx="200" cy="58" rx="60" ry="22" fill="white" opacity="0.7" />
        <ellipse cx="400" cy="85" rx="70" ry="22" fill="white" opacity="0.6" />
        <path d="M0 310 Q120 290 200 310 Q300 330 420 300 Q520 275 698 290 L698 532 L0 532Z" fill="url(#gland)" />
        <path d="M0 340 Q100 325 220 340 Q340 355 460 330 Q570 310 698 325 L698 532 L0 532Z" fill="#E8D5B0" />
        <path d="M0 532 L0 390 Q80 375 160 390 Q260 408 360 385 Q460 362 560 378 Q640 390 698 375 L698 532Z" fill="url(#gwater)" />
        <path d="M0 420 Q70 410 140 422 Q210 434 280 418 Q350 402 420 416 Q490 430 560 414 Q630 398 698 410"
          stroke="white" strokeWidth="2.5" fill="none" opacity="0.5" />
        <line x1="90" y1="380" x2="92" y2="300" stroke="#5D4037" strokeWidth="6" strokeLinecap="round" />
        <path d="M92 305 Q75 285 55 290 Q72 300 80 315Z" fill="#2D6A4F" />
        <path d="M92 305 Q110 282 132 288 Q115 302 100 315Z" fill="#40916C" />
        <path d="M92 305 Q72 292 60 305 Q75 308 88 318Z" fill="#2D6A4F" />
        <path d="M92 305 Q112 290 128 302 Q114 308 98 318Z" fill="#40916C" />
        <path d="M380 400 Q400 395 420 400 L415 415 Q400 418 385 415Z" fill="#E74C3C" />
        <line x1="400" y1="395" x2="400" y2="370" stroke="#5D4037" strokeWidth="2" />
        <path d="M400 370 L420 385 L400 385Z" fill="white" opacity="0.9" />
        <rect x="250" y="315" width="22" height="20" rx="2" fill="#F5E6D0" />
        <polygon points="250,315 261,303 272,315" fill="#C0392B" />
        <rect x="275" y="318" width="18" height="17" rx="2" fill="#F0D9C0" />
        <polygon points="275,318 284,308 293,318" fill="#8B4513" />
        <rect x="12" y="500" width="208" height="24" rx="12" fill="rgba(16,47,66,0.72)" />
        <text x="116" y="516" textAnchor="middle" fontSize="11" fill="white" fontFamily="Inter, sans-serif" fontWeight="500">
          Costa peruana · Imagen ilustrativa
        </text>
      </svg>
    </div>
  );
}

// ─── Welcome ──────────────────────────────────────────────────────────────────
export default function Welcome({ onOpenMap, onOpenMonitor }: Props) {
  const [showProfile, setShowProfile] = useState(false);

  return (
    <div
      className="min-h-screen flex flex-col"
      style={{ background: C.bg, fontFamily: "'Inter', system-ui, sans-serif", color: C.ink }}
    >
      {showProfile && <ProfileModal onClose={() => setShowProfile(false)} />}

      {/* ── Header ── */}
      <header
        className="w-full"
        style={{ background: C.white, borderBottom: `1px solid ${C.border}` }}
      >
        <div
          className="mx-auto px-6 py-3 flex items-center justify-between"
          style={{ maxWidth: 1296 }}
        >
          <img src="/brand/trama-logo.png" alt="Trama" style={{ height: 32, width: 'auto' }} />
          <nav className="flex items-center gap-3">
            <button
              onClick={onOpenMonitor}
              className="hidden sm:flex items-center gap-1.5 text-sm font-medium transition-colors focus:outline-none focus:ring-2 rounded-lg px-2 py-1"
              style={{ color: C.muted }}
              onMouseOver={(e) => { e.currentTarget.style.color = C.ink; }}
              onMouseOut={(e) => { e.currentTarget.style.color = C.muted; }}
            >
              <svg width="15" height="15" fill="none" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" d="M9 19v-6a2 2 0 00-2-2H5a2 2 0 00-2 2v6a2 2 0 002 2h2a2 2 0 002-2zm0 0V9a2 2 0 012-2h2a2 2 0 012 2v10m-6 0a2 2 0 002 2h2a2 2 0 002-2m0 0V5a2 2 0 012-2h2a2 2 0 012 2v14a2 2 0 01-2 2h-2a2 2 0 01-2-2z" />
              </svg>
              Monitor de incidentes
            </button>
            <button
              onClick={() => setShowProfile(true)}
              className="text-sm font-semibold px-4 py-2 rounded-xl border transition-colors focus:outline-none focus:ring-2"
              style={{ color: C.ink, borderColor: C.border, background: C.white }}
              onMouseOver={(e) => { e.currentTarget.style.background = C.bg; }}
              onMouseOut={(e) => { e.currentTarget.style.background = C.white; }}
            >
              Iniciar sesión para reportar
            </button>
          </nav>
        </div>
      </header>

      {/* ── Hero ── */}
      <main className="flex-1 w-full mx-auto px-6" style={{ maxWidth: 1296 }}>
        <section className="flex flex-col lg:flex-row lg:items-center lg:gap-12 py-10 lg:py-16 gap-8">

          {/* Columna izquierda */}
          <div className="flex-1 flex flex-col gap-6 order-2 lg:order-1">
            <div className="flex items-center gap-2">
              <span
                className="text-xs font-semibold uppercase tracking-widest px-3 py-1 rounded-full"
                style={{ background: C.greenLight, color: C.green }}
              >
                Emergencias e inundaciones
              </span>
            </div>

            <h1
              className="font-bold leading-tight"
              style={{ fontSize: 'clamp(32px, 4vw, 56px)', color: C.ink, letterSpacing: '-0.02em' }}
            >
              Emergencias en<br />todo el Perú.
            </h1>

            <p className="text-base leading-relaxed max-w-lg" style={{ color: C.muted }}>
              Trama reúne registros oficiales de INDECI, SENAMHI y aportes de
              vecinos en un mapa único. Cada incidente muestra su fuente,
              fecha y procedencia. Prioriza inundaciones y El Niño en la
              costa norte.
            </p>

            <div className="flex flex-col sm:flex-row gap-3">
              <button
                onClick={onOpenMap}
                className="inline-flex items-center justify-center gap-2 font-semibold py-3 px-6 rounded-xl transition-all focus:outline-none focus:ring-2 focus:ring-offset-2 text-sm"
                style={{ background: C.green, color: C.white }}
                onMouseOver={(e) => { e.currentTarget.style.background = C.greenHover; }}
                onMouseOut={(e) => { e.currentTarget.style.background = C.green; }}
              >
                <svg width="16" height="16" fill="none" stroke="currentColor" strokeWidth="2.5" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" d="M9 20l-5.447-2.724A1 1 0 013 16.382V5.618a1 1 0 011.447-.894L9 7m0 13l6-3m-6 3V7m6 10l4.553 2.276A1 1 0 0021 18.382V7.618a1 1 0 00-.553-.894L15 4m0 13V4m0 0L9 7" />
                </svg>
                Explorar el mapa
              </button>
              <button
                onClick={() => setShowProfile(true)}
                className="inline-flex items-center justify-center gap-2 font-semibold py-3 px-6 rounded-xl border transition-all focus:outline-none focus:ring-2 focus:ring-offset-2 text-sm"
                style={{ color: C.ink, borderColor: C.border, background: C.white }}
                onMouseOver={(e) => { e.currentTarget.style.background = C.bg; }}
                onMouseOut={(e) => { e.currentTarget.style.background = C.white; }}
              >
                <svg width="16" height="16" fill="none" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" d="M16 7a4 4 0 11-8 0 4 4 0 018 0zM12 14a7 7 0 00-7 7h14a7 7 0 00-7-7z" />
                </svg>
                Iniciar sesión para reportar
              </button>
            </div>

            {/* Monitor — enlace secundario en móvil */}
            <button
              onClick={onOpenMonitor}
              className="sm:hidden self-start inline-flex items-center gap-1.5 text-sm font-medium underline-offset-2 hover:underline focus:outline-none"
              style={{ color: C.green }}
            >
              <svg width="14" height="14" fill="none" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" d="M9 19v-6a2 2 0 00-2-2H5a2 2 0 00-2 2v6a2 2 0 002 2h2a2 2 0 002-2zm0 0V9a2 2 0 012-2h2a2 2 0 012 2v10m-6 0a2 2 0 002 2h2a2 2 0 002-2m0 0V5a2 2 0 012-2h2a2 2 0 012 2v14a2 2 0 01-2 2h-2a2 2 0 01-2-2z" />
              </svg>
              Ver monitor de incidentes
            </button>
          </div>

          {/* Columna derecha — imagen */}
          <div className="flex-shrink-0 order-1 lg:order-2 w-full lg:w-auto">
            {/* Móvil: 342×236 */}
            <div className="block lg:hidden">
              <CostaImage className="w-full" heightPx={236} />
            </div>
            {/* Escritorio: 698×532 */}
            <div className="hidden lg:block" style={{ width: 698, height: 532 }}>
              <CostaImage className="w-full h-full" />
            </div>
          </div>
        </section>
      </main>

      {/* ── Pie ── */}
      <footer
        className="w-full border-t py-4"
        style={{ borderColor: C.border, background: C.white }}
      >
        <div
          className="mx-auto px-6 flex flex-wrap items-center justify-between gap-2"
          style={{ maxWidth: 1296 }}
        >
          <img src="/brand/trama-logo.png" alt="Trama" style={{ height: 22, width: 'auto', opacity: 0.6 }} />
          <p className="text-xs" style={{ color: C.muted }}>
            Hackathon Kirothon · AWS User Group Chiclayo · Diciembre 2026
          </p>
        </div>
      </footer>
    </div>
  );
}
