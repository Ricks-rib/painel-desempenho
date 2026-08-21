import express, { type Express } from 'express';
import cors from 'cors';
import { corsOrigins, env } from './config/env.js';
import { prisma } from './db/client.js';
import { logger } from './lib/logger.js';
import { currentUserMiddleware } from './http/current-user.js';
import { errorHandler, notFoundHandler } from './http/errors.js';
import { overviewRouter } from './modules/overview/overview.routes.js';
import { matchesRouter } from './modules/matches/matches.routes.js';
import { playersRouter } from './modules/players/players.routes.js';
import { weaponsRouter } from './modules/weapons/weapons.routes.js';
import { metaRouter } from './modules/meta/meta.routes.js';
import { recommendationsRouter } from './modules/recommendations/recommendations.routes.js';
import { assistantRouter } from './modules/assistant/assistant.routes.js';

/**
 * Montagem da aplicacao.
 *
 * ARQUITETURA: monolito modular. Cada pasta em `modules/` e um dominio com
 * suas rotas, servico e repositorio; nenhum modulo alcanca a tabela de outro
 * -- fala com o servico dele. E a mesma fronteira de um microsservico, sem o
 * custo operacional de rede, deploy e observabilidade distribuida que nao se
 * justifica com um time e uma tela.
 *
 * O criterio para quebrar isso em servicos separados seria organizacional
 * (times distintos donos de dominios distintos) ou de escala real, nao
 * estetico.
 */
export function createApp(): Express {
  const app = express();

  // Confia no proxy reverso para IP real em log. Em producao atras de
  // nginx/App Service; inofensivo em local.
  app.set('trust proxy', 1);
  app.disable('x-powered-by');

  app.use(
    cors({
      // Lista explicita, nao `*`. Mesmo sem credenciais hoje, deixar aberto e
      // uma decisao que ninguem revisita depois.
      origin: corsOrigins,
      methods: ['GET', 'POST'],
    }),
  );

  app.use(express.json({ limit: '256kb' }));
  app.use(requestLogger());

  /**
   * Health check sem dependencia de identidade nem de dados populados: ele
   * precisa responder justamente quando algo esta errado. Um health check que
   * exige a base populada nao diz se o processo esta de pe -- diz se o seed
   * rodou, que e outra pergunta.
   */
  app.get('/api/health', async (_req, res) => {
    try {
      await prisma.$queryRaw`SELECT 1`;
      res.json({ status: 'ok', database: 'up', uptimeSec: Math.round(process.uptime()) });
    } catch (error) {
      logger.error('health check falhou', {
        error: error instanceof Error ? error.message : String(error),
      });
      res.status(503).json({ status: 'degraded', database: 'down' });
    }
  });

  // Da daqui para baixo, toda rota tem identidade resolvida pelo servidor.
  app.use('/api', currentUserMiddleware());

  app.use('/api/meta', metaRouter);
  app.use('/api/overview', overviewRouter);
  app.use('/api/matches', matchesRouter);
  app.use('/api/players', playersRouter);
  app.use('/api/weapons', weaponsRouter);
  app.use('/api/recommendations', recommendationsRouter);
  app.use('/api/assistant', assistantRouter);

  app.use(notFoundHandler);
  app.use(errorHandler);

  return app;
}

/**
 * Log de requisicao com duracao e status.
 *
 * Registrado antes das rotas mas medindo no evento `finish`: e a unica forma
 * de capturar o status real, que so e conhecido depois que a resposta saiu.
 */
function requestLogger() {
  return (req: express.Request, res: express.Response, next: express.NextFunction): void => {
    const startedAt = process.hrtime.bigint();

    res.on('finish', () => {
      const ms = Number(process.hrtime.bigint() - startedAt) / 1_000_000;
      const level = res.statusCode >= 500 ? 'error' : res.statusCode >= 400 ? 'warn' : 'info';

      logger[level](`${req.method} ${req.originalUrl}`, {
        status: res.statusCode,
        ms: Math.round(ms),
      });
    });

    next();
  };
}

export { env };
