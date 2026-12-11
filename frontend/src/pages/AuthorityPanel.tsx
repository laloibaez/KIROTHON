import { useState, useEffect, useCallback } from 'react';
import { MapContainer, TileLayer, CircleMarker, Popup } from 'react-leaflet';
import 'leaflet/dist/leaflet.css';
import { CognitoUserPool, CognitoUser, AuthenticationDetails } from 'amazon-cognito-identity-js';
import { API_URL, USER_POOL_ID, USER_POOL_CLIENT_ID } from '../config';
import { Report, ReportStatus, ReportType, URGENCY_COLORS, URGENCY_LABELS, TYPE_LABELS } from '../types';

interface Props {
  onBack: () => void;
}

// Coordenadas del centro de Chiclayo
const CHICLAYO: [number, number] = [-6.7714, -79.8409];

function timeAgo(isoDate: string): string {
  const diff = Date.now() - new Date(isoDate).getTime();
  const mins = Math.floor(diff / 60000);
  if (mins < 1) return 'hace un momento';
  if (mins < 60) return `hace ${mins} min`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return `hace ${hrs}h`;
  return `hace ${Math.floor(hrs / 24)} días`;
}

export default function AuthorityPanel({ onBack }: Props) {
  const [token, setToken] = useState<string | null>(null);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [loginError, setLoginError] = useState('');
  const [loginLoading, setLoginLoading] = useState(false);

  const [reports, setReports] = useState<Report[]>([]);
  const [loading, setLoading] = useState(false);
  const [selected, setSelected] = useState<Report | null>(null);
  const [filterStatus, setFilterStatus] = useState<ReportStatus | ''>('');
  const [filterType, setFilterType] = useState<ReportType | ''>('');

  const fetchReports = useCallback(async () => {
    setLoading(true);
    try {
      const params = new URLSearchParams({ limit: '100' });
      if (filterStatus) params.set('status', filterStatus);
      if (filterType) params.set('type', filterType);

      const res = await fetch(`${API_URL}/reports?${params.toString()}`);
      if (!res.ok) throw new Error('Error cargando reportes');
      const data = (await res.json()) as { items: Report[] };
      setReports(data.items || []);
    } catch (e) {
      console.error('Error cargando reportes', e);
    } finally {
      setLoading(false);
    }
  }, [filterStatus, filterType]);

  useEffect(() => {
    if (!token) return;
    fetchReports();
    const interval = setInterval(fetchReports, 30000);
    return () => clearInterval(interval);
  }, [token, fetchReports]);

  const handleLogin = (e: React.FormEvent) => {
    e.preventDefault();
    setLoginError('');
    setLoginLoading(true);

    // Si no hay configuración de Cognito, entrar en modo demo directo
    if (!USER_POOL_ID || !USER_POOL_CLIENT_ID) {
      setToken('demo-token');
      setLoginLoading(false);
      return;
    }

    const pool = new CognitoUserPool({
      UserPoolId: USER_POOL_ID,
      ClientId: USER_POOL_CLIENT_ID,
    });
    const cognitoUser = new CognitoUser({ Username: email, Pool: pool });
    const authDetails = new AuthenticationDetails({
      Username: email,
      Password: password,
    });

    cognitoUser.authenticateUser(authDetails, {
      onSuccess: (result) => {
        setToken(result.getIdToken().getJwtToken());
        setLoginLoading(false);
      },
      onFailure: (err: { message?: string }) => {
        setLoginError(err.message || 'Credenciales inválidas');
        setLoginLoading(false);
      },
    });
  };

  const handleUpdateStatus = async (report: Report, newStatus: ReportStatus) => {
    try {
      const res = await fetch(`${API_URL}/reports/${report.reportId}`, {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ status: newStatus, createdAt: report.createdAt }),
      });
      if (!res.ok) throw new Error('Error actualizando reporte');

      const updated = (await res.json()) as Report;
      setReports(prev =>
        prev.map(r => r.reportId === report.reportId ? updated : r)
      );
      setSelected(prev =>
        prev?.reportId === report.reportId ? updated : prev
      );
    } catch (e) {
      console.error('Error actualizando reporte', e);
    }
  };

  if (!token) {
    return (
      <div className="min-h-screen bg-blue-900 flex flex-col items-center justify-center px-4">
        <div className="bg-white rounded-3xl shadow-2xl p-8 w-full max-w-sm">
          <div className="text-center mb-6">
            <div className="text-4xl mb-2">🛡️</div>
            <h2 className="text-2xl font-bold text-blue-900">Panel Autoridades</h2>
            <p className="text-gray-500 text-sm">Acceso restringido</p>
          </div>
          <form onSubmit={handleLogin}>
            <input
              type="email"
              placeholder="Correo electrónico"
              value={email}
              onChange={e => setEmail(e.target.value)}
              className="w-full border-2 border-gray-200 rounded-xl p-3 mb-3 focus:border-blue-400 focus:outline-none"
              required
              disabled={loginLoading}
            />
            <input
              type="password"
              placeholder="Contraseña"
              value={password}
              onChange={e => setPassword(e.target.value)}
              className="w-full border-2 border-gray-200 rounded-xl p-3 mb-4 focus:border-blue-400 focus:outline-none"
              required
              disabled={loginLoading}
            />
            {loginError && (
              <p className="text-red-500 text-sm mb-3">⚠️ {loginError}</p>
            )}
            <button
              type="submit"
              disabled={loginLoading}
              className="w-full bg-blue-700 hover:bg-blue-800 disabled:bg-gray-300 text-white font-bold py-3 rounded-xl transition-colors"
            >
              {loginLoading ? '⏳ Ingresando...' : 'Ingresar'}
            </button>
          </form>
          <button
            onClick={onBack}
            className="w-full text-gray-400 text-sm mt-4 hover:text-gray-600 transition-colors"
          >
            ← Volver
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="h-screen flex flex-col bg-gray-100 overflow-hidden">
      {/* Header */}
      <div className="bg-blue-800 text-white px-4 py-3 flex items-center justify-between flex-shrink-0">
        <div className="flex items-center gap-3">
          <button onClick={onBack} className="text-blue-200 hover:text-white" aria-label="Volver">
            ←
          </button>
          <div>
            <h1 className="font-bold leading-tight">🗺️ Panel AlertaNiño</h1>
            <p className="text-xs text-blue-300">
              {reports.length} reportes · {loading ? 'Actualizando...' : 'En vivo'}
            </p>
          </div>
        </div>
        <button
          onClick={fetchReports}
          className="text-blue-200 hover:text-white text-xl"
          title="Actualizar ahora"
          aria-label="Actualizar reportes"
        >
          🔄
        </button>
      </div>

      {/* Filtros */}
      <div className="bg-white px-3 py-2 flex gap-2 overflow-x-auto flex-shrink-0 shadow-sm">
        <select
          value={filterStatus}
          onChange={e => setFilterStatus(e.target.value as ReportStatus | '')}
          className="text-xs border border-gray-200 rounded-lg px-2 py-1 focus:outline-none"
        >
          <option value="">Todos los estados</option>
          <option value="new">Nuevo</option>
          <option value="classified">Clasificado</option>
          <option value="attended">Atendido</option>
          <option value="resolved">Resuelto</option>
        </select>
        <select
          value={filterType}
          onChange={e => setFilterType(e.target.value as ReportType | '')}
          className="text-xs border border-gray-200 rounded-lg px-2 py-1 focus:outline-none"
        >
          <option value="">Todos los tipos</option>
          <option value="inundacion">🌊 Inundación</option>
          <option value="persona_en_riesgo">🆘 Persona en riesgo</option>
          <option value="puente_dañado">🌉 Puente dañado</option>
          <option value="corte_vial">🚧 Corte vial</option>
          <option value="otro">📍 Otro</option>
        </select>
      </div>

      {/* Mapa + Lista */}
      <div className="flex flex-1 overflow-hidden">
        {/* Mapa */}
        <div className="flex-1 relative">
          <MapContainer
            center={CHICLAYO}
            zoom={13}
            style={{ height: '100%', width: '100%' }}
            zoomControl
          >
            <TileLayer
              url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
              attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>'
            />
            {reports
              .filter(r => typeof r.latitude === 'number' && typeof r.longitude === 'number')
              .map(r => (
                <CircleMarker
                  key={r.reportId}
                  center={[r.latitude, r.longitude]}
                  radius={r.urgency ? 6 + r.urgency * 2 : 10}
                  fillColor={URGENCY_COLORS[r.urgency ?? 3]}
                  color="#fff"
                  weight={2}
                  fillOpacity={0.85}
                  eventHandlers={{ click: () => setSelected(r) }}
                >
                  <Popup>
                    <div className="text-xs max-w-[200px]">
                      <p className="font-bold">
                        {r.type ? TYPE_LABELS[r.type] : '📍 Sin clasificar'}
                      </p>
                      <p className="text-gray-600 mt-1">
                        {r.description.substring(0, 100)}
                        {r.description.length > 100 ? '…' : ''}
                      </p>
                      {r.urgency != null && (
                        <span
                          className="inline-block mt-1 px-2 py-0.5 rounded text-white text-xs"
                          style={{ backgroundColor: URGENCY_COLORS[r.urgency] }}
                        >
                          Urgencia {r.urgency} — {URGENCY_LABELS[r.urgency]}
                        </span>
                      )}
                    </div>
                  </Popup>
                </CircleMarker>
              ))}
          </MapContainer>
        </div>

        {/* Sidebar desktop */}
        <div className="w-72 bg-white overflow-y-auto border-l border-gray-200 flex-shrink-0 hidden md:flex flex-col">
          {selected ? (
            <ReportDetail
              report={selected}
              onClose={() => setSelected(null)}
              onUpdateStatus={handleUpdateStatus}
            />
          ) : (
            <ReportList reports={reports} onSelect={setSelected} />
          )}
        </div>
      </div>

      {/* Overlay móvil al seleccionar un reporte */}
      {selected && (
        <div className="md:hidden fixed inset-0 bg-black bg-opacity-50 z-[1000] flex items-end">
          <div className="bg-white w-full rounded-t-2xl max-h-[70vh] overflow-y-auto">
            <ReportDetail
              report={selected}
              onClose={() => setSelected(null)}
              onUpdateStatus={handleUpdateStatus}
            />
          </div>
        </div>
      )}
    </div>
  );
}

