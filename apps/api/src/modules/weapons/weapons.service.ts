import {
  accuracy,
  headshotRate,
  killDeathRatio,
  killsPerMinute,
  round,
  winRate,
  type LoadoutRow,
  type WeaponStatsRow,
} from '@cod/shared';
import { getCatalog } from '../../db/catalog.js';
import { logger } from '../../lib/logger.js';
import type { ResolvedPeriod } from '../../http/validate.js';
import {
  countActivePlayers,
  fetchLoadoutAggregates,
  fetchLoadouts,
  fetchWeaponAggregates,
  fetchWeaponPlayerPairs,
} from './weapons.repo.js';

export async function listWeaponStats(
  period: ResolvedPeriod,
  playerId?: string,
): Promise<WeaponStatsRow[]> {
  const [aggregates, pairs, activePlayers, catalog] = await Promise.all([
    fetchWeaponAggregates(period.from, period.to, playerId),
    fetchWeaponPlayerPairs(period.from, period.to),
    countActivePlayers(period.from, period.to),
    getCatalog(),
  ]);

  const playersPerWeapon = new Map<string, number>();
  for (const pair of pairs) {
    playersPerWeapon.set(pair.weaponId, (playersPerWeapon.get(pair.weaponId) ?? 0) + 1);
  }

  return aggregates
    .map((row) => {
      const weapon = catalog.weapons.get(row.weaponId);
      const sums = row._sum;
      const kills = sums.kills ?? 0;
      const deaths = sums.deathsWhileEquipped ?? 0;

      return {
        weaponId: row.weaponId,
        weaponName: weapon?.name ?? 'Arma desconhecida',
        category: weapon?.category ?? 'ASSAULT_RIFLE',
        matches: sums.matches ?? 0,
        kills,
        deaths,
        kd: killDeathRatio(kills, deaths),
        accuracy: accuracy(sums.shotsHit ?? 0, sums.shotsFired ?? 0),
        headshotRate: headshotRate(sums.headshots ?? 0, sums.shotsHit ?? 0),
        killsPerMinute: killsPerMinute(kills, sums.timeUsedSec ?? 0),
        timeUsedSec: sums.timeUsedSec ?? 0,
        pickRate:
          activePlayers > 0
            ? round(((playersPerWeapon.get(row.weaponId) ?? 0) / activePlayers) * 100, 1)
            : 0,
      } satisfies WeaponStatsRow;
    })
    .sort((a, b) => b.kills - a.kills);
}

/**
 * Desempenho por loadout do jogador.
 *
 * Esta e a tela que sustenta a recomendacao "essa combinacao esta com baixo
 * desempenho, considere trocar" -- e o motor de recomendacao consome
 * exatamente estes numeros, nao uma segunda versao deles calculada em outro
 * lugar. Recomendacao que nao bate com a tela que o usuario acabou de ver
 * destroi a confianca no sistema inteiro.
 */
export async function listLoadouts(
  playerId: string,
  period: ResolvedPeriod,
): Promise<LoadoutRow[]> {
  const [loadouts, aggregates, catalog] = await Promise.all([
    fetchLoadouts(playerId),
    fetchLoadoutAggregates(playerId, period.from, period.to),
    getCatalog(),
  ]);

  interface Bucket {
    matches: number;
    wins: number;
    losses: number;
    draws: number;
    kills: number;
    deaths: number;
    shotsFired: number;
    shotsHit: number;
  }

  const buckets = new Map<string, Bucket>();

  for (const row of aggregates) {
    if (!row.loadoutId) continue;
    const bucket =
      buckets.get(row.loadoutId) ??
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

    buckets.set(row.loadoutId, bucket);
  }

  return loadouts
    .map((loadout) => {
      const bucket = buckets.get(loadout.id);
      const primary = catalog.weapons.get(loadout.primaryWeaponId);
      const secondary = catalog.weapons.get(loadout.secondaryWeaponId);

      return {
        loadoutId: loadout.id,
        name: loadout.name,
        primaryWeaponName: primary?.name ?? 'Arma desconhecida',
        primaryCategory: primary?.category ?? 'ASSAULT_RIFLE',
        secondaryWeaponName: secondary?.name ?? 'Arma desconhecida',
        perks: parseJsonArray(loadout.perks, loadout.id, 'perks'),
        equipment: parseJsonArray(loadout.equipment, loadout.id, 'equipment'),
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
      } satisfies LoadoutRow;
    })
    .sort((a, b) => b.matches - a.matches);
}

/**
 * Desserializa os campos JSON do loadout.
 *
 * SQLite nao tem array, entao perks e equipamentos vao como texto JSON. A
 * conversao acontece aqui, na fronteira do repositorio -- o resto do sistema
 * so ve `string[]`. JSON invalido nao derruba a tela: registra e devolve
 * vazio, porque um loadout sem perk listado ainda e util, e uma tela em branco
 * nao e.
 */
function parseJsonArray(raw: string, loadoutId: string, field: string): string[] {
  try {
    const parsed: unknown = JSON.parse(raw);
    if (Array.isArray(parsed)) return parsed.filter((item): item is string => typeof item === 'string');
    logger.warn('campo JSON do loadout nao e array', { loadoutId, field });
    return [];
  } catch {
    logger.warn('campo JSON do loadout invalido', { loadoutId, field });
    return [];
  }
}
