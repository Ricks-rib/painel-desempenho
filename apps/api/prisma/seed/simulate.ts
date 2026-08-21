import type { GameMode, MapSize, MatchResult, Team } from '@cod/shared';
import { GAME_MODES } from '@cod/shared';
import {
  CATEGORY_MAP_AFFINITY,
  MAPS,
  WEAPONS_BY_ID,
  type SeedMap,
  type SeedWeapon,
} from './catalog.js';
import type { SeedLoadout, SeedPlayer } from './players.js';
import { clamp, distributeInteger, type Rng } from './rng.js';

/**
 * Simulador de partidas.
 *
 * O objetivo nao e "gerar numeros aleatorios plausiveis", e gerar numeros
 * INTERNAMENTE CONSISTENTES. Numa base realmente mockada com valores
 * independentes, as mortes do time A nao batem com as kills do time B, a
 * precisao nao guarda relacao com a arma e o placar nao fecha com o scoreboard.
 * Qualquer analise construida em cima disso e teatro.
 *
 * As invariantes mantidas aqui:
 *   - mortes totais do time A == kills totais do time B (e vice-versa)
 *   - em TDM/Kill Confirmed, o placar do time deriva das kills do time
 *   - tiros que acertam derivam das kills e do time-to-kill da arma
 *   - tiros disparados derivam dos acertos e da precisao efetiva (arma x mira)
 *   - a soma das kills por arma de um jogador == as kills do jogador
 */

// ---------------------------------------------------------------------------
// Parametros por modo
// ---------------------------------------------------------------------------

interface ModeConfig {
  /** Duracao media em segundos e desvio. */
  durationMean: number;
  durationStd: number;
  /** Kills por minuto por time, com os dois times em forca media. */
  killsPerMinute: number;
  /** Peso relativo do modo no matchmaking. */
  weight: number;
  /** Preferencia de tamanho de mapa. */
  mapWeights: Record<MapSize, number>;
  /** Como o placar do time e formado. */
  scoring:
    | { kind: 'KILLS'; limit: number }
    | { kind: 'POINTS'; limit: number }
    | { kind: 'ROUNDS'; roundsToWin: number };
  /** Quanto do score individual vem de objetivo, e nao de combate. */
  objectiveWeight: number;
  /** Empate e possivel? Modos por round nao empatam. */
  allowsDraw: boolean;
}

const MODE_CONFIG: Record<GameMode, ModeConfig> = {
  TEAM_DEATHMATCH: {
    durationMean: 470, durationStd: 75, killsPerMinute: 6.4, weight: 26,
    mapWeights: { SMALL: 1.3, MEDIUM: 1.0, LARGE: 0.7 },
    scoring: { kind: 'KILLS', limit: 75 },
    objectiveWeight: 0.05, allowsDraw: true,
  },
  DOMINATION: {
    durationMean: 610, durationStd: 110, killsPerMinute: 5.2, weight: 22,
    mapWeights: { SMALL: 0.8, MEDIUM: 1.2, LARGE: 1.1 },
    scoring: { kind: 'POINTS', limit: 200 },
    objectiveWeight: 0.35, allowsDraw: true,
  },
  HARDPOINT: {
    durationMean: 660, durationStd: 95, killsPerMinute: 5.8, weight: 17,
    mapWeights: { SMALL: 1.1, MEDIUM: 1.2, LARGE: 0.8 },
    scoring: { kind: 'POINTS', limit: 250 },
    objectiveWeight: 0.32, allowsDraw: false,
  },
  SEARCH_AND_DESTROY: {
    durationMean: 890, durationStd: 170, killsPerMinute: 2.3, weight: 15,
    mapWeights: { SMALL: 0.7, MEDIUM: 1.3, LARGE: 1.1 },
    scoring: { kind: 'ROUNDS', roundsToWin: 6 },
    objectiveWeight: 0.28, allowsDraw: false,
  },
  KILL_CONFIRMED: {
    durationMean: 490, durationStd: 80, killsPerMinute: 6.0, weight: 12,
    mapWeights: { SMALL: 1.2, MEDIUM: 1.1, LARGE: 0.7 },
    scoring: { kind: 'KILLS', limit: 75 },
    objectiveWeight: 0.18, allowsDraw: true,
  },
  CONTROL: {
    durationMean: 730, durationStd: 140, killsPerMinute: 4.1, weight: 8,
    mapWeights: { SMALL: 0.9, MEDIUM: 1.2, LARGE: 1.0 },
    scoring: { kind: 'ROUNDS', roundsToWin: 3 },
    objectiveWeight: 0.3, allowsDraw: false,
  },
};