function ReportList({
  reports,
  onSelect,
}: {
  reports: Report[];
  onSelect: (r: Report) => void;
}) {
  return (
    <div className="p-3">
      <h3 className="font-bold text-gray-700 mb-3 text-sm">Reportes por urgencia</h3>
      {reports.length === 0 && (
        <p className="text-gray-400 text-sm text-center py-8">No hay reportes</p>
      )}
      {reports.map(r => (
        <button
          key={r.reportId}
          onClick={() => onSelect(r)}
          className="w-full text-left p-3 mb-2 rounded-xl border border-gray-100 hover:bg-gray-50 transition-colors"
        >
          <div className="flex items-start gap-2">
            <div
              className="w-3 h-3 rounded-full flex-shrink-0 mt-1"
              style={{ backgroundColor: URGENCY_COLORS[r.urgency ?? 3] }}
            />
            <div className="flex-1 min-w-0">
              <p className="text-xs font-semibold text-gray-700 truncate">
                {r.type ? TYPE_LABELS[r.type] : '📍 Sin clasificar'}
              </p>
              <p className="text-xs text-gray-500 truncate">{r.description}</p>
              <p className="text-xs text-gray-400 mt-1">{timeAgo(r.createdAt)}</p>
            </div>
            {r.urgency != null && (
              <span
                className="text-xs font-bold flex-shrink-0"
                style={{ color: URGENCY_COLORS[r.urgency] }}
              >
                U{r.urgency}
              </span>
            )}
          </div>
        </button>
      ))}
    </div>
  );
}

