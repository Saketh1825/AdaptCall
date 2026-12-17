import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// The same isolation headers as the server, so speech recognition can use several CPU cores.
const headers = { 'Cross-Origin-Opener-Policy': 'same-origin', 'Cross-Origin-Embedder-Policy': 'require-corp' };
const api = { target: 'http://localhost:5000', ws: true };

export default defineConfig({
  root: import.meta.dirname,
  plugins: [react()],
  worker: { format: 'es' },
  build: { outDir: 'dist', emptyOutDir: true, target: 'es2022', assetsInlineLimit: 0, chunkSizeWarningLimit: 900 },
  server: { port: 3000, headers, proxy: { '/api': api, '/socket.io': api } },
  optimizeDeps: { exclude: ['@huggingface/transformers'] },
});
