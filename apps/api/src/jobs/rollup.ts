import { randomUUID } from 'node:crypto';
import { prisma } from '../db/client.js';
import { logger } from '../lib/logger.js';
import { addDays, dayKey, endOfDay, startOfDay } from '../lib/dates.js';

/**
 * Job de rollup: transacional -> read model.
 *
 * POR QUE ESTE JOB EXISTE
 * -----------------------
 * A Visao Geral pede K/D medio, taxa de vitoria e ranking de top jogadores.
 * Servir isso agregando match_participants a cada carregamento de tela
 * significa varrer a tabela que mais cresce do sistema, na hora em que o
 * usuario esta olhando -- exatamente a carga analitica pesando sobre a carga
 * transacional. O job pre-agrega uma vez; a tela le linhas prontas.
 *
 * O preco: o dashboard passa a ser eventualmente consistente. Por isso a
 * resposta de /api/overview carrega `SyncStatus` -- a tela declara a idade do
 * dado em vez de fingir tempo real.
 *
 * PROPRIEDADES
 * ------------
 * - Idempotente: reprocessar a mesma janela produz o mesmo resultado. Apaga a
 *   janela e reescreve, em vez de somar em cima do que ja existe (somar em
 *   cima e como rollup duplica numero em producao).
 * - Auditavel: cada execucao grava uma linha em rollup_runs com janela,
 *   duracao, linhas escritas e erro. "O numero esta errado" vira consulta,
 *   nao adivinhacao.
 * - Transacional: apagar e reescrever acontecem na mesma transacao, para nao
 *   existir um instante em que o dashboard leia a janela vazia.
 *
 * ONDE ISSO MUDARIA EM PRODUCAO
 * -----------------------------
 * A agregacao aqui e feita em TypeScript, lendo em lotes. Com SQLite local e
 * dezenas de milhares de linhas isso e adequado e legivel. Em Postgres, o
 * corpo do job vira `INSERT INTO ... SELECT ... GROUP BY` (ou uma materialized
 * view com REFRESH CONCURRENTLY), sem trafegar linha para a aplicacao. A forma
 * do job -- janela, idempotencia, auditoria -- e a mesma nos dois casos.
 */

export interface RollupOptions {
  /** Primeiro dia a reprocessar. Padrao: o dia da partida mais antiga. */
  fromDay?: Date;
  /** Ultimo dia a reprocessar. Padrao: hoje. */
  toDay?: Date;
}

export interface RollupResult {
  runId: string;
  fromDay: Date;
  toDay: Date;
  rowsWritten: number;
  durationMs: number;
  dailyRows: number;
  modeRows: number;
  weaponRows: number;
}

/** Tamanho do lote de leitura. Mantem a memoria plana com base grande. */
const BATCH_SIZE = 2_000;

export async function runRollup(options: RollupOptions = {}): Promise<RollupResult> {
  const startedAt = new Date();
  const runId = randomUUID();

  const bounds = await resolveWindow(options);
  const { fromDay, toDay } = bounds;

  await prisma.rollupRun.create({
    data: {
      id: runId,
      startedAt,
      status: 'RUNNING',
      fromDay,
      toDay,
      rowsWritten: 0,
    },
  });

  logger.info('rollup iniciado', { runId, from: dayKey(fromDay), to: dayKey(toDay) });

  try {
    const aggregates = await aggregate(fromDay, toDay);
    const written = await persist(fromDay, toDay, aggregates);

    const durationMs = Date.now() - startedAt.getTime();

    await prisma.rollupRun.update({
      where: { id: runId },
      data: {
        finishedAt: new Date(),
        status: 'SUCCESS',
        rowsWritten: written.total,
        durationMs,
      },
    });

    logger.info('rollup concluido', {
      runId,
      ms: durationMs,
      daily: written.dailyRows,
      mode: written.modeRows,
      weapon: written.weaponRows,
    });

    return {
      runId,
      fromDay,
      toDay,
      rowsWritten: written.total,
      durationMs,
      dailyRows: written.dailyRows,
      modeRows: written.modeRows,
      weaponRows: written.weaponRows,
    };
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    await prisma.rollupRun.update({
      where: { id: runId },
      data: {
        finishedAt: new Date(),
        status: 'FAILED',
        durationMs: Date.now() - startedAt.getTime(),
        error: message.slice(0, 2000),
      },
    });
    logger.error('rollup falhou', { runId, error: message });
    throw error;
  }
}

// ---------------------------------------------------------------------------
// Janela
// ---------------------------------------------------------------------------

