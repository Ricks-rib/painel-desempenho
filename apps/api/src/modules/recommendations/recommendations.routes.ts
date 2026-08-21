import { Router } from 'express';
import { z } from 'zod';
import { resolveTargetPlayer } from '../../http/current-user.js';
import { parseQuery, periodSchema, resolvePeriod } from '../../http/validate.js';
import { buildRecommendations } from './recommendations.service.js';

export const recommendationsRouter: Router = Router();

const querySchema = periodSchema.extend({
  playerId: z.string().min(1).max(64).optional(),
  /**
   * `narrate=false` devolve o resultado das regras sem chamar o LLM.
   *
   * Nao usa `booleanQuerySchema` porque aqui o padrao e o inverso: ausente
   * significa "narre". Um helper que forcasse o padrao falso mudaria o
   * comportamento da rota sem ninguem perceber.
   */
  narrate: z
    .enum(['true', 'false', '1', '0'])
    .optional()
    .transform((value) => value !== 'false' && value !== '0'),
});

/**
 * GET /api/recommendations
 *
 * A resposta e sempre completa do ponto de vista do motor de regras. O bloco
 * `narrator` informa se o texto em linguagem natural pode ser gerado, e por que
 * nao, quando for o caso.
 */
recommendationsRouter.get('/', async (req, res, next) => {
  try {
    const query = parseQuery(req, querySchema);
    const period = resolvePeriod(query);

    const result = await buildRecommendations(
      resolveTargetPlayer(req, query.playerId),
      period,
      { narrate: query.narrate },
    );

    res.json(result);
  } catch (error) {
    next(error);
  }
});
