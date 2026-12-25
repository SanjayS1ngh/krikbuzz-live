import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// Where the API runs during "npm run dev". In production Express serves both.
const api = process.env.API_TARGET || 'http://localhost:3000';

// Writes /sw.js with the list of files the app needs to open offline.
// The 3D scene is left out: it is big, and the app works without it.
function serviceWorker() {
  return {
    name: 'krikbuzz-service-worker',
    apply: 'build',
    generateBundle(_, bundle) {
      const needed = Object.keys(bundle).filter((f) => /(\.(js|css|woff2)|-face-[\w-]+\.webp)$/.test(f) && !f.includes('scene-'));
      const files = ['/', '/favicon.svg', '/manifest.webmanifest', '/icon-192.png', ...needed.map((f) => `/${f}`)];
      const code = readFileSync(new URL('./src/sw.js', import.meta.url), 'utf8');
      const version = createHash('sha256').update(files.join() + code).digest('hex').slice(0, 10);
      this.emitFile({
        type: 'asset',
        fileName: 'sw.js',
        source: code.replace('self.__FILES__', JSON.stringify(files)).replace('self.__VERSION__', JSON.stringify(version)),
      });
    },
  };
}

export default defineConfig({
  plugins: [react(), serviceWorker()],
  server: {
    proxy: {
      '/api': { target: api, changeOrigin: true },
      '/ws': { target: api, changeOrigin: true, ws: true },
    },
    fs: { allow: ['..'] }, // the cricket rules are shared from ../server/src/cricket
  },
});
