import { createApp } from './app.js';
import { env } from './config/env.js';
import { disconnect, prisma } from './db/client.js';
import { logger } from './lib/logger.js';
import { warmUp } from './ai/ollama.js';

const app = createApp();

const server = app.listen(env.PORT, () => {
  logger.info(`API ouvindo em http://localhost:${env.PORT}`, {
    ambiente: env.NODE_ENV,
    cors: env.CORS_ORIGIN,
  });
});

/**
 * Aviso de base vazia no boot.
 *
 * Nao impede o servidor de subir: a API funcionando com base vazia e um estado
 * valido, e o health check precisa responder de qualquer jeito. Mas descobrir
 * isso por uma tela vazia no navegador custa muito mais tempo do que ler uma
 * linha no log.
 */
void prisma.match
  .count()
  .then((count) => {
    if (count === 0) {
      logger.warn('base vazia -- rode `pnpm db:reset` para popular com dados de exemplo');
    } else {
      logger.info('base carregada', { partidas: count });
    }
  })
  .catch((error: unknown) => {
    logger.error('nao foi possivel consultar a base no boot', {
      error: error instanceof Error ? error.message : String(error),
    });
  });

/**
 * Carrega o modelo local em segundo plano.
 *
 * Sem `await` de proposito: a API precisa aceitar requisicao imediatamente, e
 * nenhuma funcionalidade essencial depende do LLM. Se o Ollama nao estiver no
 * ar, isso registra uma linha no log e o painel funciona normalmente, sem os
 * textos explicativos.
 */
void warmUp();

/**
 * Encerramento gracioso.
 *
 * Sem isto, um Ctrl+C durante uma requisicao deixa conexao de banco pendurada
 * e, com watch em desenvolvimento, a porta ocupada -- aquele "EADDRINUSE" que
 * obriga a matar processo na mao.
 */
let shuttingDown = false;

async function shutdown(signal: string): Promise<void> {
  if (shuttingDown) return;
  shuttingDown = true;

  logger.info('encerrando', { signal });

  server.close(() => {
    logger.debug('servidor HTTP fechado');
  });

  // Teto de tempo: se uma requisicao travar, o processo sai mesmo assim em vez
  // de ficar pendurado para sempre.
  const forceExit = setTimeout(() => {
    logger.warn('encerramento forcado apos timeout');
    process.exit(1);
  }, 8_000);
  forceExit.unref();

  try {
    await disconnect();
  } finally {
    process.exit(0);
  }
}

process.on('SIGINT', () => void shutdown('SIGINT'));
process.on('SIGTERM', () => void shutdown('SIGTERM'));

process.on('unhandledRejection', (reason) => {
  logger.error('promise rejeitada sem tratamento', {
    error: reason instanceof Error ? (reason.stack ?? reason.message) : String(reason),
  });
});
