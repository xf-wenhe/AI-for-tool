import { defineConfig } from 'vite';
export default defineConfig({
  base: './',
  server: { host: '127.0.0.1', port: 5173, strictPort: true, watch: { ignored: ['**/release/**', '**/output/**'] } },
  build: { outDir:'dist', rolldownOptions: { output: {
    manualChunks(id) {
      if (id.includes('node_modules/three/')) return id.includes('three.core.js') ? 'three-core' : 'three-webgl';
    }
  } } }
});
