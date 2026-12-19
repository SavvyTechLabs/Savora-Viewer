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
    chunkSizeWarningLimit: 4000,
    rollupOptions: {
      output: {
        manualChunks(id) {
          if (!id.includes('node_modules')) return;
          if (id.includes('@thatopen') || id.includes('three') || id.includes('web-ifc') || id.includes('camera-controls')) return 'engine';
          return 'vendor';
        },
      },
    },
  },
  worker: { format: 'es' },
});
