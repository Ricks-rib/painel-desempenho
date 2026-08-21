import { prisma } from '../../db/client.js';

/**
 * Acesso a dados de jogadores.
 *
 * Tudo que e agregado vem do read model. A unica leitura transacional e
 * `fetchRecentParticipations`, usada para calcular consistencia (desvio padrao
 * do K/D partida a partida) -- granularidade que o read model diario nao tem,
 * por definicao. A consulta e limitada a um numero fixo de partidas para nao
 * virar um scan disfarcado.
 */

export interface PlayerRecord {
  id: string;
  gamertag: string;
  platform: string;
  country: string;
  isOwner: boolean;
  createdAt: Date;
}

export async function findPlayer(playerId: string): Promise<PlayerRecord | null> {
  return prisma.player.findUnique({
    where: { id: playerId },
    select: {
      id: true,
      gamertag: true,
      platform: true,
      country: true,
      isOwner: true,
      createdAt: true,
    },
  });
}

export async function findPlayerByGamertag(gamertag: string): Promise<PlayerRecord | null> {
  return prisma.player.findUnique({
    where: { gamertag },
    select: {
      id: true,
      gamertag: true,
      platform: true,
      country: true,
      isOwner: true,
      createdAt: true,
    },
  });
}

/** Estatisticas diarias por modo, do read model. */
export async function fetchModeStats(playerId: string, from: Date, to: Date) {
  return prisma.playerModeStat.groupBy({
    by: ['mode'],
    where: { playerId, day: { gte: from, lte: to } },
    _sum: {
      matches: true,
      wins: true,
      losses: true,
      draws: true,
      kills: true,
      deaths: true,
      assists: true,
      score: true,
      shotsFired: true,
      shotsHit: true,
      headshots: true,
      timePlayedSec: true,
    },
  });
}

/** Estatisticas por arma, do read model. */
export async function fetchPlayerWeaponStats(playerId: string, from: Date, to: Date) {
  return prisma.playerWeaponStat.groupBy({
    by: ['weaponId'],
    where: { playerId, day: { gte: from, lte: to } },
    _sum: {
      matches: true,
      kills: true,
      deathsWhileEquipped: true,
      shotsFired: true,
      shotsHit: true,
      headshots: true,
      timeUsedSec: true,
    },
  });
}

/**
 * Ultimas N participacoes, cru.
 *
 * Serve a metrica de consistencia: o desvio padrao do K/D partida a partida
 * distingue o jogador estavel do jogador que alterna 5 kills e 25 kills com a
 * mesma media. A media sozinha esconde essa diferenca, e e justamente ela que
 * o motor de recomendacao usa para nao reagir a uma unica partida ruim.
 *
 * O `take` fixo e o que impede esta consulta de degradar com o historico.
 */
export async function fetchRecentParticipations(playerId: string, from: Date, to: Date, take = 50) {
  return prisma.matchParticipant.findMany({
    where: { playerId, match: { startedAt: { gte: from, lte: to } } },
    orderBy: { match: { startedAt: 'desc' } },
    take,
    select: {
      kills: true,
      deaths: true,
      result: true,
      match: { select: { startedAt: true, mode: true } },
    },
  });
}

/**
 * Linhas diarias do read model no periodo, com os filtros da listagem.
 * Serve tanto a lista de jogadores quanto a serie de tendencia do detalhe.
 *
 * Sobre `contains`: no SQLite o LIKE ja e insensivel a maiusculas para ASCII,
 * entao a busca por gamertag funciona sem `mode: 'insensitive'` -- que, alias,
 * o provider nem suporta. Em Postgres seria preciso ILIKE ou indice funcional
 * sobre lower(gamertag); e uma das poucas diferencas que a troca de banco
 * traria, e por isso esta anotada aqui e nao descoberta em producao.
 */
export async function fetchPlayersWithActivity(
  from: Date,
  to: Date,
  filters: { search?: string; platform?: string; playerId?: string },
) {
  return prisma.playerDailyStat.findMany({
    where: {
      day: { gte: from, lte: to },
      ...(filters.playerId ? { playerId: filters.playerId } : {}),
      ...(filters.platform || filters.search
        ? {
            player: {
              ...(filters.platform ? { platform: filters.platform } : {}),
              ...(filters.search ? { gamertag: { contains: filters.search } } : {}),
            },
          }
        : {}),
    },
    orderBy: { day: 'asc' },
    select: {
      playerId: true,
      day: true,
      matches: true,
      wins: true,
      losses: true,
      draws: true,
      kills: true,
      deaths: true,
      assists: true,
      score: true,
      shotsFired: true,
      shotsHit: true,
      headshots: true,
      damageDealt: true,
      timePlayedSec: true,
      player: { select: { gamertag: true, platform: true, isOwner: true } },
    },
  });
}
