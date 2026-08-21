/**
 * Seed da base.
 *
 * Roda com `pnpm db:seed` (ou `pnpm db:reset` para recriar o schema antes).
 *
 * O que este script NAO faz: inventar linhas soltas. Ele simula partidas com
 * invariantes (ver prisma/seed/simulate.ts) e depois dispara o mesmo job de
 * rollup que roda em producao. O read model do dashboard nunca e escrito
 * diretamente pelo seed -- se o job tiver um bug, o dashboard mostra o bug, e
 * e assim que se descobre que ele existe.
 */
import { env } from '../src/config/env.js';
import { prisma, disconnect } from '../src/db/client.js';
import { logger } from '../src/lib/logger.js';
import { addDays, dayKey, startOfDay } from '../src/lib/dates.js';
import { runRollup } from '../src/jobs/rollup.js';
import { accuracy, killDeathRatio, winRate } from '@cod/shared';

import { MAPS, WEAPONS, WEAPONS_BY_ID } from './seed/catalog.js';
import { buildOwner, buildPlayers, type SeedPlayer } from './seed/players.js';
import { Rng } from './seed/rng.js';
import { pickMatchTime, simulateMatch, type SimulatedMatch } from './seed/simulate.js';

/** Fracao das partidas em que o dono da conta aparece. */
const OWNER_MATCH_SHARE = 0.36;

/** SQLite limita variaveis por statement; inserts vao em blocos. */
const CHUNK = 300;

async function main(): Promise<void> {
  const startedAt = Date.now();
  const rng = new Rng(env.SEED_RANDOM_SEED);
  const now = new Date();
  const periodStart = startOfDay(addDays(now, -(env.SEED_DAYS - 1)));

  logger.info('seed iniciado', {
    semente: env.SEED_RANDOM_SEED,
    dias: env.SEED_DAYS,
    partidas: env.SEED_MATCHES,
    jogadores: env.SEED_PLAYERS,
  });

  await wipe();
  await seedCatalog();

  // --- Jogadores e loadouts ------------------------------------------------
  const owner = buildOwner(rng, env.SEED_OWNER_GAMERTAG, env.SEED_DAYS);
  const others = buildPlayers(rng, env.SEED_PLAYERS, env.SEED_DAYS);
  const allPlayers = [owner, ...others];

  await seedPlayers(allPlayers);
  logger.info('jogadores gravados', { total: allPlayers.length, dono: owner.gamertag });

  // --- Partidas ------------------------------------------------------------
  const ctx = { rng, owner, players: others, periodStart, now };

  // Ordena os horarios antes de simular: a deriva temporal (jogador piorando
  // em S&D) so faz sentido se as partidas forem geradas em ordem cronologica.
  const schedule = Array.from({ length: env.SEED_MATCHES }, () =>
    pickMatchTime(rng, periodStart, env.SEED_DAYS, now),
  );

  /**
   * Ancora um punhado de partidas nas ultimas horas.
   *
   * A distribuicao por horario tem pico a noite, entao a partida mais recente
   * gerada costuma ser da vespera -- e o indicador de "partidas sincronizadas
   * recentemente" nasceria sempre defasado, sem nunca exercitar o estado
   * atualizado. Um jogador que abre o proprio dashboard normalmente acabou de
   * jogar; esta ancora reproduz isso.
   *
   * A janela comeca em 35 minutos atras para a partida ja ter terminado: uma
   * partida iniciada ha 10 minutos ainda estaria em andamento, e o carimbo de
   * sincronizacao cairia no futuro.
   */
  const recentCount = Math.max(3, Math.round(env.SEED_MATCHES * 0.015));
  for (let i = 0; i < recentCount && i < schedule.length; i += 1) {
    schedule[schedule.length - 1 - i] = new Date(now.getTime() - rng.int(35, 300) * 60_000);
  }

  schedule.sort((a, b) => a.getTime() - b.getTime());

  const ownerMatchCount = Math.round(env.SEED_MATCHES * OWNER_MATCH_SHARE);
  const ownerIndexes = new Set(
    rng.sample(
      Array.from({ length: env.SEED_MATCHES }, (_, index) => index),
      ownerMatchCount,
    ),
  );

  const matches: SimulatedMatch[] = schedule.map((startedAtMatch, index) =>
    simulateMatch(ctx, index, startedAtMatch, ownerIndexes.has(index)),
  );

  await seedMatches(matches);

  // --- Read model ----------------------------------------------------------
  // Mesmo job usado em producao. O seed nao tem atalho para o read model.
  const rollup = await runRollup({ fromDay: periodStart, toDay: startOfDay(now) });

  await report(matches, owner, rollup.rowsWritten, Date.now() - startedAt);
}