const TEAM_SIZE = 6;

// ---------------------------------------------------------------------------
// Saida
// ---------------------------------------------------------------------------

export interface SimulatedWeaponUsage {
  id: string;
  participantId: string;
  weaponId: string;
  kills: number;
  deathsWhileEquipped: number;
  shotsFired: number;
  shotsHit: number;
  headshots: number;
  timeUsedSec: number;
}

export interface SimulatedParticipant {
  id: string;
  matchId: string;
  playerId: string;
  loadoutId: string;
  team: Team;
  result: MatchResult;
  kills: number;
  deaths: number;
  assists: number;
  score: number;
  damageDealt: number;
  shotsFired: number;
  shotsHit: number;
  headshots: number;
  timePlayedSec: number;
  weaponUsages: SimulatedWeaponUsage[];
}

export interface SimulatedMatch {
  id: string;
  mode: GameMode;
  mapId: string;
  startedAt: Date;
  durationSec: number;
  scoreTeamA: number;
  scoreTeamB: number;
  syncedAt: Date;
  participants: SimulatedParticipant[];
}

// ---------------------------------------------------------------------------
// Estado interno da simulacao de um jogador na partida
// ---------------------------------------------------------------------------

interface Slot {
  player: SeedPlayer;
  loadout: SeedLoadout;
  primary: SeedWeapon;
  secondary: SeedWeapon;
  team: Team;
  /** Desempenho efetivo nesta partida. Todo o resto deriva daqui. */
  form: number;
}

export interface SimulationContext {
  rng: Rng;
  owner: SeedPlayer;
  players: SeedPlayer[];
  /** Inicio da janela simulada; ancora o calculo de deriva por dia. */
  periodStart: Date;
  now: Date;
}

/**
 * Simula uma partida completa.
 * `index` alimenta os ids deterministicos.
 */
export function simulateMatch(
  ctx: SimulationContext,
  index: number,
  startedAt: Date,
  includeOwner: boolean,
): SimulatedMatch {
  const { rng } = ctx;
  const matchId = `mtc_${String(index + 1).padStart(6, '0')}`;

  const mode = rng.weighted<GameMode>([...GAME_MODES], GAME_MODES.map((m) => MODE_CONFIG[m].weight));
  const config = MODE_CONFIG[mode];
  const map = pickMap(rng, config);
  const durationSec = Math.round(
    clamp(rng.normal(config.durationMean, config.durationStd), config.durationMean * 0.55, config.durationMean * 1.5),
  );

  const roster = pickRoster(ctx, includeOwner);
  const slots = assignTeams(ctx, roster, mode, map, startedAt);

  const teamA = slots.filter((slot) => slot.team === 'A');
  const teamB = slots.filter((slot) => slot.team === 'B');
  const strengthA = average(teamA.map((slot) => slot.form));
  const strengthB = average(teamB.map((slot) => slot.form));

  const outcome = decideOutcome(rng, config, strengthA, strengthB);
  const { scoreTeamA, scoreTeamB, winner } = outcome;

  const killVolume = resolveKillVolume(rng, config, durationSec, outcome, strengthA, strengthB);

  const participants = [
    ...buildTeam(ctx, matchId, teamA, teamB, killVolume.teamA, killVolume.teamB, durationSec, mode, map, winner, 'A'),
    ...buildTeam(ctx, matchId, teamB, teamA, killVolume.teamB, killVolume.teamA, durationSec, mode, map, winner, 'B'),
  ];

  return {
    id: matchId,
    mode,
    mapId: map.id,
    startedAt,
    durationSec,
    scoreTeamA,
    scoreTeamB,
    syncedAt: computeSyncedAt(rng, startedAt, durationSec, ctx.now),
    participants,
  };
}

// ---------------------------------------------------------------------------
// Escalacao
// ---------------------------------------------------------------------------

function pickMap(rng: Rng, config: ModeConfig): SeedMap {
  return rng.weighted(MAPS, MAPS.map((map) => config.mapWeights[map.size]));
}

