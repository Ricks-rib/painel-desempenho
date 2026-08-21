import { Router } from 'express';
import { z } from 'zod';
import {
  idParamSchema,
  paginationSchema,
  parseParams,
  parseQuery,
  periodSchema,
  platformSchema,
  resolvePeriod,
} from '../../http/validate.js';
import { getPlayerDetail, listPlayers } from './players.service.js';

export const playersRouter: Router = Router();

const listQuerySchema = periodSchema.merge(paginationSchema).extend({
  search: z.string().trim().min(1).max(32).optional(),
  platform: platformSchema.optional(),
  sort: z.enum(['kd', 'winRate', 'scorePerMinute', 'matches', 'accuracy']).default('kd'),
  order: z.enum(['asc', 'desc']).default('desc'),
});

/** GET /api/players -- leaderboard filtravel do periodo. */
playersRouter.get('/', async (req, res, next) => {
  try {
    const query = parseQuery(req, listQuerySchema);
    const period = resolvePeriod(query);

    res.json(
      await listPlayers({
        period,
        ...(query.search ? { search: query.search } : {}),
        ...(query.platform ? { platform: query.platform } : {}),
        page: query.page,
        pageSize: query.pageSize,
        sort: query.sort,
        order: query.order,
      }),
    );
  } catch (error) {
    next(error);
  }
});

/** GET /api/players/me -- atalho para o dono da conta. */
playersRouter.get('/me', async (req, res, next) => {
  try {
    const period = resolvePeriod(parseQuery(req, periodSchema));
    res.json(await getPlayerDetail(req.currentUser.playerId, period));
  } catch (error) {
    next(error);
  }
});

/**
 * GET /api/players/:id -- perfil completo.
 *
 * Declarada DEPOIS de /me de proposito: o Express casa rotas na ordem de
 * registro, e se `/:id` viesse primeiro capturaria "me" como um id de jogador.
 */
playersRouter.get('/:id', async (req, res, next) => {
  try {
    const { id } = parseParams(req, idParamSchema);
    const period = resolvePeriod(parseQuery(req, periodSchema));
    res.json(await getPlayerDetail(id, period));
  } catch (error) {
    next(error);
  }
});
