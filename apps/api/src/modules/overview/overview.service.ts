import {
  MATCH_RESULTS,
  WEAPON_CATEGORIES,
  accuracy,
  killDeathRatio,
  linearTrend,
  percentChange,
  round,
  scorePerMinute,
  winRate,
  type KpiValue,
  type OverviewResponse,
  type Platform,
  type ResultDistributionSlice,
  type SyncStatus,
  type TopPlayerRow,
  type WeaponCategorySlice,
} from '@cod/shared';
import { getCatalog } from '../../db/catalog.js';
import { minutesSince, previousPeriod } from '../../lib/dates.js';
import type { ResolvedPeriod } from '../../http/validate.js';
import {
  fetchDailyStats,
  fetchSyncSnapshot,
  fetchWeaponTotals,
  type DailyStatRow,
} from './overview.repo.js';

/**
 * Numero minimo de partidas para entrar no ranking.
 *
 * DECISAO DE PRODUTO, e das que mais aparecem em dashboard real: ranquear por
 * razao (K/D) sem piso de amostra coloca no topo quem jogou uma partida e fez
 * 3 kills sem morrer. O ranking passa a medir sorte, nao desempenho. O piso e
 * explicito e devolvido junto com o ranking para a tela poder dizer por que
 * alguem nao aparece.
 */
const MIN_MATCHES_FOR_RANKING = 5;

/** Quantas linhas do topo o dashboard mostra. */
const TOP_PLAYERS_LIMIT = 8;

/** Acima disto, o dado do dashboard e considerado defasado. */
const STALE_THRESHOLD_MINUTES = 90;

export async function buildOverview(
  period: ResolvedPeriod,
  ownerId: string,
): Promise<OverviewResponse> {
  const previous = previousPeriod(period.from, period.to);

  const [currentRows, previousRows, weaponTotals, sync, catalog] = await Promise.all([
    fetchDailyStats(period.from, period.to),
    fetchDailyStats(previous.from, previous.to, ownerId),
    fetchWeaponTotals(period.from, period.to, ownerId),
    fetchSyncSnapshot(),
    getCatalog(),
  ]);

  const ownerRows = currentRows.filter((row) => row.playerId === ownerId);

  const ownerTotals = sumRows(ownerRows);
  const previousTotals = sumRows(previousRows);

  // --- Indicadores do topo -------------------------------------------------
  const kpis = {
    totalMatches: kpi(ownerTotals.matches, previousTotals.matches, 'HIGHER'),
    avgKd: kpi(
      killDeathRatio(ownerTotals.kills, ownerTotals.deaths),
      killDeathRatio(previousTotals.kills, previousTotals.deaths),
      'HIGHER',
    ),
    winRate: kpi(winRate(ownerTotals), winRate(previousTotals), 'HIGHER'),
    scorePerMinute: kpi(
      scorePerMinute(ownerTotals.score, ownerTotals.timePlayedSec),
      scorePerMinute(previousTotals.score, previousTotals.timePlayedSec),
      'HIGHER',
    ),
  };

  // --- Distribuicao de resultados -----------------------------------------
  const resultCounts: Record<string, number> = {
    WIN: ownerTotals.wins,
    LOSS: ownerTotals.losses,
    DRAW: ownerTotals.draws,
  };

  const resultDistribution: ResultDistributionSlice[] = MATCH_RESULTS.map((result) => ({
    result,
    matches: resultCounts[result] ?? 0,
    share:
      ownerTotals.matches > 0
        ? round(((resultCounts[result] ?? 0) / ownerTotals.matches) * 100, 1)
        : 0,
  }));

  // --- Kills por classe de arma -------------------------------------------
  const killsByCategoryMap = new Map<string, number>();
  for (const total of weaponTotals) {
    const weapon = catalog.weapons.get(total.weaponId);
    if (!weapon) continue;
    killsByCategoryMap.set(
      weapon.category,
      (killsByCategoryMap.get(weapon.category) ?? 0) + total.kills,
    );
  }

  const totalCategoryKills = [...killsByCategoryMap.values()].reduce((a, b) => a + b, 0);

  const killsByWeaponCategory: WeaponCategorySlice[] = WEAPON_CATEGORIES.map((category) => ({
    category,
    kills: killsByCategoryMap.get(category) ?? 0,
    share:
      totalCategoryKills > 0
        ? round(((killsByCategoryMap.get(category) ?? 0) / totalCategoryKills) * 100, 1)
        : 0,
  }))
    .filter((slice) => slice.kills > 0)
    .sort((a, b) => b.kills - a.kills);

  // --- Ranking -------------------------------------------------------------
  const ranking = buildRanking(currentRows);
  const ownerRankIndex = ranking.findIndex((row) => row.playerId === ownerId);
  const ownerRank = ownerRankIndex >= 0 ? ownerRankIndex + 1 : null;

  const topPlayers = ranking.slice(0, TOP_PLAYERS_LIMIT);
  // Anexa a linha do dono quando ele esta fora do topo: o usuario nao deveria
  // precisar de outra tela para descobrir a propria posicao.
  if (ownerRank !== null && ownerRank > TOP_PLAYERS_LIMIT) {
    const ownerRow = ranking[ownerRankIndex];
    if (ownerRow) topPlayers.push(ownerRow);
  }

  return {
    period: period.info,
    kpis,
    resultDistribution,
    killsByWeaponCategory,
    sync: buildSyncStatus(sync),
    topPlayers,
    ownerRank,
    rankedPlayers: ranking.length,
  };
}

