import { prisma } from '../../db/client.js';

/**
 * Acesso a dados da Visao Geral.
 *
 * Todas as leituras daqui batem no READ MODEL (player_daily_stats,
 * player_weapon_stats), nunca em match_participants. Essa e a linha divisoria
 * que o projeto inteiro existe para demonstrar: a tela agregada nao toca a
 * tabela transacional.
 *
 * A unica excecao e `fetchSyncStatus`, que consulta `matches` -- de proposito:
 * ele responde "o quao atual e o dado?", e essa pergunta so pode ser
 * respondida pela fonte, nao pela copia agregada.
 */

export interface DailyStatRow {
  playerId: string;
  day: Date;
  matches: number;
  wins: number;
  losses: number;
  draws: number;
  kills: number;
  deaths: number;
  assists: number;
  score: number;
  shotsFired: number;
  shotsHit: number;
  headshots: number;
  damageDealt: number;
  timePlayedSec: number;
  player: { gamertag: string; platform: string; isOwner: boolean };
}

/**
 * Linhas diarias do periodo.
 *
 * NOTA DE ESCALA: com ~50 jogadores e 90 dias sao alguns milhares de linhas, e
 * agrega-las em TypeScript e mais legivel do que espalhar a logica entre SQL e
 * aplicacao. Com dezenas de milhares de jogadores, este metodo passaria a
 * receber `GROUP BY player_id` do banco e devolver ja agregado -- a assinatura
 * nao muda, so o corpo. O read model existe justamente para essa consulta ser
 * barata nos dois cenarios.
 */
export async function fetchDailyStats(
  from: Date,
  to: Date,
  playerId?: string,
): Promise<DailyStatRow[]> {
  return prisma.playerDailyStat.findMany({
    where: {
      day: { gte: from, lte: to },
      ...(playerId ? { playerId } : {}),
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

export interface WeaponStatTotals {
  weaponId: string;
  kills: number;
  shotsFired: number;
  shotsHit: number;
  headshots: number;
  timeUsedSec: number;
  deathsWhileEquipped: number;
  matches: number;
}

/** Totais por arma no periodo. Agregacao feita pelo banco. */
export async function fetchWeaponTotals(
  from: Date,
  to: Date,
  playerId?: string,
): Promise<WeaponStatTotals[]> {
  const grouped = await prisma.playerWeaponStat.groupBy({
    by: ['weaponId'],
    where: {
      day: { gte: from, lte: to },
      ...(playerId ? { playerId } : {}),
    },
    _sum: {
      kills: true,
      shotsFired: true,
      shotsHit: true,
      headshots: true,
      timeUsedSec: true,
      deathsWhileEquipped: true,
      matches: true,
    },
  });

  return grouped.map((row) => ({
    weaponId: row.weaponId,
    kills: row._sum.kills ?? 0,
    shotsFired: row._sum.shotsFired ?? 0,
    shotsHit: row._sum.shotsHit ?? 0,
    headshots: row._sum.headshots ?? 0,
    timeUsedSec: row._sum.timeUsedSec ?? 0,
    deathsWhileEquipped: row._sum.deathsWhileEquipped ?? 0,
    matches: row._sum.matches ?? 0,
  }));
}

export interface SyncSnapshot {
  lastSyncedAt: Date | null;
  lastMatchStartedAt: Date | null;
  matchesLast24h: number;
  totalMatches: number;
  lastRollupAt: Date | null;
  lastRollupStatus: string | null;
}

/**
 * Estado da ingestao. Le a tabela transacional de proposito: a pergunta e
 * "quao atual esta a fonte?", e a copia agregada nao sabe responder isso.
 */
export async function fetchSyncSnapshot(): Promise<SyncSnapshot> {
  const since24h = new Date(Date.now() - 24 * 60 * 60 * 1000);

  const [aggregate, matchesLast24h, totalMatches, lastRollup] = await Promise.all([
    prisma.match.aggregate({ _max: { syncedAt: true, startedAt: true } }),
    prisma.match.count({ where: { syncedAt: { gte: since24h } } }),
    prisma.match.count(),
    prisma.rollupRun.findFirst({
      where: { status: 'SUCCESS' },
      orderBy: { startedAt: 'desc' },
      select: { finishedAt: true, startedAt: true, status: true },
    }),
  ]);

  return {
    lastSyncedAt: aggregate._max.syncedAt,
    lastMatchStartedAt: aggregate._max.startedAt,
    matchesLast24h,
    totalMatches,
    lastRollupAt: lastRollup?.finishedAt ?? lastRollup?.startedAt ?? null,
    lastRollupStatus: lastRollup?.status ?? null,
  };
}

/** Intervalo real coberto pelos dados. Alimenta o seletor de periodo. */
export async function fetchDataRange(): Promise<{ from: Date | null; to: Date | null }> {
  const range = await prisma.match.aggregate({
    _min: { startedAt: true },
    _max: { startedAt: true },
  });
  return { from: range._min.startedAt, to: range._max.startedAt };
}
