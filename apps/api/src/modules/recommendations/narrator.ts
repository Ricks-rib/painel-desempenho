import type { Narration, Recommendation } from '@cod/shared';
import { env } from '../../config/env.js';
import { logger } from '../../lib/logger.js';
import { chat, checkAvailability, LlmUnavailableError } from '../../ai/ollama.js';

/**
 * Narrador das recomendacoes.
 *
 * ---------------------------------------------------------------------------
 * O QUE O LLM FAZ AQUI, E O QUE ELE NAO FAZ
 * ---------------------------------------------------------------------------
 * FAZ:  transformar um objeto de score, fatores e numeros ja calculados em duas
 *       frases que uma pessoa le sem precisar interpretar tabela.
 *
 * NAO FAZ: decidir o que recomendar, definir prioridade, ordenar, calcular,
 *       arredondar, estimar, comparar periodos ou inferir causa.
 *
 * A diferenca nao e de grau. Quando chega aqui, a recomendacao ja esta pronta e
 * completa: tem titulo, acao, fatores, evidencia e score. Se este modulo
 * devolver `null` para todas elas, a tela continua correta -- fica sem o texto
 * explicativo, e so. E por isso que a falha do LLM e um degrade, nao um erro.
 *
 * O prompt e construido a partir dos numeros que o motor calculou, e o modelo e
 * instruido a nao produzir nenhum outro. E uma mitigacao, nao uma garantia --
 * modelo pequeno as vezes escorrega. As defesas de verdade sao estruturais:
 *
 *   1. Os numeros exibidos na tela vem do objeto `Recommendation`, NAO do texto
 *      narrado. Mesmo que o modelo invente um numero na frase, o card mostra o
 *      valor calculado ao lado.
 *   2. `sanitize` recusa uma narracao que contenha numero ausente do conjunto
 *      de valores fornecidos. Melhor nenhuma narracao que uma errada.
 */

const SYSTEM_PROMPT = `Voce escreve explicacoes curtas para um painel de estatisticas de Call of Duty, em portugues do Brasil.

Voce recebe uma recomendacao JA CALCULADA por um motor de regras. Sua unica tarefa e explicar, em linguagem natural, POR QUE ela apareceu.

REGRAS ABSOLUTAS:
- Use SOMENTE os numeros presentes nos dados fornecidos. Nunca calcule, estime, arredonde ou invente nenhum valor.
- Nao contradiga a acao sugerida nem proponha outra.
- Nao invente causa que nao esteja nos fatores (nada de "provavelmente porque voce joga cansado").
- Nao use saudacao, nao se apresente, nao faca pergunta.

FORMA:
- Duas frases, no maximo 45 palavras no total.
- Segunda pessoa ("voce"), tom direto de analista — nem bajulador nem duro.
- Primeira frase: o que foi observado. Segunda: por que isso importa ou o que fazer.
- Texto corrido, sem markdown, sem lista, sem aspas.`;

/**
 * Enriquece as recomendacoes com narracao.
 *
 * Processa em serie de proposito: um modelo local de 14B com varias geracoes
 * simultaneas disputa a mesma VRAM e fica mais lento no total do que
 * processando uma de cada vez. Paralelismo aqui e uma otimizacao que piora.
 */
export async function narrateAll(
  recommendations: Recommendation[],
  options: { limit?: number } = {},
): Promise<{
  recommendations: Recommendation[];
  narrator: {
    enabled: boolean;
    model: string | null;
    status: Narration['status'];
    latencyMs: number | null;
    reason?: string;
  };
}> {
  if (recommendations.length === 0) {
    return {
      recommendations,
      narrator: { enabled: true, model: env.OLLAMA_MODEL, status: 'SKIPPED', latencyMs: null },
    };
  }

  const availability = await checkAvailability();

  if (!availability.available) {
    logger.warn('narrador indisponivel, seguindo sem texto', { motivo: availability.reason });
    return {
      recommendations: recommendations.map((item) => ({
        ...item,
        narration: {
          text: null,
          status: 'UNAVAILABLE',
          model: null,
          latencyMs: null,
          ...(availability.reason ? { reason: availability.reason } : {}),
        },
      })),
      narrator: {
        enabled: false,
        model: availability.model,
        status: 'UNAVAILABLE',
        latencyMs: null,
        ...(availability.reason ? { reason: availability.reason } : {}),
      },
    };
  }

  // Narrar apenas o topo: o custo e por chamada e as recomendacoes de baixa
  // prioridade raramente sao abertas. As demais continuam completas, so sem
  // texto -- e o card diz isso.
  const limit = options.limit ?? 5;
  const startedAt = Date.now();
  const narrated: Recommendation[] = [];

  for (const [index, recommendation] of recommendations.entries()) {
    if (index >= limit) {
      narrated.push({
        ...recommendation,
        narration: {
          text: null,
          status: 'SKIPPED',
          model: null,
          latencyMs: null,
          reason: 'Narracao gerada apenas para as recomendacoes de maior prioridade.',
        },
      });
      continue;
    }

    narrated.push({ ...recommendation, narration: await narrateOne(recommendation) });
  }

  const successes = narrated.filter((item) => item.narration.status === 'OK').length;

  return {
    recommendations: narrated,
    narrator: {
      enabled: true,
      model: env.OLLAMA_MODEL,
      status: successes > 0 ? 'OK' : 'UNAVAILABLE',
      latencyMs: Date.now() - startedAt,
    },
  };
}

