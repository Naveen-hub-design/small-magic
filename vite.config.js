import { defineConfig } from 'vite';

export default defineConfig({
  base: './',
  server: {
    host: '127.0.0.1',
    port: 5173,
    strictPort: true
  },
  preview: {
    host: '127.0.0.1',
    port: 4173,
    strictPort: true
  },
  build: {
    target: 'es2022',
    sourcemap: true,
    chunkSizeWarningLimit: 1200,
    rollupOptions: {
      output: {
        manualChunks(id) {
          if (id.includes('three.webgpu') || id.includes('three.tsl')) {
            return 'three-webgpu';
          }
          if (id.includes('node_modules/three')) {
            return 'three-core';
          }
          if (id.includes('@dimforge/rapier3d-compat')) {
            return 'rapier3d';
          }
        }
      }
    }
  }
});
