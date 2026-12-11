import { useState } from 'react';
import CitizenForm from './pages/CitizenForm';
import AuthorityPanel from './pages/AuthorityPanel';

type View = 'home' | 'citizen' | 'authority';

export default function App() {
  const [view, setView] = useState<View>('home');

  if (view === 'citizen') return <CitizenForm onBack={() => setView('home')} />;
  if (view === 'authority') return <AuthorityPanel onBack={() => setView('home')} />;

  return (
    <div className="min-h-screen bg-gradient-to-br from-blue-900 via-blue-800 to-blue-600 flex flex-col items-center justify-center px-4">
      <div className="text-center mb-10">
        <div className="text-6xl mb-4">🌊</div>
        <h1 className="text-4xl font-bold text-white mb-2">AlertaNiño</h1>
        <p className="text-blue-200 text-lg">Plataforma de respuesta ante emergencias</p>
        <p className="text-blue-300 text-sm mt-1">Fenómeno El Niño — Chiclayo, Perú</p>
      </div>

      <div className="flex flex-col gap-4 w-full max-w-xs">
        <button
          onClick={() => setView('citizen')}
          className="bg-red-500 hover:bg-red-600 text-white font-bold py-4 px-6 rounded-2xl text-lg shadow-lg transition-all active:scale-95"
        >
          🚨 Reportar Incidente
        </button>
        <button
          onClick={() => setView('authority')}
          className="bg-white hover:bg-gray-100 text-blue-900 font-bold py-4 px-6 rounded-2xl text-lg shadow-lg transition-all active:scale-95"
        >
          🗺️ Panel Autoridades
        </button>
      </div>

      <p className="text-blue-400 text-xs mt-10 text-center">
        Hackathon Kirothon · AWS User Group Chiclayo
      </p>
    </div>
  );
}
