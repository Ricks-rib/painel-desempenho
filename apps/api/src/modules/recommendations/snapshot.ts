import type { GameMode, WeaponCategory } from '@cod/shared';
import { accuracy, killDeathRatio, mean, stdDev, winRate } from '@cod/shared';
import { prisma } from '../../db/client.js';
import { getCatalog } from '../../db/catalog.js';
import { dayKey } from '../../lib/dates.js';
import type { ResolvedPeriod } from '../../http/validate.js';
import { fetchLoadoutAggregates, fetchLoadouts } from '../weapons/weapons.repo.js';

/**
 * Fotografia das metricas de um jogador no periodo.
 *
 * As regras do motor de recomendacao sao FUNCOES PURAS sobre este objeto: nao
 * consultam banco, nao chamam API, nao dependem de relogio. Isso tem tres
 * consequencias praticas:
 *
 *  - Testar uma regra e montar um snapshot e chamar a funcao. Nao precisa de
 *    banco nem de fixture de integracao.
 *  - Todas as regras enxergam exatamente os mesmos numeros. Se cada uma
 *    buscasse o que precisa, duas regras poderiam rodar sobre estados
 *    diferentes do banco e produzir conclusoes contraditorias na mesma tela.
 *  - A conta de custo fica visivel: uma coleta, N regras.
 */

export interface WeaponSnapshot {
  weaponId: string;
  name: string;
  category: WeaponCategory;
  kills: number;
  matches: number;
  shotsFired: number;
  shotsHit: number;
  headshots: number;
  timeUsedSec: number;
  accuracy: number;
  /** Precisao esperada da arma para um jogador mediano (0-100). */
  baseAccuracy: number;
  /** Acertos que a arma renderia a um jogador mediano com os mesmos tiros. */
  expectedHits: number;
  /** Fracao das kills do jogador feitas com esta arma (0-1). */
  usageShare: number;
}

export interface ModeSnapshot {
  mode: GameMode;
  matches: number;
  wins: number;
  losses: number;
  draws: number;
  kills: number;
  deaths: number;
  kd: number;
  winRate: number;
  accuracy: number;
  /**
   * Contadores crus por dia com partida, em ordem cronologica.
   *
   * Guarda kills e deaths, NAO o K/D ja dividido: a tendencia precisa somar os
   * numeradores e denominadores antes de dividir, e precisa saber quantas
   * partidas cada dia representa para nao dar a um dia de uma partida o mesmo
   * peso de um dia de oito.
   */
  daily: Array<{ day: string; matches: number; kills: number; deaths: number }>;
}

export interface LoadoutSnapshot {
  loadoutId: string;
  name: string;
  primaryWeaponName: string;
  primaryCategory: WeaponCategory;
  secondaryWeaponName: string;
  perks: string[];
  matches: number;
  kills: number;
  deaths: number;
  kd: number;
  winRate: number;
  accuracy: number;
}

export interface PlayerSnapshot {
  playerId: string;
  gamertag: string;
  period: ResolvedPeriod;

  totals: {
    matches: number;
    wins: number;
    losses: number;
    draws: number;
    kills: number;
    deaths: number;
    kd: number;
    winRate: number;
    accuracy: number;
    shotsFired: number;
    shotsHit: number;
  };

  /**
   * Razao entre os acertos reais do jogador e os que as armas que ele usou
   * renderiam a um jogador mediano.
   *
   * E a chave para comparar precisao entre armas sem cometer o erro obvio:
   * uma sniper tem precisao-base de ~41% e uma SMG de ~19%, entao comparar os
   * dois numeros crus diz apenas qual arma e mais precisa, nao onde o JOGADOR
   * esta pior. Normalizando pela expectativa da arma, e depois pelo proprio
   * patamar do jogador, sobra so a diferenca que interessa.
   */
  performanceRatio: number;

  weapons: WeaponSnapshot[];
  modes: ModeSnapshot[];
  loadouts: LoadoutSnapshot[];

  /** K/D partida a partida (mais recentes primeiro). Base da regularidade. */
  perMatchKd: number[];
  consistency: { mean: number; stdDev: number; coefficient: number };
}

