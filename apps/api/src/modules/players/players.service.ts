import {
  GAME_MODE_LABELS,
  accuracy,
  headshotRate,
  killDeathAssistRatio,
  killDeathRatio,
  killsPerMinute,
  round,
  scorePerMinute,
  stdDev,
  winRate,
  type GameMode,
  type ModeBreakdown,
  type Paginated,
  type PlayerDetailResponse,
  type PlayerListItem,
  type Platform,
  type TrendPoint,
  type WeaponBreakdown,
} from '@cod/shared';
import { getCatalog } from '../../db/catalog.js';
import { AppError } from '../../http/errors.js';
import { dayKey } from '../../lib/dates.js';
import type { ResolvedPeriod } from '../../http/validate.js';
import { listMatches } from '../matches/matches.service.js';
import {
  fetchModeStats,
  fetchPlayerWeaponStats,
  fetchPlayersWithActivity,
  fetchRecentParticipations,
  findPlayer,
} from './players.repo.js';

/** Mesmo piso de amostra do ranking da Visao Geral. */
const MIN_MATCHES_FOR_RANKING = 5;

export interface ListPlayersOptions {
  period: ResolvedPeriod;
  search?: string;
  platform?: string;
  page: number;
  pageSize: number;
  sort: 'kd' | 'winRate' | 'scorePerMinute' | 'matches' | 'accuracy';
  order: 'asc' | 'desc';
}

/**
 * Lista de jogadores com estatisticas do periodo.
 *
 * NOTA DE ESCALA (a mesma da Visao Geral, e vale registrar de novo): a
 * agregacao e a ordenacao acontecem na aplicacao, e a paginacao e aplicada
 * depois. Com dezenas de jogadores isso e correto e simples. Com dezenas de
 * milhares, seria errado -- carregaria a base inteira para devolver 25 linhas.
 * A saida nesse cenario e materializar as metricas ja agregadas por periodo
 * (nao so por dia) e deixar o banco ordenar e paginar. A assinatura publica
 * desta funcao nao mudaria.
 */
export async function listPlayers(options: ListPlayersOptions): Promise<Paginated<PlayerListItem>> {
  const rows = await fetchPlayersWithActivity(options.period.from, options.period.to, {
    ...(options.search ? { search: options.search } : {}),
    ...(options.platform ? { platform: options.platform } : {}),
  });

  const byPlayer = new Map<
    string,
    {
      gamertag: string;
      platform: string;
      isOwner: boolean;
      lastDay: Date | null;
      matches: number;
      wins: number;
      losses: number;
      draws: number;
      kills: number;
      deaths: number;
      score: number;
      shotsFired: number;
      shotsHit: number;
      timePlayedSec: number;
    }
  >();

  for (const row of rows) {
    const entry = byPlayer.get(row.playerId) ?? {
      gamertag: row.player.gamertag,
      platform: row.player.platform,
      isOwner: row.player.isOwner,
      lastDay: null as Date | null,
      matches: 0,
      wins: 0,
      losses: 0,
      draws: 0,
      kills: 0,
      deaths: 0,
      score: 0,
      shotsFired: 0,
      shotsHit: 0,
      timePlayedSec: 0,
    };

    entry.matches += row.matches;
    entry.wins += row.wins;
    entry.losses += row.losses;
    entry.draws += row.draws;
    entry.kills += row.kills;
    entry.deaths += row.deaths;
    entry.score += row.score;
    entry.shotsFired += row.shotsFired;
    entry.shotsHit += row.shotsHit;
    entry.timePlayedSec += row.timePlayedSec;
    if (row.matches > 0 && (!entry.lastDay || row.day > entry.lastDay)) entry.lastDay = row.day;

    byPlayer.set(row.playerId, entry);
  }

  const all: PlayerListItem[] = [...byPlayer.entries()].map(([playerId, entry]) => ({
    playerId,
    gamertag: entry.gamertag,
    platform: entry.platform as Platform,
    isOwner: entry.isOwner,
    matches: entry.matches,
    kills: entry.kills,
    deaths: entry.deaths,
    kd: killDeathRatio(entry.kills, entry.deaths),
    winRate: winRate(entry),
    accuracy: accuracy(entry.shotsHit, entry.shotsFired),
    scorePerMinute: scorePerMinute(entry.score, entry.timePlayedSec),
    lastPlayedAt: entry.lastDay?.toISOString() ?? null,
  }));

  const direction = options.order === 'asc' ? 1 : -1;
  all.sort((a, b) => {
    // Jogador abaixo do piso de amostra vai para o fim da lista, sem sumir da
    // listagem: continua sendo um jogador da base, so nao ranqueavel.
    const aRankable = a.matches >= MIN_MATCHES_FOR_RANKING;
    const bRankable = b.matches >= MIN_MATCHES_FOR_RANKING;
    if (aRankable !== bRankable) return aRankable ? -1 : 1;
    return (a[options.sort] - b[options.sort]) * direction;
  });

  const start = (options.page - 1) * options.pageSize;

  return {
    items: all.slice(start, start + options.pageSize),
    page: options.page,
    pageSize: options.pageSize,
    total: all.length,
    totalPages: Math.max(1, Math.ceil(all.length / options.pageSize)),
  };
}

// ---------------------------------------------------------------------------
// Detalhe
// ---------------------------------------------------------------------------

