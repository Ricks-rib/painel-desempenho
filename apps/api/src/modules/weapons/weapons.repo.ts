import { prisma } from '../../db/client.js';

/** Totais por arma no periodo, opcionalmente restritos a um jogador. */
export async function fetchWeaponAggregates(from: Date, to: Date, playerId?: string) {
  return prisma.playerWeaponStat.groupBy({
    by: ['weaponId'],
    where: { day: { gte: from, lte: to }, ...(playerId ? { playerId } : {}) },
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
 * Pares (arma, jogador) distintos no periodo -- base do pick rate.
 *
 * O agrupamento e feito pelo banco; a aplicacao so conta os pares. Fazer
 * `COUNT(DISTINCT player_id)` por arma daria uma consulta por arma ou SQL cru;
 * com dezenas de armas e um punhado de milhares de pares, agrupar uma vez e
 * contar em memoria e mais simples e igualmente barato.
 */
export async function fetchWeaponPlayerPairs(from: Date, to: Date) {
  return prisma.playerWeaponStat.groupBy({
    by: ['weaponId', 'playerId'],
    where: { day: { gte: from, lte: to } },
  });
}

/** Jogadores distintos com atividade no periodo -- denominador do pick rate. */
export async function countActivePlayers(from: Date, to: Date): Promise<number> {
  const rows = await prisma.playerDailyStat.groupBy({
    by: ['playerId'],
    where: { day: { gte: from, lte: to }, matches: { gt: 0 } },
  });
  return rows.length;
}

/**
 * Desempenho por loadout de um jogador.
 *
 * Agrupa por (loadout, resultado) em vez de so por loadout: o Prisma nao tem
 * agregacao condicional (`SUM(CASE WHEN result='WIN' ...)`), entao trazer o
 * resultado como chave de agrupamento e recombinar na aplicacao evita cair em
 * SQL cru sem perder a agregacao no banco.
 */
export async function fetchLoadoutAggregates(playerId: string, from: Date, to: Date) {
  return prisma.matchParticipant.groupBy({
    by: ['loadoutId', 'result'],
    where: {
      playerId,
      loadoutId: { not: null },
      match: { startedAt: { gte: from, lte: to } },
    },
    _count: { _all: true },
    _sum: {
      kills: true,
      deaths: true,
      assists: true,
      shotsFired: true,
      shotsHit: true,
      score: true,
      timePlayedSec: true,
    },
  });
}

export async function fetchLoadouts(playerId: string) {
  return prisma.loadout.findMany({
    where: { playerId },
    select: {
      id: true,
      name: true,
      perks: true,
      equipment: true,
      primaryWeaponId: true,
      secondaryWeaponId: true,
    },
  });
}
