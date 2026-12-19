import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// Savora Viewer 2.0 – Vite configuration.
export default defineConfig({
  plugins: [react()],
  // Base path for GitHub Pages project site: https://<user>.github.io/Savora-Viewer/
  base: '/Savora-Viewer/',
  resolve: {
    alias: {
      // three's TTFLoader imports opentype.js from a CDN; bundle it locally so
      // the viewer works offline and never depends on jsdelivr at startup.
      'https://cdn.jsdelivr.net/npm/opentype.js@1.3.4/+esm': 'opentype.js',
    },
  },
  build: {
    target: 'es2022',
    chunkSizeWarningLimit: 8000,
    // No manualChunks: splitting three / That Open and their dependents into
    // separate hand-picked chunks created a circular chunk import that broke
    // module initialisation order in production ("Cannot access … before
    // initialization"). Rollup's own splitting keeps the order correct.
  },
  worker: { format: 'es' },
});