function ReportDetail({
  report,
  onClose,
  onUpdateStatus,
}: {
  report: Report;
  onClose: () => void;
  onUpdateStatus: (r: Report, s: ReportStatus) => void;
}) {
  const urgencyColor = URGENCY_COLORS[report.urgency ?? 3];

  return (
    <div className="p-4">
      <div className="flex items-center justify-between mb-4">
        <h3 className="font-bold text-gray-800">Detalle del reporte</h3>
        <button
          onClick={onClose}
          className="text-gray-400 hover:text-gray-600 text-xl leading-none"
          aria-label="Cerrar"
        >
          ×
        </button>
      </div>

      {report.urgency != null && (
        <div
          className="mb-3 px-3 py-2 rounded-xl text-white text-sm font-bold"
          style={{ backgroundColor: urgencyColor }}
        >
          {report.type ? TYPE_LABELS[report.type] : '📍 Incidente'} ·{' '}
          Urgencia {report.urgency} — {URGENCY_LABELS[report.urgency]}
        </div>
      )}

      {report.summary && (
        <div className="mb-3 p-3 bg-blue-50 rounded-xl">
          <p className="text-xs font-semibold text-blue-700 mb-1">🤖 Resumen IA</p>
          <p className="text-sm text-blue-800">{report.summary}</p>
        </div>
      )}

      <p className="text-sm text-gray-700 mb-3">{report.description}</p>

      <div className="text-xs text-gray-500 space-y-1 mb-4">
        <p>📍 {report.latitude.toFixed(5)}, {report.longitude.toFixed(5)}</p>
        <p>🕐 {timeAgo(report.createdAt)}</p>
        <p>
          Estado:{' '}
          <span
            className={`font-semibold ${
              report.status === 'resolved'
                ? 'text-green-600'
                : report.status === 'attended'
                ? 'text-blue-600'
                : report.status === 'classified'
                ? 'text-orange-600'
                : 'text-gray-600'
            }`}
          >
            {report.status}
          </span>
        </p>
      </div>

      {report.status !== 'resolved' && (
        <div className="flex gap-2">
          {report.status !== 'attended' && (
            <button
              onClick={() => onUpdateStatus(report, 'attended')}
              className="flex-1 bg-blue-500 hover:bg-blue-600 text-white text-sm font-bold py-2 rounded-xl transition-colors"
            >
              ✅ Atendido
            </button>
          )}
          <button
            onClick={() => onUpdateStatus(report, 'resolved')}
            className="flex-1 bg-green-500 hover:bg-green-600 text-white text-sm font-bold py-2 rounded-xl transition-colors"
          >
            🏁 Resuelto
          </button>
        </div>
      )}
    </div>
  );
}
