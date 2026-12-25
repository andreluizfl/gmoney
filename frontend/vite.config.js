import { fileURLToPath, URL } from 'node:url';
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

const proxyTarget = process.env.VITE_PROXY_TARGET || 'http://localhost:8000';

export default defineConfig({
  plugins: [react()],
  resolve: {
    alias: {
      '@': fileURLToPath(new URL('./src', import.meta.url)),
    },
  },
  server: {
    host: true,
    port: 5173,
    strictPort: true,
    watch: {
      usePolling: true,
      interval: 300,
    },
    proxy: {
      // changeOrigin: false mantém o header Host original (localhost:5173).
      // Com true, o Django recebe Host: backend:8000 e Origin: localhost:5173,
      // e a checagem de CSRF falha por divergência de origem.
      '/api': { target: proxyTarget, changeOrigin: false },
      '/admin': { target: proxyTarget, changeOrigin: false },
      '/static': { target: proxyTarget, changeOrigin: false },
      '/media': { target: proxyTarget, changeOrigin: false },
    },
  },
});