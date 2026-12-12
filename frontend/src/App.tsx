import { useState, useEffect } from 'react';
import Welcome from './pages/Welcome';
import PublicMap from './pages/PublicMap';
import IncidentDetail from './pages/IncidentDetail';
import IncidentSheet from './pages/IncidentSheet';
import Monitor from './pages/Monitor';
import Admin from './pages/Admin';
import MyRequests from './pages/MyRequests';
import RetiredIncident from './pages/RetiredIncident';
import { IncidentCategory } from './data/demoData';
import { useIncident, IncidentApiError } from './data/incidentsApi';

// ─── Routing por hash ─────────────────────────────────────────────────────────
// #/                       → Bienvenida
// #/mapa                   → Mapa nacional (marcadores Lambayeque visibles al abrir)
// #/incidentes/:id         → Detalle
// #/incidentes/:id/ficha   → Ficha
// #/monitor                → Monitor
// #/monitor/:filter        → Monitor filtrado
// #/admin                  → Administración (acceso privado)
// #/mis-solicitudes        → Solicitudes propias de alta y retiro

type Screen =
  | { name: 'welcome' }
  | { name: 'map'; filter?: IncidentCategory | 'all'; dept?: string }
  | { name: 'detail'; incidentId: string }
  | { name: 'sheet'; incidentId: string }
  | { name: 'monitor'; filter?: IncidentCategory | 'all'; dept?: string }
  | { name: 'admin' }
  | { name: 'requests' };

