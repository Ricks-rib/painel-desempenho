import type { GameMode, MatchResult } from '@cod/shared';
import { prisma } from '../../db/client.js';

/**
 * Acesso a dados de partidas.
 *
 * Aqui, ao contrario da Visao Geral, a leitura E na tabela transacional -- e
 * esta certo: a tela de Partidas mostra linha a linha, paginada e filtrada.
 * Nao ha agregacao para pre-calcular, e os indices de match_participants
 * (playerId+matchId, startedAt) atendem exatamente esse padrao de acesso.
 *
 * A regra que separa os dois casos: agregacao vai para o read model, listagem
 * paginada vai na fonte.
 */

export interface MatchListFilters {
  playerId: string;
  from: Date;
  to: Date;
  mode?: GameMode;
  mapId?: string;
  result?: MatchResult;
  page: number;
  pageSize: number;
  sort: 'startedAt' | 'kills' | 'deaths' | 'score';
  order: 'asc' | 'desc';
}

export async function listParticipations(filters: MatchListFilters) {
  const where = {
    playerId: filters.playerId,
    ...(filters.result ? { result: filters.result } : {}),
    match: {
      startedAt: { gte: filters.from, lte: filters.to },
      ...(filters.mode ? { mode: filters.mode } : {}),
      ...(filters.mapId ? { mapId: filters.mapId } : {}),
    },
  };

  const orderBy =
    filters.sort === 'startedAt'
      ? { match: { startedAt: filters.order } }
      : { [filters.sort]: filters.order };

  // count e findMany em paralelo: sao independentes, e serializa-los dobraria
  // a latencia da listagem sem motivo.
  const [total, rows] = await Promise.all([
    prisma.matchParticipant.count({ where }),
    prisma.matchParticipant.findMany({
      where,
      orderBy,
      skip: (filters.page - 1) * filters.pageSize,
      take: filters.pageSize,
      select: {
        team: true,
        result: true,
        kills: true,
        deaths: true,
        assists: true,
        score: true,
        shotsFired: true,
        shotsHit: true,
        timePlayedSec: true,
        match: {
          select: {
            id: true,
            mode: true,
            mapId: true,
            startedAt: true,
            durationSec: true,
            scoreTeamA: true,
            scoreTeamB: true,
          },
        },
        // Apenas a arma mais letal da partida: a listagem mostra uma so, e
        // trazer todas multiplicaria as linhas retornadas por ~2,6 a toa.
        weaponUsages: {
          orderBy: { kills: 'desc' },
          take: 1,
          select: { weaponId: true },
        },
      },
    }),
  ]);

  return { total, rows };
}

export async function findMatchDetail(matchId: string) {
  return prisma.match.findUnique({
    where: { id: matchId },
    select: {
      id: true,
      mode: true,
      mapId: true,
      startedAt: true,
      syncedAt: true,
      durationSec: true,
      scoreTeamA: true,
      scoreTeamB: true,
      participants: {
        orderBy: [{ team: 'asc' }, { score: 'desc' }],
        select: {
          playerId: true,
          team: true,
          result: true,
          kills: true,
          deaths: true,
          assists: true,
          score: true,
          damageDealt: true,
          shotsFired: true,
          shotsHit: true,
          player: { select: { gamertag: true, platform: true, isOwner: true } },
          weaponUsages: {
            orderBy: { kills: 'desc' },
            select: {
              weaponId: true,
              kills: true,
              shotsFired: true,
              shotsHit: true,
              headshots: true,
              timeUsedSec: true,
            },
          },
        },
      },
    },
  });
}