function pickRoster(ctx: SimulationContext, includeOwner: boolean): SeedPlayer[] {
  const { rng, players, owner } = ctx;
  const needed = TEAM_SIZE * 2;

  // Amostragem ponderada por atividade, sem reposicao: jogador mais ativo
  // aparece em mais partidas, como numa base real.
  const pool = [...players];
  const chosen: SeedPlayer[] = includeOwner ? [owner] : [];

  while (chosen.length < needed && pool.length > 0) {
    const picked = rng.weighted(pool, pool.map((player) => player.activity));
    pool.splice(pool.indexOf(picked), 1);
    chosen.push(picked);
  }

  return chosen;
}

/**
 * Divide em times por draft alternado sobre a lista ordenada por habilidade,
 * com um pouco de ruido. E o que um matchmaking real tenta fazer: times
 * equilibrados. Sorteio puro produziria partidas 6x0 demais e uma taxa de
 * vitoria sem informacao.
 */
function assignTeams(
  ctx: SimulationContext,
  roster: SeedPlayer[],
  mode: GameMode,
  map: SeedMap,
  startedAt: Date,
): Slot[] {
  const { rng } = ctx;

  const rated = roster
    .map((player) => ({ player, rating: player.skill * (1 + rng.float(-0.12, 0.12)) }))
    .sort((a, b) => b.rating - a.rating);

  return rated.map((entry, position) => {
    // Draft em serpentina: 0->A, 1->B, 2->B, 3->A, ...
    const team: Team = position % 4 === 0 || position % 4 === 3 ? 'A' : 'B';
    const loadout = pickLoadout(ctx, entry.player, map);
    const primary = weapon(loadout.primaryWeaponId);
    const secondary = weapon(loadout.secondaryWeaponId);

    return {
      player: entry.player,
      loadout,
      primary,
      secondary,
      team,
      form: computeForm(ctx, entry.player, loadout, primary, mode, map, startedAt),
    };
  });
}

function pickLoadout(ctx: SimulationContext, player: SeedPlayer, map: SeedMap): SeedLoadout {
  const { rng } = ctx;
  // O jogador tende a escolher o loadout que combina com o mapa, mas nao
  // sempre -- e essa escolha imperfeita que da material ao motor de
  // recomendacao ("voce continua levando sniper para mapa pequeno").
  const weights = player.loadouts.map((loadout) => {
    const category = weapon(loadout.primaryWeaponId).category;
    return CATEGORY_MAP_AFFINITY[category][map.size] ** 2;
  });
  return rng.weighted(player.loadouts, weights);
}

/**
 * Forma do jogador nesta partida. Composicao multiplicativa de:
 * habilidade base x afinidade com o modo x deriva temporal x afinidade com a
 * classe da arma x adequacao arma/mapa x sinergia do loadout x ruido do dia.
 */
function computeForm(
  ctx: SimulationContext,
  player: SeedPlayer,
  loadout: SeedLoadout,
  primary: SeedWeapon,
  mode: GameMode,
  map: SeedMap,
  startedAt: Date,
): number {
  const { rng, periodStart } = ctx;

  const daysElapsed = (startedAt.getTime() - periodStart.getTime()) / 86_400_000;
  const drift = player.modeDrift[mode] ?? 0;
  const driftFactor = clamp(1 + drift * daysElapsed, 0.55, 1.6);

  const form =
    player.skill *
    player.modeAffinity[mode] *
    driftFactor *
    player.categoryAffinity[primary.category] *
    CATEGORY_MAP_AFFINITY[primary.category][map.size] *
    loadout.synergy *
    Math.exp(rng.normal(0, player.volatility));

  return clamp(form, 0.2, 3.2);
}

// ---------------------------------------------------------------------------
// Placar
// ---------------------------------------------------------------------------

interface Outcome {
  scoreTeamA: number;
  scoreTeamB: number;
  winner: Team | 'DRAW';
  /** Vencedor bateu o limite antes do tempo acabar? Afeta o volume de kills. */
  reachedLimit: boolean;
}