// ---------------------------------------------------------------------------
// Ranking
// ---------------------------------------------------------------------------

function buildRanking(rows: DailyStatRow[]): TopPlayerRow[] {
  const byPlayer = new Map<
    string,
    {
      gamertag: string;
      platform: string;
      isOwner: boolean;
      totals: ReturnType<typeof emptyTotals>;
      dailyKd: number[];
    }
  >();

  for (const row of rows) {
    const entry =
      byPlayer.get(row.playerId) ??
      {
        gamertag: row.player.gamertag,
        platform: row.player.platform,
        isOwner: row.player.isOwner,
        totals: emptyTotals(),
        dailyKd: [] as number[],
      };

    applyRow(entry.totals, row);
    // Serie diaria para a tendencia. Dias sem partida nao entram: um zero ali
    // seria interpretado como "jogou e foi mal", nao como "nao jogou".
    if (row.matches > 0) entry.dailyKd.push(killDeathRatio(row.kills, row.deaths));

    byPlayer.set(row.playerId, entry);
  }

  return [...byPlayer.entries()]
    .filter(([, entry]) => entry.totals.matches >= MIN_MATCHES_FOR_RANKING)
    .map(([playerId, entry]) => ({
      rank: 0, // preenchido apos a ordenacao
      playerId,
      gamertag: entry.gamertag,
      platform: entry.platform as Platform,
      isOwner: entry.isOwner,
      matches: entry.totals.matches,
      kd: killDeathRatio(entry.totals.kills, entry.totals.deaths),
      winRate: winRate(entry.totals),
      scorePerMinute: scorePerMinute(entry.totals.score, entry.totals.timePlayedSec),
      accuracy: accuracy(entry.totals.shotsHit, entry.totals.shotsFired),
      kdTrend: linearTrend(entry.dailyKd),
    }))
    .sort((a, b) => b.kd - a.kd || b.scorePerMinute - a.scorePerMinute)
    .map((row, index) => ({ ...row, rank: index + 1 }));
}

// ---------------------------------------------------------------------------
// Sincronizacao
// ---------------------------------------------------------------------------

function buildSyncStatus(snapshot: Awaited<ReturnType<typeof fetchSyncSnapshot>>): SyncStatus {
  const staleMinutes = snapshot.lastSyncedAt ? minutesSince(snapshot.lastSyncedAt) : null;

  let status: SyncStatus['status'] = 'NEVER_SYNCED';
  if (staleMinutes !== null) {
    status = staleMinutes <= STALE_THRESHOLD_MINUTES ? 'FRESH' : 'STALE';
  }

  return {
    lastSyncedAt: snapshot.lastSyncedAt?.toISOString() ?? null,
    lastRollupAt: snapshot.lastRollupAt?.toISOString() ?? null,
    matchesSyncedLast24h: snapshot.matchesLast24h,
    totalMatches: snapshot.totalMatches,
    staleMinutes,
    status,
  };
}

// ---------------------------------------------------------------------------
// Somatorios
// ---------------------------------------------------------------------------

function emptyTotals() {
  return {
    matches: 0,
    wins: 0,
    losses: 0,
    draws: 0,
    kills: 0,
    deaths: 0,
    assists: 0,
    score: 0,
    shotsFired: 0,
    shotsHit: 0,
    headshots: 0,
    damageDealt: 0,
    timePlayedSec: 0,
  };
}

type Totals = ReturnType<typeof emptyTotals>;

function applyRow(target: Totals, row: DailyStatRow): void {
  target.matches += row.matches;
  target.wins += row.wins;
  target.losses += row.losses;
  target.draws += row.draws;
  target.kills += row.kills;
  target.deaths += row.deaths;
  target.assists += row.assists;
  target.score += row.score;
  target.shotsFired += row.shotsFired;
  target.shotsHit += row.shotsHit;
  target.headshots += row.headshots;
  target.damageDealt += row.damageDealt;
  target.timePlayedSec += row.timePlayedSec;
}

export function sumRows(rows: DailyStatRow[]): Totals {
  const totals = emptyTotals();
  for (const row of rows) applyRow(totals, row);
  return totals;
}

function kpi(value: number, previousValue: number, betterWhen: KpiValue['betterWhen']): KpiValue {
  return {
    value,
    previousValue,
    changePct: percentChange(value, previousValue),
    betterWhen,
  };
}