export async function buildSnapshot(
  playerId: string,
  period: ResolvedPeriod,
): Promise<PlayerSnapshot | null> {
  const player = await prisma.player.findUnique({
    where: { id: playerId },
    select: { id: true, gamertag: true },
  });
  if (!player) return null;

  const range = { gte: period.from, lte: period.to };

  const [dailyRows, modeRows, weaponRows, participations, loadouts, loadoutAgg, catalog] =
    await Promise.all([
      prisma.playerDailyStat.findMany({
        where: { playerId, day: range },
        orderBy: { day: 'asc' },
      }),
      prisma.playerModeStat.findMany({
        where: { playerId, day: range },
        orderBy: { day: 'asc' },
      }),
      prisma.playerWeaponStat.groupBy({
        by: ['weaponId'],
        where: { playerId, day: range },
        _sum: {
          matches: true,
          kills: true,
          shotsFired: true,
          shotsHit: true,
          headshots: true,
          timeUsedSec: true,
        },
      }),
      prisma.matchParticipant.findMany({
        where: { playerId, match: { startedAt: range } },
        orderBy: { match: { startedAt: 'desc' } },
        take: 60,
        select: { kills: true, deaths: true },
      }),
      fetchLoadouts(playerId),
      fetchLoadoutAggregates(playerId, period.from, period.to),
      getCatalog(),
    ]);

  // --- Totais ---------------------------------------------------------------
  const totals = dailyRows.reduce(
    (acc, row) => ({
      matches: acc.matches + row.matches,
      wins: acc.wins + row.wins,
      losses: acc.losses + row.losses,
      draws: acc.draws + row.draws,
      kills: acc.kills + row.kills,
      deaths: acc.deaths + row.deaths,
      shotsFired: acc.shotsFired + row.shotsFired,
      shotsHit: acc.shotsHit + row.shotsHit,
    }),
    { matches: 0, wins: 0, losses: 0, draws: 0, kills: 0, deaths: 0, shotsFired: 0, shotsHit: 0 },
  );

  // --- Armas ----------------------------------------------------------------
  const totalKills = weaponRows.reduce((sum, row) => sum + (row._sum.kills ?? 0), 0);

  const weapons: WeaponSnapshot[] = weaponRows
    .map((row) => {
      const weapon = catalog.weapons.get(row.weaponId);
      const sums = row._sum;
      const shotsFired = sums.shotsFired ?? 0;
      const shotsHit = sums.shotsHit ?? 0;
      const base = weapon?.baseAccuracy ?? 0;

      return {
        weaponId: row.weaponId,
        name: weapon?.name ?? 'Arma desconhecida',
        category: weapon?.category ?? ('ASSAULT_RIFLE' as WeaponCategory),
        kills: sums.kills ?? 0,
        matches: sums.matches ?? 0,
        shotsFired,
        shotsHit,
        headshots: sums.headshots ?? 0,
        timeUsedSec: sums.timeUsedSec ?? 0,
        accuracy: accuracy(shotsHit, shotsFired),
        baseAccuracy: Math.round(base * 1000) / 10,
        expectedHits: shotsFired * base,
        usageShare: totalKills > 0 ? (sums.kills ?? 0) / totalKills : 0,
      } satisfies WeaponSnapshot;
    })
    .sort((a, b) => b.kills - a.kills);

  const totalExpectedHits = weapons.reduce((sum, weapon) => sum + weapon.expectedHits, 0);
  const performanceRatio = totalExpectedHits > 0 ? totals.shotsHit / totalExpectedHits : 1;

  // --- Modos ----------------------------------------------------------------
  /**
   * Acumulador separado do formato de saida.
   *
   * Somar contadores num objeto que ja declara os campos DERIVADOS (`kd`,
   * `winRate`, `accuracy`) obriga a reaproveitar esses campos como gaveta
   * temporaria -- e um `winRate` que guarda tiros disparados ate a ultima linha
   * do laco e uma bomba-relogio: qualquer leitura no meio do caminho pega lixo.
   * Acumula-se no que e cru; deriva-se no fim, uma vez.
   */
  interface ModeAccumulator {
    matches: number; wins: number; losses: number; draws: number;
    kills: number; deaths: number; shotsFired: number; shotsHit: number;
    daily: Array<{ day: string; matches: number; kills: number; deaths: number }>;
  }

  const modeBuckets = new Map<string, ModeAccumulator>();

  for (const row of modeRows) {
    const bucket =
      modeBuckets.get(row.mode) ??
      {
        matches: 0, wins: 0, losses: 0, draws: 0, kills: 0, deaths: 0,
        shotsFired: 0, shotsHit: 0, daily: [],
      };

    bucket.matches += row.matches;
    bucket.wins += row.wins;
    bucket.losses += row.losses;
    bucket.draws += row.draws;
    bucket.kills += row.kills;
    bucket.deaths += row.deaths;
    bucket.shotsFired += row.shotsFired;
    bucket.shotsHit += row.shotsHit;

    if (row.matches > 0) {
      bucket.daily.push({
        day: dayKey(row.day),
        matches: row.matches,
        kills: row.kills,
        deaths: row.deaths,
      });
    }

    modeBuckets.set(row.mode, bucket);
  }

  const modes: ModeSnapshot[] = [...modeBuckets.entries()]
    .map(([mode, bucket]) => ({
      mode: mode as GameMode,
      matches: bucket.matches,
      wins: bucket.wins,
      losses: bucket.losses,
      draws: bucket.draws,
      kills: bucket.kills,
      deaths: bucket.deaths,
      kd: killDeathRatio(bucket.kills, bucket.deaths),
      winRate: winRate(bucket),
      accuracy: accuracy(bucket.shotsHit, bucket.shotsFired),
      daily: bucket.daily,
    }))
    .sort((a, b) => b.matches - a.matches);

  // --- Loadouts -------------------------------------------------------------
  interface Bucket {
    matches: number; wins: number; losses: number; draws: number;
    kills: number; deaths: number; shotsFired: number; shotsHit: number;
  }
  const loadoutBuckets = new Map<string, Bucket>();

  for (const row of loadoutAgg) {
    if (!row.loadoutId) continue;
    const bucket =
      loadoutBuckets.get(row.loadoutId) ??
      { matches: 0, wins: 0, losses: 0, draws: 0, kills: 0, deaths: 0, shotsFired: 0, shotsHit: 0 };

    const count = row._count._all;
    bucket.matches += count;
    if (row.result === 'WIN') bucket.wins += count;
    else if (row.result === 'LOSS') bucket.losses += count;
    else bucket.draws += count;

    bucket.kills += row._sum.kills ?? 0;
    bucket.deaths += row._sum.deaths ?? 0;
    bucket.shotsFired += row._sum.shotsFired ?? 0;
    bucket.shotsHit += row._sum.shotsHit ?? 0;

    loadoutBuckets.set(row.loadoutId, bucket);
  }

  const loadoutSnapshots: LoadoutSnapshot[] = loadouts.map((loadout) => {
    const bucket = loadoutBuckets.get(loadout.id);
    const primary = catalog.weapons.get(loadout.primaryWeaponId);
    const secondary = catalog.weapons.get(loadout.secondaryWeaponId);

    return {
      loadoutId: loadout.id,
      name: loadout.name,
      primaryWeaponName: primary?.name ?? 'Arma desconhecida',
      primaryCategory: primary?.category ?? ('ASSAULT_RIFLE' as WeaponCategory),
      secondaryWeaponName: secondary?.name ?? 'Arma desconhecida',
      perks: safeParseArray(loadout.perks),
      matches: bucket?.matches ?? 0,
      kills: bucket?.kills ?? 0,
      deaths: bucket?.deaths ?? 0,
      kd: killDeathRatio(bucket?.kills ?? 0, bucket?.deaths ?? 0),
      winRate: winRate({
        wins: bucket?.wins ?? 0,
        losses: bucket?.losses ?? 0,
        draws: bucket?.draws ?? 0,
      }),
      accuracy: accuracy(bucket?.shotsHit ?? 0, bucket?.shotsFired ?? 0),
    };
  });

  // --- Regularidade ---------------------------------------------------------
  const perMatchKd = participations.map((row) => killDeathRatio(row.kills, row.deaths));
  const kdMean = mean(perMatchKd);
  const kdStdDev = stdDev(perMatchKd);

  return {
    playerId: player.id,
    gamertag: player.gamertag,
    period,
    totals: {
      ...totals,
      kd: killDeathRatio(totals.kills, totals.deaths),
      winRate: winRate(totals),
      accuracy: accuracy(totals.shotsHit, totals.shotsFired),
    },
    performanceRatio,
    weapons,
    modes,
    loadouts: loadoutSnapshots,
    perMatchKd,
    consistency: {
      mean: kdMean,
      stdDev: kdStdDev,
      // Coeficiente de variacao: desvio relativo a media. Um desvio de 0,8 e
      // enorme para quem tem K/D 0,9 e normal para quem tem K/D 3.
      coefficient: kdMean > 0 ? kdStdDev / kdMean : 0,
    },
  };
}

function safeParseArray(raw: string): string[] {
  try {
    const parsed: unknown = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.filter((item): item is string => typeof item === 'string') : [];
  } catch {
    return [];
  }
}
