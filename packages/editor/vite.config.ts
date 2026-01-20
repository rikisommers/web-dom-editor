import { defineConfig } from 'vite';
import { resolve } from 'path';

export default defineConfig({
  build: {
    lib: {
      entry: resolve(__dirname, 'src/index.ts'),
      name: 'WebDomEditor',
      fileName: 'editor',
      formats: ['iife', 'es']
    },
    rollupOptions: {
      output: {
        assetFileNames: 'editor.[ext]'
      }
    }
  },
  server: {
    port: 5173
  }
});
