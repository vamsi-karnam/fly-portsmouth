import { defineConfig } from 'vite';

export default defineConfig({
  base: './',
  build: {
    target: 'es2022',
    assetsInlineLimit: 0,
    chunkSizeWarningLimit: 900,
    // The minified code has no licence comments, so the full texts go into a file of their own.
    license: { fileName: 'third-party-licences.md' },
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