function decideOutcome(rng: Rng, config: ModeConfig, strengthA: number, strengthB: number): Outcome {
  // Logistica sobre a diferenca de forca: partida equilibrada tende a 50/50,
  // diferenca grande quase decide o resultado -- mas nunca de forma absoluta,
  // porque o time pior as vezes ganha.
  const winProbA = 1 / (1 + Math.exp(-3.2 * (strengthA - strengthB)));
  let winner: Team | 'DRAW' = rng.chance(winProbA) ? 'A' : 'B';

  if (config.allowsDraw && rng.chance(0.025)) winner = 'DRAW';

  const margin = Math.abs(strengthA - strengthB);

  if (config.scoring.kind === 'ROUNDS') {
    const target = config.scoring.roundsToWin;
    // Placar do perdedor: mais apertado quando os times sao parelhos.
    const loserRounds = clamp(
      Math.round(rng.normal(target * (0.62 - margin * 0.7), target * 0.22)),
      0,
      target - 1,
    );
    return {
      scoreTeamA: winner === 'A' ? target : loserRounds,
      scoreTeamB: winner === 'B' ? target : loserRounds,
      winner,
      reachedLimit: true,
    };
  }

  const limit = config.scoring.limit;
  const reachedLimit = winner !== 'DRAW' && rng.chance(0.72);

  if (winner === 'DRAW') {
    const tied = Math.round(limit * rng.float(0.55, 0.9));
    return { scoreTeamA: tied, scoreTeamB: tied, winner, reachedLimit: false };
  }

  const winnerScore = reachedLimit ? limit : Math.round(limit * rng.float(0.6, 0.95));
  const gap = clamp(rng.normal(0.28 + margin * 0.5, 0.14), 0.04, 0.75);
  const loserScore = Math.max(1, Math.round(winnerScore * (1 - gap)));

  return {
    scoreTeamA: winner === 'A' ? winnerScore : loserScore,
    scoreTeamB: winner === 'B' ? winnerScore : loserScore,
    winner,
    reachedLimit,
  };
}

/**
 * Quantas kills cada time fez.
 *
 * Em TDM e Kill Confirmed o placar E a contagem de kills (em KC, com desconto:
 * nem toda kill vira confirmacao). Nos demais modos, o volume vem da duracao e
 * do ritmo do modo, ajustado pela forca relativa dos times.
 */
function resolveKillVolume(
  rng: Rng,
  config: ModeConfig,
  durationSec: number,
  outcome: Outcome,
  strengthA: number,
  strengthB: number,
): { teamA: number; teamB: number } {
  if (config.scoring.kind === 'KILLS') {
    // Kill Confirmed: aproximadamente 85% das kills sao confirmadas pela
    // propria equipe, entao houve mais kills do que pontos no placar.
    const confirmRate = config.objectiveWeight > 0.1 ? 0.85 : 1;
    return {
      teamA: Math.round(outcome.scoreTeamA / confirmRate),
      teamB: Math.round(outcome.scoreTeamB / confirmRate),
    };
  }

  const minutes = durationSec / 60;
  const base = config.killsPerMinute * minutes;
  const total = base * (strengthA + strengthB) * 0.5 * rng.float(0.85, 1.15);

  // O time mais forte fica com a maior fatia das kills, mesmo quando perde --
  // ganhar por objetivo com menos kills e situacao normal e desejavel na base.
  const shareA = clamp(0.5 + (strengthA - strengthB) * 0.35, 0.28, 0.72);

  return {
    teamA: Math.max(TEAM_SIZE, Math.round(total * shareA)),
    teamB: Math.max(TEAM_SIZE, Math.round(total * (1 - shareA))),
  };
}

// ---------------------------------------------------------------------------
// Linhas por jogador
// ---------------------------------------------------------------------------

