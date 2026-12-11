import { useState, useEffect } from 'react';
import Welcome from './pages/Welcome';
import PublicMap from './pages/PublicMap';
import IncidentDetail from './pages/IncidentDetail';
import IncidentSheet from './pages/IncidentSheet';
import Monitor from './pages/Monitor';
import { getIncidentById, Incident, IncidentCategory } from './data/demoData';

// ─── Routing por hash ─────────────────────────────────────────────────────────
// #/                       → Bienvenida
// #/mapa                   → Mapa nacional (marcadores Lambayeque visibles al abrir)
// #/incidentes/:id         → Detalle
// #/incidentes/:id/ficha   → Ficha
// #/monitor                → Monitor
// #/monitor/:filter        → Monitor filtrado

type Screen =
  | { name: 'welcome' }
  | { name: 'map'; filter?: IncidentCategory | 'all'; dept?: string }
  | { name: 'detail'; incidentId: string }
  | { name: 'sheet'; incidentId: string }
  | { name: 'monitor'; filter?: IncidentCategory | 'all'; dept?: string };

function parseHash(hash: string): Screen {
  const path = hash.replace(/^#\/?/, '');
  if (!path || path === '') return { name: 'welcome' };
  const parts = path.split('/');
  const root = parts[0];

  if (root === 'mapa') return { name: 'map' };
  if (root === 'incidentes' && parts[1]) {
    if (parts[2] === 'ficha') return { name: 'sheet', incidentId: parts[1] };
    return { name: 'detail', incidentId: parts[1] };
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
    case 'detail':  return `#/incidentes/${screen.incidentId}`;
    case 'sheet':   return `#/incidentes/${screen.incidentId}/ficha`;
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

  if (screen.name === 'detail') {
    const incident: Incident | undefined = getIncidentById(screen.incidentId);
    if (!incident) return <NotFound onBack={() => navigate({ name: 'map' })} />;
    return (
      <IncidentDetail
        incident={incident}
        onBack={() => navigate({ name: 'map' })}
        onViewSheet={() => navigate({ name: 'sheet', incidentId: incident.id })}
      />
    );
  }

  if (screen.name === 'sheet') {
    const incident: Incident | undefined = getIncidentById(screen.incidentId);
    if (!incident) return <NotFound onBack={() => navigate({ name: 'map' })} />;
    return (
      <IncidentSheet
        incident={incident}
        onBack={() => navigate({ name: 'detail', incidentId: incident.id })}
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

function NotFound({ onBack }: { onBack: () => void }) {
  return (
    <div
      className="min-h-screen flex flex-col items-center justify-center px-4"
      style={{ background: '#F5F7F3', fontFamily: "'Inter', system-ui, sans-serif" }}
    >
      <div className="text-center space-y-3 max-w-xs">
        <p className="text-4xl" aria-hidden="true">🔍</p>
        <h1 className="text-lg font-semibold" style={{ color: '#102F42' }}>Incidente no encontrado</h1>
        <p className="text-sm text-gray-500">El ID no existe en los datos actuales.</p>
        <button
          onClick={onBack}
          className="mt-4 text-white font-medium px-6 py-3 rounded-xl transition-colors focus:outline-none focus:ring-2"
          style={{ background: '#00685F' }}
        >
          Volver al mapa
        </button>
      </div>
    </div>
  );
}