// ---------------------------------------------------------------------------
// Limpeza
// ---------------------------------------------------------------------------

/** Ordem inversa das dependencias de chave estrangeira. */
async function wipe(): Promise<void> {
  await prisma.playerWeaponStat.deleteMany();
  await prisma.playerModeStat.deleteMany();
  await prisma.playerDailyStat.deleteMany();
  await prisma.rollupRun.deleteMany();
  await prisma.matchWeaponUsage.deleteMany();
  await prisma.matchParticipant.deleteMany();
  await prisma.match.deleteMany();
  await prisma.loadout.deleteMany();
  await prisma.player.deleteMany();
  await prisma.weapon.deleteMany();
  await prisma.gameMap.deleteMany();
  logger.debug('base limpa');
}

// ---------------------------------------------------------------------------
// Catalogo
// ---------------------------------------------------------------------------

async function seedCatalog(): Promise<void> {
  await prisma.weapon.createMany({
    data: WEAPONS.map((weapon) => ({
      id: weapon.id,
      name: weapon.name,
      category: weapon.category,
      baseAccuracy: weapon.baseAccuracy,
      baseHeadshotRate: weapon.baseHeadshotRate,
      ttkMs: weapon.ttkMs,
      magazineSize: weapon.magazineSize,
      idealRangeM: weapon.idealRangeM,
    })),
  });

  await prisma.gameMap.createMany({
    data: MAPS.map((map) => ({ id: map.id, name: map.name, size: map.size })),
  });

  logger.debug('catalogo gravado', { armas: WEAPONS.length, mapas: MAPS.length });
}

// ---------------------------------------------------------------------------
// Jogadores
// ---------------------------------------------------------------------------

async function seedPlayers(players: SeedPlayer[]): Promise<void> {
  await insertInChunks(
    players.map((player) => ({
      id: player.id,
      gamertag: player.gamertag,
      platform: player.platform,
      country: player.country,
      isOwner: player.isOwner,
      createdAt: player.createdAt,
    })),
    (chunk) => prisma.player.createMany({ data: chunk }),
  );

  const loadouts = players.flatMap((player) =>
    player.loadouts.map((loadout) => ({
      id: loadout.id,
      playerId: player.id,
      name: loadout.name,
      primaryWeaponId: loadout.primaryWeaponId,
      secondaryWeaponId: loadout.secondaryWeaponId,
      // SQLite nao tem array: perks e equipamentos vao como JSON e sao
      // desserializados no repositorio, nunca no controller.
      perks: JSON.stringify(loadout.perks),
      equipment: JSON.stringify(loadout.equipment),
      createdAt: player.createdAt,
    })),
  );

  await insertInChunks(loadouts, (chunk) => prisma.loadout.createMany({ data: chunk }));
  logger.debug('loadouts gravados', { total: loadouts.length });
}

// ---------------------------------------------------------------------------
// Partidas
// ---------------------------------------------------------------------------

async function seedMatches(matches: SimulatedMatch[]): Promise<void> {
  await insertInChunks(
    matches.map((match) => ({
      id: match.id,
      mode: match.mode,
      mapId: match.mapId,
      startedAt: match.startedAt,
      durationSec: match.durationSec,
      scoreTeamA: match.scoreTeamA,
      scoreTeamB: match.scoreTeamB,
      syncedAt: match.syncedAt,
    })),
    (chunk) => prisma.match.createMany({ data: chunk }),
  );

  const participants = matches.flatMap((match) =>
    match.participants.map((participant) => ({
      id: participant.id,
      matchId: participant.matchId,
      playerId: participant.playerId,
      loadoutId: participant.loadoutId,
      team: participant.team,
      result: participant.result,
      kills: participant.kills,
      deaths: participant.deaths,
      assists: participant.assists,
      score: participant.score,
      damageDealt: participant.damageDealt,
      shotsFired: participant.shotsFired,
      shotsHit: participant.shotsHit,
      headshots: participant.headshots,
      timePlayedSec: participant.timePlayedSec,
    })),
  );

  await insertInChunks(participants, (chunk) => prisma.matchParticipant.createMany({ data: chunk }));

  const usages = matches.flatMap((match) =>
    match.participants.flatMap((participant) =>
      participant.weaponUsages.map((usage) => ({
        id: usage.id,
        participantId: usage.participantId,
        weaponId: usage.weaponId,
        kills: usage.kills,
        deathsWhileEquipped: usage.deathsWhileEquipped,
        shotsFired: usage.shotsFired,
        shotsHit: usage.shotsHit,
        headshots: usage.headshots,
        timeUsedSec: usage.timeUsedSec,
      })),
    ),
  );

  await insertInChunks(usages, (chunk) => prisma.matchWeaponUsage.createMany({ data: chunk }));

  logger.info('partidas gravadas', {
    partidas: matches.length,
    participacoes: participants.length,
    usosDeArma: usages.length,
  });
}

