// Configuración de la app — se inyecta en build via variables de entorno Vite
export const API_URL = import.meta.env.VITE_API_URL || 'http://localhost:3001';
export const USER_POOL_ID = import.meta.env.VITE_USER_POOL_ID || '';
export const USER_POOL_CLIENT_ID = import.meta.env.VITE_USER_POOL_CLIENT_ID || '';
