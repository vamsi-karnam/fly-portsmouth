import { defineConfig } from 'vite';

export default defineConfig({
  base: './',
  build: {
    target: 'es2022',
    assetsInlineLimit: 0,
    chunkSizeWarningLimit: 900,
  },
  worker: { format: 'es' },
  server: {
    host: '127.0.0.1',
    watch: {
      // The Python environments and raw data hold tens of thousands of files. Watching them starves the server.
      ignored: ['**/.venv*/**', '**/data/**', '**/test-output/**', '**/tools/**', '**/city/*.tmp'],
    },
  },
});