// ---------------------------------------------------------------------------
// Relatorio final e verificacoes de sanidade
// ---------------------------------------------------------------------------

async function report(
  matches: SimulatedMatch[],
  owner: SeedPlayer,
  rollupRows: number,
  elapsedMs: number,
): Promise<void> {
  // Verifica a invariante central: as mortes de um time sao as kills do outro.
  const broken = matches.filter((match) => {
    const teamA = match.participants.filter((p) => p.team === 'A');
    const teamB = match.participants.filter((p) => p.team === 'B');
    const killsA = teamA.reduce((sum, p) => sum + p.kills, 0);
    const deathsB = teamB.reduce((sum, p) => sum + p.deaths, 0);
    const killsB = teamB.reduce((sum, p) => sum + p.kills, 0);
    const deathsA = teamA.reduce((sum, p) => sum + p.deaths, 0);
    return killsA !== deathsB || killsB !== deathsA;
  });

  if (broken.length > 0) {
    throw new Error(
      `Invariante quebrada em ${broken.length} partida(s): kills de um time != mortes do outro`,
    );
  }

  // Verifica que a soma das kills por arma bate com as kills do jogador.
  const mismatched = matches
    .flatMap((match) => match.participants)
    .filter((p) => p.weaponUsages.reduce((sum, u) => sum + u.kills, 0) !== p.kills);

  if (mismatched.length > 0) {
    throw new Error(
      `Invariante quebrada em ${mismatched.length} participacao(oes): kills por arma != kills totais`,
    );
  }

  const ownerRows = matches
    .flatMap((match) => match.participants)
    .filter((participant) => participant.playerId === owner.id);

  const totals = ownerRows.reduce(
    (acc, row) => ({
      kills: acc.kills + row.kills,
      deaths: acc.deaths + row.deaths,
      shotsFired: acc.shotsFired + row.shotsFired,
      shotsHit: acc.shotsHit + row.shotsHit,
      wins: acc.wins + (row.result === 'WIN' ? 1 : 0),
      losses: acc.losses + (row.result === 'LOSS' ? 1 : 0),
      draws: acc.draws + (row.result === 'DRAW' ? 1 : 0),
    }),
    { kills: 0, deaths: 0, shotsFired: 0, shotsHit: 0, wins: 0, losses: 0, draws: 0 },
  );

  const range = await prisma.match.aggregate({
    _min: { startedAt: true },
    _max: { startedAt: true },
  });

  const lines = [
    '',
    '  Base gerada',
    '  ' + '-'.repeat(58),
    `  periodo               ${dayKey(range._min.startedAt ?? new Date())} -> ${dayKey(range._max.startedAt ?? new Date())}`,
    `  partidas              ${matches.length}`,
    `  linhas no read model  ${rollupRows}`,
    '',
    `  dono da conta         ${owner.gamertag}`,
    `  partidas do dono      ${ownerRows.length}`,
    `  K/D                   ${killDeathRatio(totals.kills, totals.deaths)}`,
    `  precisao              ${accuracy(totals.shotsHit, totals.shotsFired)}%`,
    `  vitorias              ${winRate(totals)}%  (${totals.wins}V ${totals.losses}D ${totals.draws}E)`,
    '',
    ...diagnoseSignals(matches, owner),
    '  invariantes           OK (mortes x kills, kills por arma)',
    `  tempo total           ${(elapsedMs / 1000).toFixed(1)}s`,
    '',
  ];

  console.log(lines.join('\n'));
}

/**
 * Confere se os desvios plantados em `buildOwner` de fato sobreviveram a
 * simulacao e sao mensuraveis na base.
 *
 * Sem esta verificacao o projeto corre o risco silencioso de o motor de
 * recomendacao nao ter nada verdadeiro para encontrar -- e a saida seria
 * inventar conselho generico, que e exatamente o que o projeto se propoe a
 * nao fazer. Se um sinal sumir depois de mexer no simulador, aparece aqui.
 */