async function resolveWindow(options: RollupOptions): Promise<{ fromDay: Date; toDay: Date }> {
  const toDay = startOfDay(options.toDay ?? new Date());

  if (options.fromDay) {
    return { fromDay: startOfDay(options.fromDay), toDay };
  }

  const oldest = await prisma.match.findFirst({
    orderBy: { startedAt: 'asc' },
    select: { startedAt: true },
  });

  return {
    fromDay: startOfDay(oldest?.startedAt ?? addDays(toDay, -30)),
    toDay,
  };
}

// ---------------------------------------------------------------------------
// Agregacao
// ---------------------------------------------------------------------------

/**
 * Campos comuns as duas agregacoes.
 *
 * `damageDealt` fica so no acumulador diario porque player_mode_stats nao tem
 * essa coluna. Modelar isso como heranca (e nao com um `Omit` mais um cast)
 * mantem tipo e runtime dizendo a mesma coisa -- um cast aqui produziria um
 * objeto que carrega o campo em execucao enquanto o tipo jura que ele nao
 * existe, e e assim que se escreve numa coluna que nao esta la.
 */
interface BaseAccumulator {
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
  timePlayedSec: number;
}

interface DailyAccumulator extends BaseAccumulator {
  damageDealt: number;
}

interface ModeAccumulator extends BaseAccumulator {
  mode: string;
}

interface WeaponAccumulator {
  playerId: string;
  weaponId: string;
  day: Date;
  matches: number;
  kills: number;
  deathsWhileEquipped: number;
  shotsFired: number;
  shotsHit: number;
  headshots: number;
  timeUsedSec: number;
}

interface Aggregates {
  daily: Map<string, DailyAccumulator>;
  byMode: Map<string, ModeAccumulator>;
  byWeapon: Map<string, WeaponAccumulator>;
}

async function aggregate(fromDay: Date, toDay: Date): Promise<Aggregates> {
  const daily = new Map<string, DailyAccumulator>();
  const byMode = new Map<string, ModeAccumulator>();
  const byWeapon = new Map<string, WeaponAccumulator>();

  const windowStart = fromDay;
  const windowEnd = endOfDay(toDay);

  let cursor: string | undefined;
  let processed = 0;

  // Leitura paginada por cursor. `skip`/`take` degradam em offset alto porque
  // o banco precisa contar as linhas puladas; cursor mantem custo constante.
  for (;;) {
    const batch = await prisma.matchParticipant.findMany({
      where: { match: { startedAt: { gte: windowStart, lte: windowEnd } } },
      orderBy: { id: 'asc' },
      take: BATCH_SIZE,
      ...(cursor ? { cursor: { id: cursor }, skip: 1 } : {}),
      select: {
        id: true,
        playerId: true,
        result: true,
        kills: true,
        deaths: true,
        assists: true,
        score: true,
        shotsFired: true,
        shotsHit: true,
        headshots: true,
        damageDealt: true,
        timePlayedSec: true,
        match: { select: { startedAt: true, mode: true } },
        weaponUsages: {
          select: {
            weaponId: true,
            kills: true,
            deathsWhileEquipped: true,
            shotsFired: true,
            shotsHit: true,
            headshots: true,
            timeUsedSec: true,
          },
        },
      },
    });

    if (batch.length === 0) break;

    for (const participant of batch) {
      const day = startOfDay(participant.match.startedAt);
      const key = `${participant.playerId}|${day.getTime()}`;

      const dailyRow =
        daily.get(key) ?? { ...emptyBase(participant.playerId, day), damageDealt: 0 };
      applyBase(dailyRow, participant);
      dailyRow.damageDealt += participant.damageDealt;
      daily.set(key, dailyRow);

      const modeKey = `${participant.playerId}|${participant.match.mode}|${day.getTime()}`;
      const modeRow =
        byMode.get(modeKey) ??
        { ...emptyBase(participant.playerId, day), mode: participant.match.mode };
      applyBase(modeRow, participant);
      byMode.set(modeKey, modeRow);

      for (const usage of participant.weaponUsages) {
        const weaponKey = `${participant.playerId}|${usage.weaponId}|${day.getTime()}`;
        const weaponRow =
          byWeapon.get(weaponKey) ??
          ({
            playerId: participant.playerId,
            weaponId: usage.weaponId,
            day,
            matches: 0,
            kills: 0,
            deathsWhileEquipped: 0,
            shotsFired: 0,
            shotsHit: 0,
            headshots: 0,
            timeUsedSec: 0,
          } satisfies WeaponAccumulator);

        weaponRow.matches += 1;
        weaponRow.kills += usage.kills;
        weaponRow.deathsWhileEquipped += usage.deathsWhileEquipped;
        weaponRow.shotsFired += usage.shotsFired;
        weaponRow.shotsHit += usage.shotsHit;
        weaponRow.headshots += usage.headshots;
        weaponRow.timeUsedSec += usage.timeUsedSec;

        byWeapon.set(weaponKey, weaponRow);
      }
    }

    processed += batch.length;
    cursor = batch[batch.length - 1]?.id;
    if (batch.length < BATCH_SIZE) break;
  }

  logger.debug('rollup agregou participacoes', { processed });
  return { daily, byMode, byWeapon };
}