async function narrateOne(recommendation: Recommendation): Promise<Narration> {
  try {
    const result = await chat({
      messages: [
        { role: 'system', content: SYSTEM_PROMPT },
        { role: 'user', content: buildPrompt(recommendation) },
      ],
      temperature: 0.15,
      maxTokens: 160,
      // Generoso porque a primeira chamada apos ociosidade pode ainda pagar o
      // carregamento do modelo, mesmo com warm-up no boot. Estourar aqui
      // custaria a narracao do item mais importante da lista.
      timeoutMs: 60_000,
    });

    const text = sanitize(result.content, recommendation);

    if (!text) {
      return {
        text: null,
        status: 'UNAVAILABLE',
        model: result.model,
        latencyMs: result.latencyMs,
        reason: 'A narracao gerada foi descartada por conter numero fora dos dados calculados.',
      };
    }

    return { text, status: 'OK', model: result.model, latencyMs: result.latencyMs };
  } catch (error) {
    const reason =
      error instanceof LlmUnavailableError ? error.message : 'Falha inesperada ao narrar.';

    logger.warn('falha ao narrar recomendacao', { id: recommendation.id, reason });

    return { text: null, status: 'UNAVAILABLE', model: null, latencyMs: null, reason };
  }
}

/**
 * Monta o prompt a partir da recomendacao ja calculada.
 *
 * Envia os fatores como dados rotulados, nao como prosa: o modelo tem menos
 * espaco para "melhorar" a redacao de um numero quando ele chega etiquetado.
 */
function buildPrompt(recommendation: Recommendation): string {
  const factors = recommendation.factors
    .map(
      (factor) =>
        `- ${factor.label}: ${factor.value}` +
        (factor.benchmark ? ` (referencia: ${factor.benchmark})` : '') +
        `\n  contexto: ${factor.explanation}`,
    )
    .join('\n');

  return `RECOMENDACAO CALCULADA
Titulo: ${recommendation.title}
Assunto: ${recommendation.subject.label}
Prioridade: ${recommendation.priority}
Acao ja definida pelo sistema: ${recommendation.action}

FATORES MEDIDOS
${factors}

EVIDENCIA
Amostra: ${recommendation.evidence.sampleLabel}
Periodo: ${recommendation.evidence.period.days} dias

Escreva a explicacao seguindo as regras.`;
}

/**
 * Rejeita narracao que contenha numero nao fornecido.
 *
 * Extrai todo numero do texto e confere contra os numeros que entraram no
 * prompt. Um numero novo significa que o modelo calculou algo -- exatamente o
 * que ele nao pode fazer. Nesse caso a narracao inteira e descartada: e
 * preferivel um card sem texto a um card com um numero inventado, porque o
 * numero inventado destroi a confianca em todos os outros.
 *
 * Toleram-se numeros de 0 a 10 escritos por extenso ou usados como ordinal
 * ("as duas armas", "no primeiro mes"), que sao linguagem e nao medicao.
 */
function sanitize(raw: string, recommendation: Recommendation): string | null {
  const text = raw
    .replace(/^```[a-z]*\n?|```$/gm, '')
    .replace(/^["']|["']$/g, '')
    .trim();

  if (text.length < 20) return null;

  const allowed = new Set<string>();
  const remember = (value: string): void => {
    for (const match of value.matchAll(/\d+(?:[.,]\d+)?/g)) {
      allowed.add(normalizeNumber(match[0]));
    }
  };

  remember(recommendation.title);
  remember(recommendation.action);
  remember(recommendation.evidence.sampleLabel);
  remember(String(recommendation.evidence.period.days));
  for (const factor of recommendation.factors) {
    remember(factor.value);
    remember(factor.benchmark ?? '');
    remember(factor.explanation);
  }
  // Numeros pequenos usados como linguagem, nao como medicao.
  for (let i = 0; i <= 10; i += 1) allowed.add(String(i));

  for (const match of text.matchAll(/\d+(?:[.,]\d+)?/g)) {
    if (!allowed.has(normalizeNumber(match[0]))) {
      logger.debug('narracao descartada por numero inventado', {
        id: recommendation.id,
        numero: match[0],
      });
      return null;
    }
  }

  return text;
}

/** "12,5" e "12.50" devem bater com "12.5". */
function normalizeNumber(value: string): string {
  const parsed = Number(value.replace(',', '.'));
  return Number.isFinite(parsed) ? String(parsed) : value;
}
