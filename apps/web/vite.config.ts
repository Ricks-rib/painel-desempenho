import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));

export default defineConfig({
  plugins: [react(), tailwindcss()],

  resolve: {
    alias: {
      '@': path.resolve(here, 'src'),
    },
  },

  server: {
    port: 5173,
    /**
     * Proxy das chamadas de API para o backend.
     *
     * Com o proxy, o navegador ve tudo na mesma origem (localhost:5173), o que
     * elimina CORS em desenvolvimento e -- mais importante -- faz o frontend
     * chamar caminhos relativos (`/api/...`). Sem isso, a URL absoluta do
     * backend acabaria embutida no bundle e precisaria mudar por ambiente.
     */
    proxy: {
      '/api': {
        target: 'http://localhost:4000',
        changeOrigin: true,
      },
    },
  },

  build: {
    outDir: 'dist',
    sourcemap: true,
  },
});