function emptyBase(playerId: string, day: Date): BaseAccumulator {
  return {
    playerId,
    day,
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
    timePlayedSec: 0,
  };
}

type ParticipantRow = {
  result: string;
  kills: number;
  deaths: number;
  assists: number;
  score: number;
  shotsFired: number;
  shotsHit: number;
  headshots: number;
  timePlayedSec: number;
};

function applyBase(target: BaseAccumulator, participant: ParticipantRow): void {
  target.matches += 1;
  if (participant.result === 'WIN') target.wins += 1;
  else if (participant.result === 'LOSS') target.losses += 1;
  else target.draws += 1;

  target.kills += participant.kills;
  target.deaths += participant.deaths;
  target.assists += participant.assists;
  target.score += participant.score;
  target.shotsFired += participant.shotsFired;
  target.shotsHit += participant.shotsHit;
  target.headshots += participant.headshots;
  target.timePlayedSec += participant.timePlayedSec;
}

// ---------------------------------------------------------------------------
// Persistencia
// ---------------------------------------------------------------------------

async function persist(
  fromDay: Date,
  toDay: Date,
  aggregates: Aggregates,
): Promise<{ total: number; dailyRows: number; modeRows: number; weaponRows: number }> {
  const windowStart = fromDay;
  const windowEnd = endOfDay(toDay);
  const range = { gte: windowStart, lte: windowEnd };

  const dailyRows = [...aggregates.daily.values()].map((row) => ({
    id: `pds_${row.playerId}_${dayKey(row.day)}`,
    ...row,
  }));

  const modeRows = [...aggregates.byMode.values()].map((row) => ({
    id: `pms_${row.playerId}_${row.mode}_${dayKey(row.day)}`,
    playerId: row.playerId,
    mode: row.mode,
    day: row.day,
    matches: row.matches,
    wins: row.wins,
    losses: row.losses,
    draws: row.draws,
    kills: row.kills,
    deaths: row.deaths,
    assists: row.assists,
    score: row.score,
    shotsFired: row.shotsFired,
    shotsHit: row.shotsHit,
    headshots: row.headshots,
    timePlayedSec: row.timePlayedSec,
  }));

  const weaponRows = [...aggregates.byWeapon.values()].map((row) => ({
    id: `pws_${row.playerId}_${row.weaponId}_${dayKey(row.day)}`,
    ...row,
  }));

  // Apagar + reescrever na mesma transacao: nunca existe um instante em que o
  // dashboard consiga ler a janela pela metade.
  await prisma.$transaction(
    async (tx) => {
      await tx.playerDailyStat.deleteMany({ where: { day: range } });
      await tx.playerModeStat.deleteMany({ where: { day: range } });
      await tx.playerWeaponStat.deleteMany({ where: { day: range } });

      await createInChunks(dailyRows, (chunk) => tx.playerDailyStat.createMany({ data: chunk }));
      await createInChunks(modeRows, (chunk) => tx.playerModeStat.createMany({ data: chunk }));
      await createInChunks(weaponRows, (chunk) => tx.playerWeaponStat.createMany({ data: chunk }));
    },
    { timeout: 120_000, maxWait: 30_000 },
  );

  return {
    total: dailyRows.length + modeRows.length + weaponRows.length,
    dailyRows: dailyRows.length,
    modeRows: modeRows.length,
    weaponRows: weaponRows.length,
  };
}

/**
 * SQLite tem limite de variaveis por statement (SQLITE_MAX_VARIABLE_NUMBER).
 * Um createMany com milhares de linhas estoura esse limite, entao a escrita
 * vai em blocos.
 */
const CHUNK_SIZE = 400;

async function createInChunks<T>(rows: T[], write: (chunk: T[]) => Promise<unknown>): Promise<void> {
  for (let i = 0; i < rows.length; i += CHUNK_SIZE) {
    await write(rows.slice(i, i + CHUNK_SIZE));
  }
}
