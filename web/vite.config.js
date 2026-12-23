import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// Where the API runs during "npm run dev". In production Express serves both.
const api = process.env.API_TARGET || 'http://localhost:3000';

export default defineConfig({
  plugins: [react()],
  server: {
    proxy: {
      '/api': { target: api, changeOrigin: true },
      '/ws': { target: api, changeOrigin: true, ws: true },
    },
    fs: { allow: ['..'] }, // the cricket rules are shared from ../server/src/cricket
  },
});
