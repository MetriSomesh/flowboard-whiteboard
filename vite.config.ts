import { defineConfig } from 'vite';

export default defineConfig({
  base: './',
  server: {
    port: 5174,
    host: 'localhost',
  },
  build: {
    target: 'es2020',
    sourcemap: false,
  },
});
