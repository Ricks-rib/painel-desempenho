import type { RecommendationsResponse } from '@cod/shared';
import { AppError } from '../../http/errors.js';
import { logger } from '../../lib/logger.js';
import type { ResolvedPeriod } from '../../http/validate.js';
import { buildSnapshot } from './snapshot.js';
import { RULES } from './rules.js';
import { narrateAll } from './narrator.js';

/**
 * Orquestracao do motor.
 *
 * A ordem importa e e sempre a mesma:
 *   1. coletar o snapshot (uma vez, uma fonte)
 *   2. rodar todas as regras sobre ele
 *   3. ordenar por score
 *   4. so entao narrar
 *
 * O passo 4 e o ultimo e o unico opcional. Se ele falhar inteiro, os passos 1 a
 * 3 ja produziram uma resposta valida.
 */

/** Teto de recomendacoes exibidas. Uma lista de 20 itens nao e priorizacao. */
const MAX_RECOMMENDATIONS = 8;

export async function buildRecommendations(
  playerId: string,
  period: ResolvedPeriod,
  options: { narrate?: boolean } = {},
): Promise<RecommendationsResponse> {
  const startedAt = Date.now();

  const snapshot = await buildSnapshot(playerId, period);
  if (!snapshot) throw AppError.notFound('Jogador', playerId);

  const hits = [];
  const skipped = [];

  for (const rule of RULES) {
    const output = rule(snapshot);
    hits.push(...output.hits);
    skipped.push(...output.skipped);
  }

  const ranked = hits
    // Desempate por tipo mantem a ordem estavel entre execucoes com o mesmo
    // score -- lista que troca de ordem sozinha parece quebrada.
    .sort((a, b) => b.score - a.score || a.type.localeCompare(b.type))
    .slice(0, MAX_RECOMMENDATIONS);

  const computedInMs = Date.now() - startedAt;

  logger.info('recomendacoes calculadas', {
    jogador: snapshot.gamertag,
    encontradas: hits.length,
    exibidas: ranked.length,
    puladas: skipped.length,
    ms: computedInMs,
  });

  // `narrate=false` permite ao cliente pedir so o calculo -- util para a tela
  // carregar rapido e buscar o texto depois, e para depurar o motor sem o LLM
  // no caminho.
  if (options.narrate === false) {
    return {
      playerId: snapshot.playerId,
      gamertag: snapshot.gamertag,
      period: period.info,
      generatedAt: new Date().toISOString(),
      computedInMs,
      recommendations: ranked,
      skipped,
      narrator: { enabled: false, model: null, status: 'SKIPPED', latencyMs: null },
    };
  }

  const narrated = await narrateAll(ranked);

  return {
    playerId: snapshot.playerId,
    gamertag: snapshot.gamertag,
    period: period.info,
    generatedAt: new Date().toISOString(),
    computedInMs,
    recommendations: narrated.recommendations,
    skipped,
    narrator: narrated.narrator,
  };
}
