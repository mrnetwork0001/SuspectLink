import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { fileURLToPath } from 'node:url';

// `vite build` produces the Forge resource in dist/.
// `vite build --mode preview` swaps @forge/bridge for a local stand-in and writes dist-preview/,
// served by scripts/preview-server.js. The stand-in is never part of the deployed bundle.
export default defineConfig(({ mode }) => ({
  base: './',
  plugins: [react()],
  resolve:
    mode === 'preview'
      ? { alias: { '@forge/bridge': fileURLToPath(new URL('./src/preview/bridge.js', import.meta.url)) } }
      : {},
  build: {
    outDir: mode === 'preview' ? 'dist-preview' : 'dist',
    emptyOutDir: true,
  },
}));
