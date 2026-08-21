import { Router } from 'express';
import {
  GAME_MODES,
  GAME_MODE_LABELS,
  WEAPON_CATEGORIES,
  WEAPON_CATEGORY_LABELS,
  type MetaResponse,
  type Platform,
} from '@cod/shared';
import { listMaps } from '../../db/catalog.js';
import { prisma } from '../../db/client.js';
import { fetchDataRange } from '../overview/overview.repo.js';

export const metaRouter: Router = Router();

/**
 * GET /api/meta
 *
 * Opcoes dos filtros e identidade do usuario, numa chamada.
 *
 * POR QUE ISTO EXISTE: sem esta rota, o frontend acabaria com listas de modos
 * e mapas escritas a mao em constantes de UI. Elas divergem do banco no
 * primeiro conteudo novo, e o filtro passa a oferecer um modo que nao existe
 * (ou a esconder um que existe). O `dataRange` tambem evita que o seletor de
 * periodo ofereca meses vazios.
 */
metaRouter.get('/', async (req, res, next) => {
  try {
    const [maps, range, owner] = await Promise.all([
      listMaps(),
      fetchDataRange(),
      prisma.player.findUniqueOrThrow({
        where: { id: req.currentUser.playerId },
        select: { id: true, gamertag: true, platform: true },
      }),
    ]);

    const now = new Date();

    const body: MetaResponse = {
      owner: {
        playerId: owner.id,
        gamertag: owner.gamertag,
        platform: owner.platform as Platform,
      },
      modes: GAME_MODES.map((value) => ({ value, label: GAME_MODE_LABELS[value] })),
      maps: maps.map((map) => ({ id: map.id, name: map.name, size: map.size })),
      weaponCategories: WEAPON_CATEGORIES.map((value) => ({
        value,
        label: WEAPON_CATEGORY_LABELS[value],
      })),
      dataRange: {
        from: (range.from ?? now).toISOString(),
        to: (range.to ?? now).toISOString(),
      },
    };

    res.json(body);
  } catch (error) {
    next(error);
  }
});
