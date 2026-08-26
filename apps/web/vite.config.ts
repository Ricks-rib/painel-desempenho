import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));

/**
 * Portas configuraveis, com os mesmos padroes de sempre.
 *
 * Este painel e o BCB-dashboard nasceram com as mesmas portas (4000 e 5173).
 * Sao repositorios separados, entao no uso normal isso nao incomoda -- mas
 * quem clonar os dois para comparar sobe um e o outro morre com EADDRINUSE.
 * O alvo do proxy precisava acompanhar: com ele fixo no codigo, mudar `PORT`
 * na API so faria o frontend bater numa porta vazia.
 */
const WEB_PORT = Number(process.env.WEB_PORT ?? 5173);
const API_PORT = Number(process.env.API_PORT ?? 4000);

export default defineConfig({
  plugins: [react(), tailwindcss()],

  resolve: {
    alias: {
      '@': path.resolve(here, 'src'),
    },
  },

  server: {
    port: WEB_PORT,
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
        target: `http://localhost:${API_PORT}`,
        changeOrigin: true,
      },
    },
  },

  build: {
    outDir: 'dist',
    sourcemap: true,
  },
});
