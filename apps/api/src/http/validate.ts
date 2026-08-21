import type { Request } from 'express';
import { z } from 'zod';
import {
  GAME_MODES,
  MATCH_RESULTS,
  PLATFORMS,
  type PeriodInfo,
} from '@cod/shared';
import { addDays, daysBetween, endOfDay, startOfDay } from '../lib/dates.js';
import { AppError } from './errors.js';

/**
 * Validacao na borda.
 *
 * Nada entra no service sem passar por um schema. O valor disso vai alem de
 * "evitar erro": os parametros que chegam do cliente ficam com tipo estreito
 * (GameMode, e nao string), entao o repositorio nao precisa checar de novo e o
 * banco nunca recebe um valor fora do vocabulario do dominio.
 */

export function parseQuery<T extends z.ZodTypeAny>(req: Request, schema: T): z.infer<T> {
  const result = schema.safeParse(req.query);
  if (!result.success) {
    throw AppError.badRequest(
      'Parametros de consulta invalidos',
      result.error.issues.map((issue) => ({
        path: issue.path.join('.'),
        message: issue.message,
      })),
    );
  }
  return result.data;
}

export function parseParams<T extends z.ZodTypeAny>(req: Request, schema: T): z.infer<T> {
  const result = schema.safeParse(req.params);
  if (!result.success) {
    throw AppError.badRequest(
      'Parametros de rota invalidos',
      result.error.issues.map((issue) => ({
        path: issue.path.join('.'),
        message: issue.message,
      })),
    );
  }
  return result.data;
}

export function parseBody<T extends z.ZodTypeAny>(req: Request, schema: T): z.infer<T> {
  const result = schema.safeParse(req.body);
  if (!result.success) {
    throw AppError.badRequest(
      'Corpo da requisicao invalido',
      result.error.issues.map((issue) => ({
        path: issue.path.join('.'),
        message: issue.message,
      })),
    );
  }
  return result.data;
}

// ---------------------------------------------------------------------------
// Blocos reaproveitados
// ---------------------------------------------------------------------------

/** Data no formato YYYY-MM-DD. */
const dayString = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, 'Use o formato YYYY-MM-DD');

export const periodSchema = z.object({
  from: dayString.optional(),
  to: dayString.optional(),
  days: z.coerce.number().int().min(1).max(365).optional(),
});

export const paginationSchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  // Teto explicito: sem ele, `?pageSize=999999` transforma qualquer listagem
  // em negacao de servico gratuita.
  pageSize: z.coerce.number().int().min(1).max(100).default(25),
});

/**
 * Booleano vindo de querystring.
 *
 * NAO usar `z.coerce.boolean()` aqui. Ele aplica `Boolean(valor)`, e em
 * querystring todo valor e string: `Boolean("false")` e `true`. O resultado e
 * um parametro booleano que nunca consegue ser falso -- falha silenciosa, que
 * nao quebra nada e devolve o dado errado.
 *
 * Esta versao le a lista explicita de representacoes textuais aceitas e
 * rejeita o resto, em vez de adivinhar.
 */
export const booleanQuerySchema = z
  .enum(['true', 'false', '1', '0'])
  .optional()
  .transform((value) => value === 'true' || value === '1');

export const gameModeSchema = z.enum(GAME_MODES);
export const matchResultSchema = z.enum(MATCH_RESULTS);
export const platformSchema = z.enum(PLATFORMS);
export const orderSchema = z.enum(['asc', 'desc']).default('desc');

export const idParamSchema = z.object({
  id: z.string().min(1).max(64),
});

// ---------------------------------------------------------------------------
// Periodo
// ---------------------------------------------------------------------------

export interface ResolvedPeriod {
  from: Date;
  to: Date;
  days: number;
  info: PeriodInfo;
}

const DEFAULT_PERIOD_DAYS = 30;

/**
 * Resolve o periodo consultado.
 *
 * Precedencia: `from`/`to` explicitos > `days` > padrao de 30 dias.
 * O intervalo e sempre fechado nas duas pontas em horario local (do inicio do
 * primeiro dia ao fim do ultimo), para que "de 01/08 a 07/08" inclua o dia 07
 * inteiro -- o erro de meia-noite que faz o ultimo dia sumir do grafico.
 */
export function resolvePeriod(query: z.infer<typeof periodSchema>): ResolvedPeriod {
  const now = new Date();

  let from: Date;
  let to: Date;

  if (query.from && query.to) {
    from = startOfDay(parseIsoDay(query.from, 'from'));
    to = endOfDay(parseIsoDay(query.to, 'to'));
  } else if (query.from) {
    from = startOfDay(parseIsoDay(query.from, 'from'));
    to = endOfDay(now);
  } else if (query.to) {
    to = endOfDay(parseIsoDay(query.to, 'to'));
    from = startOfDay(addDays(to, -(query.days ?? DEFAULT_PERIOD_DAYS) + 1));
  } else {
    const days = query.days ?? DEFAULT_PERIOD_DAYS;
    to = endOfDay(now);
    from = startOfDay(addDays(now, -(days - 1)));
  }

  if (from.getTime() > to.getTime()) {
    throw AppError.badRequest('O inicio do periodo e posterior ao fim');
  }

  const days = daysBetween(from, to) + 1;

  return {
    from,
    to,
    days,
    info: { from: from.toISOString(), to: to.toISOString(), days },
  };
}

function parseIsoDay(value: string, field: string): Date {
  const [year, month, day] = value.split('-').map(Number);
  const date = new Date(year ?? 0, (month ?? 1) - 1, day ?? 1);

  if (
    Number.isNaN(date.getTime()) ||
    date.getFullYear() !== year ||
    date.getMonth() !== (month ?? 1) - 1 ||
    date.getDate() !== day
  ) {
    throw AppError.badRequest(`Data invalida em "${field}": ${value}`);
  }

  return date;
}
