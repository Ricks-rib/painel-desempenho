import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { BrowserRouter } from 'react-router-dom';
import * as TooltipPrimitive from '@radix-ui/react-tooltip';
import { App } from './App';
import { PeriodProvider } from './lib/period';
import { ApiRequestError } from './lib/api';
import './index.css';

/**
 * Configuracao global do cache de servidor.
 *
 * As duas decisoes que importam aqui:
 *
 * 1. `retry` seletivo. Repetir uma requisicao que voltou 400 ou 404 nao muda o
 *    resultado -- o parametro continua invalido, o recurso continua nao
 *    existindo. So faz sentido repetir erro de rede ou 5xx, que sao
 *    transitorios. O padrao (3 tentativas para tudo) transforma um erro de
 *    validacao numa espera de varios segundos antes de a mensagem aparecer.
 *
 * 2. `refetchOnWindowFocus`. Voltar para a aba e o momento em que o usuario
 *    mais precisa do numero atual, e revalidar ai custa uma requisicao. E a
 *    metade barata da estrategia de atualizacao; o polling da Visao Geral e a
 *    outra.
 */
const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      retry: (failureCount, error) => {
        if (error instanceof ApiRequestError) {
          const isTransient = error.status === 0 || error.status >= 500;
          return isTransient && failureCount < 2;
        }
        return failureCount < 2;
      },
      retryDelay: (attempt) => Math.min(1000 * 2 ** attempt, 8000),
      refetchOnWindowFocus: true,
    },
  },
});

const container = document.getElementById('root');
if (!container) throw new Error('Elemento #root nao encontrado no index.html');

createRoot(container).render(
  <StrictMode>
    <QueryClientProvider client={queryClient}>
      <BrowserRouter>
        <PeriodProvider>
          {/* delayDuration reduzido: 700ms de espera padrao faz o tooltip de
              ajuda parecer que nao existe. */}
          <TooltipPrimitive.Provider delayDuration={250}>
            <App />
          </TooltipPrimitive.Provider>
        </PeriodProvider>
      </BrowserRouter>
    </QueryClientProvider>
  </StrictMode>,
);