function buildTeam(
  ctx: SimulationContext,
  matchId: string,
  team: Slot[],
  opponents: Slot[],
  teamKills: number,
  opponentKills: number,
  durationSec: number,
  mode: GameMode,
  map: SeedMap,
  winner: Team | 'DRAW',
  side: Team,
): SimulatedParticipant[] {
  const { rng } = ctx;
  const config = MODE_CONFIG[mode];

  // INVARIANTE: as mortes deste time sao exatamente as kills do adversario.
  const teamDeaths = opponentKills;

  const killWeights = team.map((slot) => slot.form * (0.75 + slot.player.aggression * 0.35));
  // Jogador agressivo morre mais; jogador em forma morre menos.
  const deathWeights = team.map((slot) => (slot.player.aggression * 1.15) / Math.sqrt(slot.form));

  const killShares = distributeInteger(teamKills, killWeights);
  const deathShares = distributeInteger(teamDeaths, deathWeights);

  const totalAssists = Math.round(teamKills * rng.float(0.3, 0.48));
  const assistShares = distributeInteger(
    totalAssists,
    team.map((slot) => slot.form * slot.player.objective),
  );

  const result: MatchResult = winner === 'DRAW' ? 'DRAW' : winner === side ? 'WIN' : 'LOSS';

  return team.map((slot, index) => {
    const participantId = `mpt_${matchId.slice(4)}_${side}${index}`;
    const kills = killShares[index] ?? 0;
    const deaths = deathShares[index] ?? 0;
    const assists = assistShares[index] ?? 0;

    // Alguns jogadores entram com a partida em andamento.
    const timePlayedSec = rng.chance(0.08)
      ? Math.round(durationSec * rng.float(0.45, 0.9))
      : durationSec;

    const usages = buildWeaponUsages(ctx, participantId, slot, kills, deaths, timePlayedSec, map);

    const shotsFired = sum(usages.map((usage) => usage.shotsFired));
    const shotsHit = sum(usages.map((usage) => usage.shotsHit));
    const headshots = sum(usages.map((usage) => usage.headshots));

    // Dano: o que matou mais o dano nao letal que sobrou nos acertos.
    const lethalHits = sum(usages.map((usage) => usage.kills * weapon(usage.weaponId).shotsToKill));
    const damageDealt = Math.round(
      kills * 118 + Math.max(shotsHit - lethalHits, 0) * rng.float(18, 30),
    );

    const objectivePoints = Math.round(
      config.objectiveWeight *
        (timePlayedSec / 60) *
        slot.player.objective *
        slot.form *
        rng.float(140, 260),
    );

    const score = kills * 100 + assists * 50 + objectivePoints + (result === 'WIN' ? 250 : 0);

    return {
      id: participantId,
      matchId,
      playerId: slot.player.id,
      loadoutId: slot.loadout.id,
      team: side,
      result,
      kills,
      deaths,
      assists,
      score,
      damageDealt,
      shotsFired,
      shotsHit,
      headshots,
      timePlayedSec,
      weaponUsages: usages,
    };
  });
}

/**
 * Distribui as kills do jogador entre as armas do loadout e deriva tiros,
 * acertos e headshots a partir das caracteristicas de cada arma.
 */
function buildWeaponUsages(
  ctx: SimulationContext,
  participantId: string,
  slot: Slot,
  kills: number,
  deaths: number,
  timePlayedSec: number,
  map: SeedMap,
): SimulatedWeaponUsage[] {
  const { rng } = ctx;

  // Uma arma aparece no maximo uma vez por participacao: a tabela de uso tem
  // unicidade em (participante, arma), e somar o uso da mesma arma em duas
  // linhas tambem falsearia a precisao por arma.
  const byWeapon = new Map<string, { weapon: SeedWeapon; weight: number }>();
  const addWeapon = (candidate: SeedWeapon, weight: number): void => {
    const existing = byWeapon.get(candidate.id);
    if (existing) existing.weight += weight;
    else byWeapon.set(candidate.id, { weapon: candidate, weight });
  };

  addWeapon(slot.primary, rng.float(0.68, 0.86));
  addWeapon(slot.secondary, rng.float(0.05, 0.14));

  // Em ~22% das partidas o jogador pega uma arma do chao.
  if (rng.chance(0.22)) {
    addWeapon(rng.pick([...WEAPONS_BY_ID.values()]), rng.float(0.06, 0.2));
  }

  const entries = [...byWeapon.values()];

  const killSplit = distributeInteger(kills, entries.map((entry) => entry.weight));
  const timeSplit = distributeInteger(timePlayedSec, entries.map((entry) => entry.weight));
  const deathSplit = distributeInteger(deaths, entries.map((entry) => entry.weight));

  return entries
    .map((entry, index) => {
      const weaponKills = killSplit[index] ?? 0;
      const timeUsedSec = timeSplit[index] ?? 0;

      // Precisao efetiva: linha de base da arma x mira do jogador x afinidade
      // do jogador com a classe x adequacao da arma ao mapa.
      const effectiveAccuracy = clamp(
        entry.weapon.baseAccuracy *
          slot.player.aim *
          slot.player.categoryAffinity[entry.weapon.category] *
          (0.85 + CATEGORY_MAP_AFFINITY[entry.weapon.category][map.size] * 0.18) *
          rng.float(0.88, 1.12),
        0.05,
        0.78,
      );

      // Acertos: os que mataram, mais os que so causaram dano. Jogador com
      // mira pior desperdica mais acertos nao letais.
      const wasteFactor = clamp(1.55 - slot.player.aim * 0.35, 1.05, 1.6);
      const lethalHits = weaponKills * entry.weapon.shotsToKill;
      const shotsHit = Math.round(lethalHits * wasteFactor + timeUsedSec * rng.float(0.02, 0.07));
      const shotsFired = Math.max(shotsHit, Math.round(shotsHit / effectiveAccuracy));

      const headshotSkill = clamp(
        entry.weapon.baseHeadshotRate * slot.player.aim * rng.float(0.8, 1.2),
        0.02,
        0.6,
      );

      return {
        id: `mwu_${participantId.slice(4)}_${index}`,
        participantId,
        weaponId: entry.weapon.id,
        kills: weaponKills,
        deathsWhileEquipped: deathSplit[index] ?? 0,
        shotsFired,
        shotsHit,
        headshots: Math.round(shotsHit * headshotSkill),
        timeUsedSec,
      };
    })
    // Arma que nao foi disparada nem usada nao vira linha no banco.
    .filter((usage) => usage.shotsFired > 0 || usage.kills > 0);
}

