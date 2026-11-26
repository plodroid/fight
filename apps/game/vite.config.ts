import { defineConfig } from 'vite';

export default defineConfig({
  base: '/fight/',
  define: {
    __BUILD__: JSON.stringify((process.env.GITHUB_SHA || 'local').slice(0, 7)),
  },
  build: { target: 'es2018' },
});
