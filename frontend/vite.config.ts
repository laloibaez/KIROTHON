import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  plugins: [react()],
  server: {
    port: 3000,
  },
  build: {
    outDir: 'dist',
    rollupOptions: {
      // lucide-react tiene >1000 archivos de íconos; limitar lecturas en paralelo
      // evita EMFILE (too many open files) en el build de Amplify.
      maxParallelFileOps: 20,
      output: {
        manualChunks: {
          leaflet: ['leaflet', 'react-leaflet'],
        },
      },
    },
  },
});
