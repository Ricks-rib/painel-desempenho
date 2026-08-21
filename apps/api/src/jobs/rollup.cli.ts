/**
 * Execucao manual do rollup: `pnpm rollup [--days N]`.
 *
 * Em producao isto seria um cron / worker de fila. Manter o job invocavel pela
 * linha de comando desde o inicio e o que permite reprocessar uma janela
 * especifica quando um numero sai errado, sem subir a aplicacao inteira.
 */
import { disconnect } from '../db/client.js';
import { logger } from '../lib/logger.js';
import { addDays, startOfDay } from '../lib/dates.js';
import { runRollup } from './rollup.js';

function parseDays(argv: string[]): number | undefined {
  const index = argv.indexOf('--days');
  if (index === -1) return undefined;
  const value = Number(argv[index + 1]);
  return Number.isFinite(value) && value > 0 ? Math.floor(value) : undefined;
}

async function main(): Promise<void> {
  const days = parseDays(process.argv.slice(2));
  const toDay = startOfDay(new Date());
  const fromDay = days ? addDays(toDay, -(days - 1)) : undefined;

  const result = await runRollup(fromDay ? { fromDay, toDay } : {});

  logger.info('rollup manual finalizado', {
    linhas: result.rowsWritten,
    ms: result.durationMs,
  });
}

main()
  .catch((error: unknown) => {
    logger.error('rollup manual falhou', { error: error instanceof Error ? error.message : String(error) });
    process.exitCode = 1;
  })
  .finally(async () => {
    await disconnect();
  });
