import { Router } from 'express';
import { z } from 'zod';
import { resolveTargetPlayer } from '../../http/current-user.js';
import {
  booleanQuerySchema,
  parseQuery,
  periodSchema,
  resolvePeriod,
} from '../../http/validate.js';
import { listLoadouts, listWeaponStats } from './weapons.service.js';

export const weaponsRouter: Router = Router();

const weaponsQuerySchema = periodSchema.extend({
  playerId: z.string().min(1).max(64).optional(),
  /** `global=true` traz o meta da base inteira em vez das armas do jogador. */
  global: booleanQuerySchema,
});

/** GET /api/weapons -- estatisticas por arma. */
weaponsRouter.get('/', async (req, res, next) => {
  try {
    const query = parseQuery(req, weaponsQuerySchema);
    const period = resolvePeriod(query);

    const playerId = query.global ? undefined : resolveTargetPlayer(req, query.playerId);
    res.json(await listWeaponStats(period, playerId));
  } catch (error) {
    next(error);
  }
});

const loadoutsQuerySchema = periodSchema.extend({
  playerId: z.string().min(1).max(64).optional(),
});

/** GET /api/weapons/loadouts -- desempenho por loadout. */
weaponsRouter.get('/loadouts', async (req, res, next) => {
  try {
    const query = parseQuery(req, loadoutsQuerySchema);
    const period = resolvePeriod(query);

    res.json(await listLoadouts(resolveTargetPlayer(req, query.playerId), period));
  } catch (error) {
    next(error);
  }
});
