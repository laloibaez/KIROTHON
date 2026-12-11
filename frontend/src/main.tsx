import React from 'react';
import ReactDOM from 'react-dom/client';
import App from './App';
import './index.css';
import './hooks/useTheme'; // aplica el tema guardado antes del primer render de React

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>,
);
