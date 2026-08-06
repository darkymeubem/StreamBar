import { defineConfig } from 'vite';
import { svelte } from '@sveltejs/vite-plugin-svelte';

export default defineConfig({
  plugins: [svelte()],
  // O agent-core serve este build sob /tv (painel do gerente fica na raiz).
  base: '/tv/',
  server: {
    port: 5173,
  },
  build: {
    outDir: '../agent-core/public',
    emptyOutDir: true,
    target: 'es2022',
  },
});