function diagnoseSignals(matches: SimulatedMatch[], owner: SeedPlayer): string[] {
  const ownerRows = matches.map((match) => ({
    match,
    participant: match.participants.find((p) => p.playerId === owner.id),
  }));

  // --- Sinal 1: precisao por classe, contra a linha de base da arma --------
  //
  // Comparar a precisao bruta entre classes nao diz nada: uma sniper tem
  // precisao-base de ~41% e uma SMG de ~19%, entao 32% com sniper e ruim e 28%
  // com SMG e otimo. O que importa e a razao entre o que o jogador acertou e o
  // que a arma leva um jogador mediano a acertar. E por isso que `baseAccuracy`
  // esta na tabela de armas -- o motor de recomendacao compara o jogador com a
  // expectativa da arma, nunca uma arma com outra.
  const byCategory = new Map<
    string,
    { hits: number; fired: number; kills: number; expectedHits: number }
  >();

  for (const { participant } of ownerRows) {
    if (!participant) continue;
    for (const usage of participant.weaponUsages) {
      const weapon = WEAPONS_BY_ID.get(usage.weaponId);
      if (!weapon) continue;
      const acc = byCategory.get(weapon.category) ?? { hits: 0, fired: 0, kills: 0, expectedHits: 0 };
      acc.hits += usage.shotsHit;
      acc.fired += usage.shotsFired;
      acc.kills += usage.kills;
      acc.expectedHits += usage.shotsFired * weapon.baseAccuracy;
      byCategory.set(weapon.category, acc);
    }
  }

  const categoryLines = [...byCategory.entries()]
    .filter(([, acc]) => acc.fired > 0 && acc.expectedHits > 0)
    .map(([category, acc]) => ({
      category,
      acc: accuracy(acc.hits, acc.fired),
      ratio: acc.hits / acc.expectedHits,
      kills: acc.kills,
    }))
    .sort((a, b) => a.ratio - b.ratio)
    .map(
      (row) =>
        `    ${row.category.padEnd(16)} ${String(row.acc).padStart(5)}%   ` +
        `${(row.ratio * 100).toFixed(0).padStart(4)}% do esperado   ${row.kills} kills`,
    );

  // --- Sinal 2: tendencia de K/D em Search & Destroy -----------------------
  const sndRows = ownerRows
    .filter(({ match, participant }) => participant && match.mode === 'SEARCH_AND_DESTROY')
    .sort((a, b) => a.match.startedAt.getTime() - b.match.startedAt.getTime());

  const half = Math.floor(sndRows.length / 2);
  const kdOf = (rows: typeof sndRows): number =>
    killDeathRatio(
      rows.reduce((sum, r) => sum + (r.participant?.kills ?? 0), 0),
      rows.reduce((sum, r) => sum + (r.participant?.deaths ?? 0), 0),
    );

  const sndFirst = kdOf(sndRows.slice(0, half));
  const sndLast = kdOf(sndRows.slice(half));

  // --- Sinal 3: desempenho por loadout -------------------------------------
  const byLoadout = new Map<string, { kills: number; deaths: number; wins: number; total: number }>();
  for (const { participant } of ownerRows) {
    if (!participant) continue;
    const acc = byLoadout.get(participant.loadoutId) ?? { kills: 0, deaths: 0, wins: 0, total: 0 };
    acc.kills += participant.kills;
    acc.deaths += participant.deaths;
    acc.wins += participant.result === 'WIN' ? 1 : 0;
    acc.total += 1;
    byLoadout.set(participant.loadoutId, acc);
  }

  const loadoutLines = [...byLoadout.entries()]
    .map(([id, acc]) => {
      const name = owner.loadouts.find((loadout) => loadout.id === id)?.name ?? id;
      return { name, kd: killDeathRatio(acc.kills, acc.deaths), total: acc.total, wins: acc.wins };
    })
    .sort((a, b) => a.kd - b.kd)
    .map(
      (row) =>
        `    ${row.name.padEnd(22)} K/D ${String(row.kd).padStart(5)}   ${row.total} partidas   ${Math.round((row.wins / row.total) * 100)}% vitorias`,
    );

  return [
    '  Sinais plantados (o que o motor de recomendacao deve encontrar)',
    '  ' + '-'.repeat(58),
    '  precisao por classe de arma:',
    ...categoryLines,
    '',
    `  K/D em Search & Destroy:  ${sndFirst} (1a metade) -> ${sndLast} (2a metade)   ${sndRows.length} partidas`,
    '',
    '  desempenho por loadout:',
    ...loadoutLines,
    '',
  ];
}

// ---------------------------------------------------------------------------

async function insertInChunks<T>(rows: T[], write: (chunk: T[]) => Promise<unknown>): Promise<void> {
  for (let i = 0; i < rows.length; i += CHUNK) {
    await write(rows.slice(i, i + CHUNK));
  }
}

main()
  .catch((error: unknown) => {
    logger.error('seed falhou', {
      error: error instanceof Error ? error.stack ?? error.message : String(error),
    });
    process.exitCode = 1;
  })
  .finally(async () => {
    await disconnect();
  });