function parseHash(hash: string): Screen {
  const path = hash.replace(/^#\/?/, '');
  if (!path || path === '') return { name: 'welcome' };
  const parts = path.split('/');
  const root = parts[0];

  if (root === 'mapa') return { name: 'map' };
  if (root === 'admin') return { name: 'admin' };
  if (root === 'mis-solicitudes') return { name: 'requests' };
  if (root === 'incidentes' && parts[1]) {
    if (parts[2] === 'ficha') return { name: 'sheet', incidentId: decodeURIComponent(parts[1]) };
    return { name: 'detail', incidentId: decodeURIComponent(parts[1]) };
  }
  if (root === 'monitor') {
    const f = parts[1] as IncidentCategory | undefined;
    return { name: 'monitor', filter: f ?? 'all' };
  }
  return { name: 'welcome' };
}

function screenToHash(screen: Screen): string {
  switch (screen.name) {
    case 'welcome': return '#/';
    case 'map':     return '#/mapa';
    case 'admin':   return '#/admin';
    case 'requests': return '#/mis-solicitudes';
    case 'detail':  return `#/incidentes/${encodeURIComponent(screen.incidentId)}`;
    case 'sheet':   return `#/incidentes/${encodeURIComponent(screen.incidentId)}/ficha`;
    case 'monitor':
      return screen.filter && screen.filter !== 'all'
        ? `#/monitor/${screen.filter}`
        : '#/monitor';
  }
}

export default function App() {
  const [screen, setScreen] = useState<Screen>(() => parseHash(window.location.hash));

  useEffect(() => {
    const onHashChange = () => setScreen(parseHash(window.location.hash));
    window.addEventListener('hashchange', onHashChange);
    return () => window.removeEventListener('hashchange', onHashChange);
  }, []);

  function navigate(next: Screen) {
    window.location.hash = screenToHash(next);
    setScreen(next);
  }

  if (screen.name === 'welcome') {
    return (
      <Welcome
        onOpenMap={() => navigate({ name: 'map' })}
        onOpenMonitor={() => navigate({ name: 'monitor' })}
      />
    );
  }

  if (screen.name === 'map') {
    return (
      <PublicMap
        initialFilter={screen.filter}
        onSelectIncident={(id) => navigate({ name: 'detail', incidentId: id })}
        onOpenMonitor={(filter) => navigate({ name: 'monitor', filter: filter ?? 'all' })}
      />
    );
  }

  if (screen.name === 'detail' || screen.name === 'sheet') {
    return (
      <IncidentRoute
        key={screen.name + ':' + screen.incidentId}
        view={screen.name}
        incidentId={screen.incidentId}
        onMap={() => navigate({ name: 'map' })}
        onDetail={(id) => navigate({ name: 'detail', incidentId: id })}
        onSheet={(id) => navigate({ name: 'sheet', incidentId: id })}
      />
    );
  }

  if (screen.name === 'requests') {
    return (
      <MyRequests
        onBack={() => navigate({ name: 'map' })}
        onOpenIncident={(id) => navigate({ name: 'detail', incidentId: id })}
      />
    );
  }

  if (screen.name === 'admin') {
    return (
      <Admin
        onBack={() => navigate({ name: 'map' })}
        onOpenSheet={(id) => navigate({ name: 'sheet', incidentId: id })}
      />
    );
  }

  if (screen.name === 'monitor') {
    return (
      <Monitor
        initialFilter={screen.filter}
        onViewSheet={(id) => navigate({ name: 'sheet', incidentId: id })}
        onBack={() => navigate({ name: 'welcome' })}
      />
    );
  }

  return (
    <Welcome
      onOpenMap={() => navigate({ name: 'map' })}
      onOpenMonitor={() => navigate({ name: 'monitor' })}
    />
  );
}

// --- Detalle / ficha: consulta la API (o demo) por ID ------------------------
function IncidentRoute({
  view, incidentId, onMap, onDetail, onSheet,
}: {
  view: 'detail' | 'sheet';
  incidentId: string;
  onMap: () => void;
  onDetail: (id: string) => void;
  onSheet: (id: string) => void;
}) {
  const [attempt, setAttempt] = useState(0);
  const state = useIncident(incidentId, attempt);

  if (state.status === 'loading') {
    return (
      <StatusScreen title="Cargando incidente…" message="Consultando la fuente de datos." role="status" />
    );
  }
  if (state.status === 'notFound') {
    return (
      <StatusScreen
        title="Incidente no encontrado"
        message="El ID no existe en la fuente de datos."
        actionLabel="Volver al mapa"
        onAction={onMap}
      />
    );
  }
  if (state.status === 'error') {
    return (
      <StatusScreen
        title="No se pudo cargar el incidente"
        message={
          state.error === IncidentApiError.NETWORK
            ? 'No hay conexión con el servicio de datos. Revisa tu conexión e inténtalo de nuevo.'
            : 'El servicio de datos respondió con un error. Inténtalo de nuevo en unos minutos.'
        }
        actionLabel="Reintentar"
        onAction={() => setAttempt((n) => n + 1)}
        secondaryLabel="Volver al mapa"
        onSecondary={onMap}
        role="alert"
      />
    );
  }

  if (state.status === 'retired') {
    return <RetiredIncident incident={state.incident} retirement={state.retirement} onMap={onMap} />;
  }

  const incident = state.incident;
  return view === 'detail' ? (
    <IncidentDetail
      incident={incident}
      onBack={onMap}
      onViewSheet={() => onSheet(incident.id)}
    />
  ) : (
    <IncidentSheet incident={incident} onBack={() => onDetail(incident.id)} />
  );
}

function StatusScreen({
  title, message, actionLabel, onAction, secondaryLabel, onSecondary, role,
}: {
  title: string; message: string;
  actionLabel?: string; onAction?: () => void;
  secondaryLabel?: string; onSecondary?: () => void;
  role?: 'status' | 'alert';
}) {
  return (
    <div
      className="min-h-screen flex flex-col items-center justify-center px-4"
      style={{ background: '#F5F7F3', fontFamily: "'Inter', system-ui, sans-serif" }}
      role={role}
    >
      <div className="text-center space-y-3 max-w-xs">
        <h1 className="text-lg font-semibold" style={{ color: '#102F42' }}>{title}</h1>
        <p className="text-sm" style={{ color: '#5A7384' }}>{message}</p>
        {actionLabel && onAction && (
          <button
            onClick={onAction}
            className="mt-4 text-white font-medium px-6 py-3 rounded-xl transition-colors focus:outline-none focus:ring-2"
            style={{ background: '#00685F' }}
          >
            {actionLabel}
          </button>
        )}
        {secondaryLabel && onSecondary && (
          <div>
            <button
              onClick={onSecondary}
              className="text-sm font-medium underline-offset-2 hover:underline"
              style={{ color: '#00685F' }}
            >
              {secondaryLabel}
            </button>
          </div>
        )}
      </div>
    </div>
  );
}