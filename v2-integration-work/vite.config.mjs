import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { fileURLToPath } from 'node:url';

export default defineConfig({
  root: fileURLToPath(new URL('.', import.meta.url)),
  plugins: [react()],
  publicDir: 'D:/策展课/A8-Tunnel-project-latest-2026-10-09/public',
  build: { copyPublicDir: false },
  server: { host: '127.0.0.1', port: 4178, strictPort: true },
});
