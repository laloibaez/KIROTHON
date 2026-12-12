import type { Incident } from '../data/demoData';
import { formatDateTime } from '../data/demoData';
import type { Retirement } from '../data/devDemo';
import SimulatedBadge from '../components/SimulatedBadge';

const C = { bg: '#F5F7F3', ink: '#102F42', green: '#00685F', muted: '#5A7384', border: '#D6DDE2' };

/** Enlace de un incidente retirado: conserva ID e historial, sin mostrarlo como activo. */
export default function RetiredIncident({
  incident, retirement, onMap,
}: { incident: Incident; retirement: Retirement; onMap: () => void }) {
  return (
    <div className="min-h-screen px-4 py-10" style={{ background: C.bg, fontFamily: "'Inter', system-ui, sans-serif" }}>
      <div className="max-w-lg mx-auto space-y-5">
        <div className="bg-white rounded-2xl border p-6 text-center space-y-2" style={{ borderColor: C.border }}>
          <h1 className="text-lg font-semibold" style={{ color: C.ink }}>Incidente retirado</h1>
          <p className="text-sm" style={{ color: C.muted }}>
            «{incident.title}» ya no aparece en el mapa ni en el monitor.
          </p>
          <p className="text-xs" style={{ color: C.muted }}>
            Retirado el {formatDateTime(retirement.at)} · ID <span className="font-mono">{incident.id}</span>
          </p>
          <div className="flex justify-center">{retirement.simulated && <SimulatedBadge />}</div>
          <p className="text-sm pt-2" style={{ color: C.ink }}>
            <span className="font-medium">Motivo:</span> {retirement.reason}
          </p>
          {retirement.photo && (
            <img src={retirement.photo} alt="Foto enviada con la solicitud de retiro" className="mx-auto mt-2 rounded-xl max-h-48 border" style={{ borderColor: C.border }} />
          )}
        </div>

        <div className="bg-white rounded-2xl border p-5" style={{ borderColor: C.border }}>
          <h2 className="text-sm font-semibold mb-3" style={{ color: C.ink }}>Historial</h2>
          <ol className="relative border-l space-y-4 ml-3" style={{ borderColor: C.border }}>
            {incident.history.map((h, i) => (
              <li key={i} className="ml-4">
                <span className="absolute -left-1.5 mt-1.5 h-3 w-3 rounded-full border-2 border-white" style={{ background: C.green }} />
                <p className="text-xs" style={{ color: C.muted }}>{formatDateTime(h.date)}</p>
                <p className="text-sm" style={{ color: C.ink }}>{h.event}</p>
              </li>
            ))}
          </ol>
        </div>

        <div className="text-center">
          <button onClick={onMap} className="text-white font-medium px-6 py-3 rounded-xl" style={{ background: C.green }}>
            Volver al mapa
          </button>
        </div>
      </div>
    </div>
  );
}
