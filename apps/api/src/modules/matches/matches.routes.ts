import { Router } from 'express';
import { z } from 'zod';
import { resolveTargetPlayer } from '../../http/current-user.js';
import {
  gameModeSchema,
  idParamSchema,
  matchResultSchema,
  paginationSchema,
  parseParams,
  parseQuery,
  periodSchema,
  resolvePeriod,
} from '../../http/validate.js';
import { getMatch, listMatches } from './matches.service.js';

export const matchesRouter: Router = Router();

const listQuerySchema = periodSchema.merge(paginationSchema).extend({
  playerId: z.string().min(1).max(64).optional(),
  mode: gameModeSchema.optional(),
  mapId: z.string().min(1).max(64).optional(),
  result: matchResultSchema.optional(),
  sort: z.enum(['startedAt', 'kills', 'deaths', 'score']).default('startedAt'),
  order: z.enum(['asc', 'desc']).default('desc'),
});

/** GET /api/matches -- listagem paginada das partidas do jogador. */
matchesRouter.get('/', async (req, res, next) => {
  try {
    const query = parseQuery(req, listQuerySchema);
    const period = resolvePeriod(query);

    const result = await listMatches({
      // Sem playerId explicito, a listagem e do dono da conta. A resolucao
      // passa pelo middleware de identidade, nunca por leitura direta da query.
      playerId: resolveTargetPlayer(req, query.playerId),
      from: period.from,
      to: period.to,
      ...(query.mode ? { mode: query.mode } : {}),
      ...(query.mapId ? { mapId: query.mapId } : {}),
      ...(query.result ? { result: query.result } : {}),
      page: query.page,
      pageSize: query.pageSize,
      sort: query.sort,
      order: query.order,
    });

    res.json(result);
  } catch (error) {
    next(error);
  }
});

/** GET /api/matches/:id -- placar completo e detalhe de armas do dono. */
matchesRouter.get('/:id', async (req, res, next) => {
  try {
    const { id } = parseParams(req, idParamSchema);
    res.json(await getMatch(id, req.currentUser.playerId));
  } catch (error) {
    next(error);
  }
});
