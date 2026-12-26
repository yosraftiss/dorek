import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  root: 'client',
  plugins: [react()],
  build: { outDir: '../dist', emptyOutDir: true, assetsInlineLimit: 0 } /* pas de police en data: , refusée par la politique de sécurité */,
  server: { port: 5173, proxy: { '/api': 'http://localhost:3000' } }
});