export async function getPlayerDetail(
  playerId: string,
  period: ResolvedPeriod,
): Promise<PlayerDetailResponse> {
  const player = await findPlayer(playerId);
  if (!player) throw AppError.notFound('Jogador', playerId);

  const [dailyRows, modeRows, weaponRows, recentParticipations, catalog, recentMatches] =
    await Promise.all([
      fetchPlayersWithActivity(period.from, period.to, { playerId }),
      fetchModeStats(playerId, period.from, period.to),
      fetchPlayerWeaponStats(playerId, period.from, period.to),
      fetchRecentParticipations(playerId, period.from, period.to),
      getCatalog(),
      listMatches({
        playerId,
        from: period.from,
        to: period.to,
        page: 1,
        pageSize: 10,
        sort: 'startedAt',
        order: 'desc',
      }),
    ]);

  const totals = dailyRows.reduce(
    (acc, row) => ({
      matches: acc.matches + row.matches,
      wins: acc.wins + row.wins,
      losses: acc.losses + row.losses,
      draws: acc.draws + row.draws,
      kills: acc.kills + row.kills,
      deaths: acc.deaths + row.deaths,
      assists: acc.assists + row.assists,
      score: acc.score + row.score,
      shotsFired: acc.shotsFired + row.shotsFired,
      shotsHit: acc.shotsHit + row.shotsHit,
      headshots: acc.headshots + row.headshots,
      timePlayedSec: acc.timePlayedSec + row.timePlayedSec,
    }),
    {
      matches: 0, wins: 0, losses: 0, draws: 0, kills: 0, deaths: 0, assists: 0,
      score: 0, shotsFired: 0, shotsHit: 0, headshots: 0, timePlayedSec: 0,
    },
  );

  // Consistencia: desvio padrao do K/D partida a partida. Precisa do dado
  // transacional -- a media diaria ja apagou a variacao entre partidas.
  const perMatchKd = recentParticipations.map((row) => killDeathRatio(row.kills, row.deaths));

  const trend: TrendPoint[] = dailyRows
    .filter((row) => row.matches > 0)
    .map((row) => ({
      day: dayKey(row.day),
      matches: row.matches,
      kd: killDeathRatio(row.kills, row.deaths),
      winRate: winRate(row),
      accuracy: accuracy(row.shotsHit, row.shotsFired),
      scorePerMinute: scorePerMinute(row.score, row.timePlayedSec),
    }));

  const byMode: ModeBreakdown[] = modeRows
    .map((row) => {
      const sums = row._sum;
      return {
        mode: row.mode as GameMode,
        matches: sums.matches ?? 0,
        wins: sums.wins ?? 0,
        kd: killDeathRatio(sums.kills ?? 0, sums.deaths ?? 0),
        winRate: winRate({
          wins: sums.wins ?? 0,
          losses: sums.losses ?? 0,
          draws: sums.draws ?? 0,
        }),
        accuracy: accuracy(sums.shotsHit ?? 0, sums.shotsFired ?? 0),
        scorePerMinute: scorePerMinute(sums.score ?? 0, sums.timePlayedSec ?? 0),
      };
    })
    .filter((row) => GAME_MODE_LABELS[row.mode] !== undefined)
    .sort((a, b) => b.matches - a.matches);

  const totalWeaponKills = weaponRows.reduce((sum, row) => sum + (row._sum.kills ?? 0), 0);

  const byWeapon: WeaponBreakdown[] = weaponRows
    .map((row) => {
      const weapon = catalog.weapons.get(row.weaponId);
      const sums = row._sum;
      return {
        weaponId: row.weaponId,
        weaponName: weapon?.name ?? 'Arma desconhecida',
        category: weapon?.category ?? 'ASSAULT_RIFLE',
        kills: sums.kills ?? 0,
        matches: sums.matches ?? 0,
        accuracy: accuracy(sums.shotsHit ?? 0, sums.shotsFired ?? 0),
        headshotRate: headshotRate(sums.headshots ?? 0, sums.shotsHit ?? 0),
        killsPerMinute: killsPerMinute(sums.kills ?? 0, sums.timeUsedSec ?? 0),
        usageShare:
          totalWeaponKills > 0 ? round(((sums.kills ?? 0) / totalWeaponKills) * 100, 1) : 0,
      };
    })
    .sort((a, b) => b.kills - a.kills);

  return {
    playerId: player.id,
    gamertag: player.gamertag,
    platform: player.platform as Platform,
    isOwner: player.isOwner,
    memberSince: player.createdAt.toISOString(),
    period: period.info,
    totals: {
      matches: totals.matches,
      wins: totals.wins,
      losses: totals.losses,
      draws: totals.draws,
      kills: totals.kills,
      deaths: totals.deaths,
      assists: totals.assists,
      kd: killDeathRatio(totals.kills, totals.deaths),
      kda: killDeathAssistRatio(totals.kills, totals.deaths, totals.assists),
      winRate: winRate(totals),
      accuracy: accuracy(totals.shotsHit, totals.shotsFired),
      headshotRate: headshotRate(totals.headshots, totals.shotsHit),
      scorePerMinute: scorePerMinute(totals.score, totals.timePlayedSec),
      timePlayedSec: totals.timePlayedSec,
      consistency: stdDev(perMatchKd),
    },
    byMode,
    byWeapon,
    trend,
    recentMatches: recentMatches.items,
  };
}