// ---------------------------------------------------------------------------
// Tempo
// ---------------------------------------------------------------------------

/**
 * Momento em que a partida entrou no sistema.
 *
 * A maioria chega em poucos minutos; uma minoria chega com horas de atraso
 * (falha do ingestor, fila represada). Sem essa cauda, o indicador de
 * sincronizacao da Visao Geral nao teria nada para indicar.
 */
function computeSyncedAt(rng: Rng, startedAt: Date, durationSec: number, now: Date): Date {
  const endedAt = startedAt.getTime() + durationSec * 1000;
  const delayMs = rng.chance(0.9)
    ? rng.int(40, 600) * 1000 // 40s a 10min
    : rng.int(1800, 21_600) * 1000; // 30min a 6h

  return new Date(Math.min(endedAt + delayMs, now.getTime()));
}

/**
 * Sorteia o horario de uma partida com o padrao real de uso: pico a noite,
 * mais volume no fim de semana. Um dashboard com partidas distribuidas
 * uniformemente pelas 24h denuncia dado sintetico de imediato.
 */
export function pickMatchTime(rng: Rng, periodStart: Date, days: number, now: Date): Date {
  for (let attempt = 0; attempt < 50; attempt += 1) {
    const dayOffset = rng.int(0, days - 1);
    const day = new Date(periodStart.getTime() + dayOffset * 86_400_000);
    const weekday = day.getDay();
    const isWeekend = weekday === 0 || weekday === 6;

    // Rejeicao: dias de semana entram com menos frequencia.
    if (!isWeekend && rng.chance(0.35)) continue;

    const hour = rng.weighted(
      [0, 1, 2, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19, 20, 21, 22, 23],
      [3, 2, 1, 1, 2, 2, 3, 4, 4, 4, 5, 6, 8, 12, 18, 22, 24, 20, 12],
    );

    const at = new Date(day);
    at.setHours(hour, rng.int(0, 59), rng.int(0, 59), 0);

    if (at.getTime() <= now.getTime()) return at;
  }

  // Fallback: em algum ponto do periodo, garantidamente no passado.
  return new Date(periodStart.getTime() + rng.float(0, now.getTime() - periodStart.getTime()));
}

// ---------------------------------------------------------------------------
// Utilitarios
// ---------------------------------------------------------------------------

function weapon(id: string): SeedWeapon {
  const found = WEAPONS_BY_ID.get(id);
  if (!found) throw new Error(`Arma inexistente no catalogo: ${id}`);
  return found;
}

function sum(values: number[]): number {
  return values.reduce((a, b) => a + b, 0);
}

function average(values: number[]): number {
  return values.length === 0 ? 0 : sum(values) / values.length;
}
