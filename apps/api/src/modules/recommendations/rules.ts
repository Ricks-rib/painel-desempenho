import {
  GAME_MODE_LABELS,
  WEAPON_CATEGORY_LABELS,
  clamp,
  ratioTrend,
  round,
  type Recommendation,
  type RecommendationFactor,
  type RecommendationScoring,
  type SkippedRule,
} from '@cod/shared';
import type { PlayerSnapshot } from './snapshot.js';

/**
 * As regras do motor.
 *
 * Cada regra e uma funcao pura `(snapshot) => { hits, skipped }`. Nao consulta
 * banco, nao chama LLM, nao le relogio. Duas rodadas sobre o mesmo snapshot
 * produzem exatamente o mesmo resultado.
 *
 * ANATOMIA DE UM SCORE
 * --------------------
 *   score = 100 x GRAVIDADE x CONFIANCA x RELEVANCIA
 *
 *   GRAVIDADE  - o quanto a metrica esta fora do esperado (0-1).
 *   CONFIANCA  - o quanto a amostra sustenta a conclusao (0-1). E o que impede
 *                "sua precisao com escopeta esta pessima" baseado em 8 tiros.
 *   RELEVANCIA - o quanto isso pesa na rotina do jogador (0-1). Um problema
 *                grave numa arma de 2% das kills nao pode enterrar um problema
 *                moderado na arma principal.
 *
 * Os tres sao devolvidos separadamente em `scoring`, e os FATORES explicam
 * apenas a gravidade. Essa separacao importa: confianca e relevancia sao
 * criterios de RANQUEAMENTO, nao causas do problema. Tratar "voce usa muito
 * essa arma" como fator produziria o absurdo de esse item aparecer como a
 * principal razao de a precisao estar ruim.
 */

// ---------------------------------------------------------------------------
// Configuracao
// ---------------------------------------------------------------------------

/**
 * Todos os limiares num lugar so.
 *
 * E aqui que mora a vantagem pratica de regra sobre modelo: achar que o motor
 * esta sensivel demais com sniper e mudar um numero deste objeto e recarregar.
 * Nao ha retreino, nao ha versionamento de modelo, nao ha ciclo de dias.
 */
export const RULE_CONFIG = {
  weaponAccuracy: {
    minShots: 400,
    minMatches: 8,
    /**
     * Abaixo de quantos por cento do PROPRIO patamar do jogador a arma vira
     * problema. 0,88 = a arma rende 12% menos do que as outras armas dele.
     */
    relativeThreshold: 0.88,
    /** Distancia relativa que ja e gravidade maxima (30 pontos percentuais). */
    severityRange: 0.3,
    confidenceSaturation: 1200,
    /** Participacao nas kills que ja e relevancia maxima. */
    relevanceSaturation: 0.25,
  },

  modeTrend: {
    minMatches: 14,
    /** Partidas minimas em CADA metade do periodo. */
    minMatchesPerHalf: 6,
    /** Queda relativa entre as metades a partir da qual vira tendencia. */
    dropThreshold: 0.15,
    /** Queda relativa que ja e gravidade maxima. */
    severeDrop: 0.45,
    /**
     * Nao alerta sobre modo em que o jogador AINDA esta acima do proprio
     * patamar geral, mesmo caindo. Cair de otimo para bom nao e o problema
     * mais urgente de ninguem, e ocupar o topo da lista com isso desloca o
     * que importa.
     */
    maxKdRelativeToOverall: 1.05,
    confidenceSaturation: 40,
    relevanceSaturation: 0.3,
  },

  modeWinRate: {
    minMatches: 14,
    /** Pontos percentuais abaixo do proprio aproveitamento geral. */
    gapThreshold: 8,
    severeGap: 25,
    confidenceSaturation: 40,
    relevanceSaturation: 0.3,
  },

  loadoutFit: {
    minMatches: 15,
    /** Fracao do melhor loadout abaixo da qual o loadout vira problema. */
    relativeThreshold: 0.78,
    severeRelative: 0.4,
    confidenceSaturation: 45,
    relevanceSaturation: 0.35,
  },

  consistency: {
    minMatches: 20,
    /** Coeficiente de variacao do K/D a partir do qual e irregular. */
    threshold: 0.7,
    severe: 1.3,
    confidenceSaturation: 50,
  },

  priority: {
    high: 62,
    medium: 38,
  },
} as const;

// ---------------------------------------------------------------------------
// Utilitarios de score
// ---------------------------------------------------------------------------

/** Normaliza uma distancia para 0-1, saturando no fim da faixa. */
function severityOf(distance: number, range: number): number {
  return clamp(distance / range, 0, 1);
}

/**
 * Confianca pela amostra.
 *
 * Cresce rapido no inicio e satura: a diferenca entre 8 e 20 partidas e
 * enorme; entre 200 e 400, irrelevante. Raiz quadrada reproduz isso melhor que
 * uma reta.
 */
function confidenceOf(sample: number, saturation: number): number {
  if (sample <= 0) return 0;
  return clamp(Math.sqrt(sample / saturation), 0, 1);
}

/**
 * Relevancia pela participacao.
 *
 * O ponto de saturacao e por regra porque "participacao alta" significa coisas
 * diferentes em cada contexto: com sete classes de arma, 25% ja e concentracao
 * enorme; com quatro loadouts, 25% e a media.
 *
 * Piso de 0,4 de proposito: um problema pouco frequente ainda merece aparecer,
 * so nao no topo. Piso zero silenciaria coisas legitimas.
 */
function relevanceOf(share: number, saturation: number): number {
  return round(0.4 + 0.6 * clamp(share / saturation, 0, 1), 3);
}

function composeScore(severity: number, confidence: number, relevance: number): number {
  return round(clamp(100 * severity * confidence * relevance, 0, 100), 1);
}

function scoringOf(severity: number, confidence: number, relevance: number): RecommendationScoring {
  return {
    severity: round(severity, 3),
    confidence: round(confidence, 3),
    relevance: round(relevance, 3),
    formula: `100 × ${round(severity, 2)} gravidade × ${round(confidence, 2)} confianca × ${round(relevance, 2)} relevancia`,
  };
}

function priorityOf(score: number): Recommendation['priority'] {
  if (score >= RULE_CONFIG.priority.high) return 'HIGH';
  if (score >= RULE_CONFIG.priority.medium) return 'MEDIUM';
  return 'LOW';
}

/** Entrada de fator antes de o score ser conhecido. */
interface FactorInput {
  label: string;
  value: string;
  explanation: string;
  weight: number;
  benchmark?: string;
}

/**
 * Converte pesos em contribuicoes.
 *
 * Normaliza os pesos para somarem 1 antes de multiplicar pelo score, para que
 * a soma das contribuicoes bata com o score mesmo se uma regra declarar pesos
 * que nao fecham. Assim a tela pode somar a coluna e conferir.
 */
function buildFactors(inputs: FactorInput[], score: number): RecommendationFactor[] {
  const totalWeight = inputs.reduce((sum, input) => sum + input.weight, 0) || 1;

  return inputs.map((input) => {
    const weight = input.weight / totalWeight;
    return {
      label: input.label,
      value: input.value,
      explanation: input.explanation,
      weight: round(weight, 3),
      contribution: round(score * weight, 1),
      ...(input.benchmark ? { benchmark: input.benchmark } : {}),
    };
  });
}

export interface RuleOutput {
  hits: Recommendation[];
  skipped: SkippedRule[];
}

type Rule = (snapshot: PlayerSnapshot) => RuleOutput;

/** Molde de narracao vazia: preenchido depois, pelo narrador. */
const NO_NARRATION = { text: null, status: 'SKIPPED' as const, model: null, latencyMs: null };

// ---------------------------------------------------------------------------
// Regra 1 — precisao com arma, contra o proprio patamar do jogador
// ---------------------------------------------------------------------------

const weaponAccuracyRule: Rule = (snapshot) => {
  const config = RULE_CONFIG.weaponAccuracy;
  const hits: Recommendation[] = [];
  const skipped: SkippedRule[] = [];

  for (const weapon of snapshot.weapons) {
    if (weapon.shotsFired < config.minShots || weapon.matches < config.minMatches) {
      // So reporta como pulada a arma com uso relevante: listar 20 armas
      // marginais transformaria a secao de transparencia em ruido.
      if (weapon.usageShare >= 0.03) {
        skipped.push({
          type: 'WEAPON_ACCURACY',
          subject: weapon.name,
          reason: `Amostra insuficiente: ${weapon.shotsFired} disparos em ${weapon.matches} partidas (minimo ${config.minShots} disparos e ${config.minMatches} partidas).`,
        });
      }
      continue;
    }

    if (weapon.expectedHits <= 0) continue;

    // Quanto a arma rende em relacao ao esperado DELA...
    const weaponRatio = weapon.shotsHit / weapon.expectedHits;
    // ...e quanto isso representa em relacao ao patamar do proprio jogador.
    const relative = snapshot.performanceRatio > 0 ? weaponRatio / snapshot.performanceRatio : 1;

    if (relative >= config.relativeThreshold) continue;

    const severity = severityOf(config.relativeThreshold - relative, config.severityRange);
    const confidence = confidenceOf(weapon.shotsFired, config.confidenceSaturation);
    const relevance = relevanceOf(weapon.usageShare, config.relevanceSaturation);
    const score = composeScore(severity, confidence, relevance);

    const gapPct = round((1 - relative) * 100, 0);

    hits.push({
      id: `weapon-accuracy:${weapon.weaponId}`,
      type: 'WEAPON_ACCURACY',
      priority: priorityOf(score),
      score,
      title: `Precisao com ${weapon.name} esta ${gapPct}% abaixo do seu padrao`,
      action: `Treine mira com a ${weapon.name} em modo de tiro controlado, ou troque por outra ${WEAPON_CATEGORY_LABELS[weapon.category].toLowerCase()} da sua classe preferida.`,
      subject: {
        label: weapon.name,
        weaponId: weapon.weaponId,
        weaponCategory: weapon.category,
      },
      factors: buildFactors(
        [
          {
            label: 'Desempenho relativo',
            value: `${round(relative * 100, 0)}% do seu proprio patamar`,
            benchmark: '100% = igual as suas outras armas',
            weight: 0.6,
            explanation:
              'Com as demais armas voce acerta acima do que elas rendem a um jogador mediano. A diferenca isola o problema nesta arma, e nao na sua mira em geral.',
          },
          {
            label: 'Precisao com a arma',
            value: `${weapon.accuracy}%`,
            benchmark: `${weapon.baseAccuracy}% esperado para a arma`,
            weight: 0.4,
            explanation: `Comparar esse numero com o de outra classe nao diz nada — uma SMG rende ~19% e uma sniper ~41% ao mesmo jogador. O que importa e a distancia para a linha de base da propria arma.`,
          },
        ],
        score,
      ),
      scoring: scoringOf(severity, confidence, relevance),
      evidence: {
        sampleSize: weapon.shotsFired,
        sampleLabel: `${weapon.shotsFired} disparos em ${weapon.matches} partidas`,
        minimumSample: config.minShots,
        period: snapshot.period.info,
        sources: ['Armas & Loadouts › Suas armas', 'Relatorios › Consolidado por arma'],
      },
      narration: NO_NARRATION,
    });
  }

  return { hits, skipped };
};

// ---------------------------------------------------------------------------
// Regra 2 — queda sustentada de K/D num modo
// ---------------------------------------------------------------------------

const modeTrendRule: Rule = (snapshot) => {
  const config = RULE_CONFIG.modeTrend;
  const hits: Recommendation[] = [];
  const skipped: SkippedRule[] = [];

  for (const mode of snapshot.modes) {
    const label = GAME_MODE_LABELS[mode.mode];

    if (mode.matches < config.minMatches) {
      if (mode.matches >= 4) {
        skipped.push({
          type: 'MODE_TREND',
          subject: label,
          reason: `Apenas ${mode.matches} partidas no modo (minimo ${config.minMatches} para avaliar tendencia).`,
        });
      }
      continue;
    }

    // Compara metades AGREGADAS do periodo. Ver `ratioTrend` para o motivo de
    // nao usar regressao sobre o K/D diario.
    const trend = ratioTrend(mode.daily, config.minMatchesPerHalf);

    if (!trend) {
      skipped.push({
        type: 'MODE_TREND',
        subject: label,
        reason: `Partidas concentradas demais no periodo: nao ha ao menos ${config.minMatchesPerHalf} partidas em cada metade para comparar.`,
      });
      continue;
    }

    if (trend.relativeChange > -config.dropThreshold) continue;

    // Ainda acima do proprio patamar geral: cair de otimo para bom nao e o
    // problema mais urgente, e ocuparia o topo da lista sem merecer.
    if (mode.kd > snapshot.totals.kd * config.maxKdRelativeToOverall) {
      skipped.push({
        type: 'MODE_TREND',
        subject: label,
        reason: `O K/D caiu ${round(Math.abs(trend.relativeChange) * 100, 0)}%, mas ${mode.kd} ainda esta acima do seu K/D geral de ${snapshot.totals.kd} — nao e prioridade.`,
      });
      continue;
    }

    const drop = Math.abs(trend.relativeChange);
    const severity = severityOf(drop - config.dropThreshold, config.severeDrop - config.dropThreshold);
    const confidence = confidenceOf(mode.matches, config.confidenceSaturation);
    const relevance = relevanceOf(
      mode.matches / Math.max(snapshot.totals.matches, 1),
      config.relevanceSaturation,
    );
    const score = composeScore(severity, confidence, relevance);

    hits.push({
      id: `mode-trend:${mode.mode}`,
      type: 'MODE_TREND',
      priority: priorityOf(score),
      score,
      title: `Seu K/D em ${label} caiu ${round(drop * 100, 0)}% ao longo do periodo`,
      action: `Revise a sua abordagem em ${label}: posicionamento, escolha de loadout para o modo e ritmo de avanco. A queda e especifica deste modo, entao nao e mira em geral.`,
      subject: { label, mode: mode.mode },
      factors: buildFactors(
        [
          {
            label: 'K/D no modo, por metade do periodo',
            value: `${trend.first} → ${trend.second}`,
            benchmark: 'estavel seria manter o primeiro valor',
            weight: 0.65,
            explanation: `Cada metade e calculada somando kills e mortes antes de dividir, e nao pela media dos K/D diarios — as duas contas dao resultados diferentes, e so a primeira esta certa. ${trend.matchesFirst} partidas na primeira metade, ${trend.matchesSecond} na segunda.`,
          },
          {
            label: 'K/D no modo vs. geral',
            value: `${mode.kd}`,
            benchmark: `${snapshot.totals.kd} no geral`,
            weight: 0.35,
            explanation:
              'A queda so vira alerta quando o modo ja esta no seu patamar geral ou abaixo dele. Comparacao entre modos diferentes nao vale: em modos sem respawn o numero de mortes possiveis por partida e limitado.',
          },
        ],
        score,
      ),
      scoring: scoringOf(severity, confidence, relevance),
      evidence: {
        sampleSize: mode.matches,
        sampleLabel: `${mode.matches} partidas em ${mode.daily.length} dias`,
        minimumSample: config.minMatches,
        period: snapshot.period.info,
        sources: ['Relatorios › Consolidado por modo', 'Jogadores › Evolucao'],
      },
      narration: NO_NARRATION,
    });
  }

  return { hits, skipped };
};

// ---------------------------------------------------------------------------
// Regra 3 — aproveitamento baixo num modo
// ---------------------------------------------------------------------------

const modeWinRateRule: Rule = (snapshot) => {
  const config = RULE_CONFIG.modeWinRate;
  const hits: Recommendation[] = [];

  for (const mode of snapshot.modes) {
    if (mode.matches < config.minMatches) continue;

    const gap = snapshot.totals.winRate - mode.winRate;
    if (gap < config.gapThreshold) continue;

    const label = GAME_MODE_LABELS[mode.mode];
    const severity = severityOf(gap - config.gapThreshold, config.severeGap - config.gapThreshold);
    const confidence = confidenceOf(mode.matches, config.confidenceSaturation);
    const relevance = relevanceOf(
      mode.matches / Math.max(snapshot.totals.matches, 1),
      config.relevanceSaturation,
    );
    const score = composeScore(severity, confidence, relevance);

    // Quando o K/D esta bom e a vitoria nao acompanha, o diagnostico muda: nao
    // e combate, e contribuicao para o objetivo. A acao sugerida acompanha.
    const combatIsFine = mode.kd >= snapshot.totals.kd;

    hits.push({
      id: `mode-winrate:${mode.mode}`,
      type: 'MODE_WINRATE',
      priority: priorityOf(score),
      score,
      title: `Aproveitamento em ${label} esta ${round(gap, 1)} pontos abaixo da sua media`,
      action: combatIsFine
        ? `Em ${label}, priorize o objetivo em vez do confronto: o seu K/D no modo esta bom, mas o time perde mesmo assim — o placar nao e decidido por kills nesse modo.`
        : `Em ${label}, o problema aparece no confronto e no resultado. Comece pelo basico do modo: rotas, tempo de rotacao e loadout adequado ao tamanho dos mapas.`,
      subject: { label, mode: mode.mode },
      factors: buildFactors(
        [
          {
            label: 'Taxa de vitoria no modo',
            value: `${mode.winRate}%`,
            benchmark: `${snapshot.totals.winRate}% no geral`,
            weight: 0.7,
            explanation:
              'Empate conta como meia vitoria, o que torna o numero comparavel entre modos que permitem empate e modos decididos por round.',
          },
          {
            label: 'K/D no modo',
            value: `${mode.kd}`,
            benchmark: `${snapshot.totals.kd} geral`,
            weight: 0.3,
            explanation: combatIsFine
              ? 'Seu confronto direto esta no seu patamar. Quando isso acontece e a vitoria nao acompanha, a causa costuma ser contribuicao para o objetivo.'
              : 'O confronto direto tambem esta abaixo do seu patamar, entao os dois problemas andam juntos neste modo.',
          },
        ],
        score,
      ),
      scoring: scoringOf(severity, confidence, relevance),
      evidence: {
        sampleSize: mode.matches,
        sampleLabel: `${mode.matches} partidas`,
        minimumSample: config.minMatches,
        period: snapshot.period.info,
        sources: ['Relatorios › Consolidado por modo'],
      },
      narration: NO_NARRATION,
    });
  }

  return { hits, skipped: [] };
};

// ---------------------------------------------------------------------------
// Regra 4 — loadout com desempenho abaixo dos demais
// ---------------------------------------------------------------------------

const loadoutFitRule: Rule = (snapshot) => {
  const config = RULE_CONFIG.loadoutFit;
  const hits: Recommendation[] = [];
  const skipped: SkippedRule[] = [];

  const eligible = snapshot.loadouts.filter((loadout) => loadout.matches >= config.minMatches);

  for (const loadout of snapshot.loadouts) {
    if (loadout.matches > 0 && loadout.matches < config.minMatches) {
      skipped.push({
        type: 'LOADOUT_FIT',
        subject: loadout.name,
        reason: `Usado em apenas ${loadout.matches} partidas (minimo ${config.minMatches}).`,
      });
    }
  }

  // Comparar contra o proprio melhor loadout, e nao contra um numero absoluto:
  // "K/D abaixo de 1" e um alvo arbitrario; "muito abaixo do que VOCE consegue
  // com outra configuracao" e uma afirmacao sobre este jogador, nas mesmas
  // condicoes de matchmaking.
  if (eligible.length < 2) {
    if (eligible.length === 1) {
      skipped.push({
        type: 'LOADOUT_FIT',
        subject: 'Comparacao entre loadouts',
        reason: 'So um loadout tem amostra suficiente no periodo — nao ha contra o que comparar.',
      });
    }
    return { hits, skipped };
  }

  const best = eligible.reduce((a, b) => (b.kd > a.kd ? b : a));
  const totalMatches = eligible.reduce((sum, loadout) => sum + loadout.matches, 0);

  for (const loadout of eligible) {
    if (loadout.loadoutId === best.loadoutId || best.kd <= 0) continue;

    const relative = loadout.kd / best.kd;
    if (relative >= config.relativeThreshold) continue;

    const severity = severityOf(
      config.relativeThreshold - relative,
      config.relativeThreshold - config.severeRelative,
    );
    const confidence = confidenceOf(loadout.matches, config.confidenceSaturation);
    const relevance = relevanceOf(
      loadout.matches / Math.max(totalMatches, 1),
      config.relevanceSaturation,
    );
    const score = composeScore(severity, confidence, relevance);

    hits.push({
      id: `loadout-fit:${loadout.loadoutId}`,
      type: 'LOADOUT_FIT',
      priority: priorityOf(score),
      score,
      title: `O loadout "${loadout.name}" rende bem menos que os seus outros`,
      action: `Substitua a ${loadout.primaryWeaponName} por uma ${WEAPON_CATEGORY_LABELS[best.primaryCategory].toLowerCase()} como a ${best.primaryWeaponName}, ou reserve esse loadout para os mapas em que ele funciona.`,
      subject: { label: loadout.name, loadoutId: loadout.loadoutId },
      factors: buildFactors(
        [
          {
            label: 'K/D com este loadout',
            value: `${loadout.kd}`,
            benchmark: `${best.kd} com "${best.name}"`,
            weight: 0.65,
            explanation: `A comparacao e entre duas configuracoes suas, no mesmo periodo e nas mesmas condicoes de matchmaking — nao contra uma media de outros jogadores.`,
          },
          {
            label: 'Taxa de vitoria',
            value: `${loadout.winRate}%`,
            benchmark: `${best.winRate}% com "${best.name}"`,
            weight: 0.35,
            explanation:
              'Confirma que o efeito chega ao resultado da partida, e nao fica so no confronto individual.',
          },
        ],
        score,
      ),
      scoring: scoringOf(severity, confidence, relevance),
      evidence: {
        sampleSize: loadout.matches,
        sampleLabel: `${loadout.matches} partidas com o loadout`,
        minimumSample: config.minMatches,
        period: snapshot.period.info,
        sources: ['Armas & Loadouts › Seus loadouts'],
      },
      narration: NO_NARRATION,
    });
  }

  return { hits, skipped };
};

// ---------------------------------------------------------------------------
// Regra 5 — irregularidade entre partidas
// ---------------------------------------------------------------------------

const consistencyRule: Rule = (snapshot) => {
  const config = RULE_CONFIG.consistency;

  if (snapshot.perMatchKd.length < config.minMatches) {
    return {
      hits: [],
      skipped: [
        {
          type: 'CONSISTENCY',
          subject: 'Regularidade entre partidas',
          reason: `Apenas ${snapshot.perMatchKd.length} partidas no periodo (minimo ${config.minMatches}).`,
        },
      ],
    };
  }

  const coefficient = snapshot.consistency.coefficient;
  if (coefficient < config.threshold) return { hits: [], skipped: [] };

  const severity = severityOf(coefficient - config.threshold, config.severe - config.threshold);
  const confidence = confidenceOf(snapshot.perMatchKd.length, config.confidenceSaturation);
  // Regularidade afeta todas as partidas por definicao: relevancia maxima.
  const relevance = 1;
  const score = composeScore(severity, confidence, relevance);

  return {
    hits: [
      {
        id: 'consistency:overall',
        type: 'CONSISTENCY',
        priority: priorityOf(score),
        score,
        title: 'Seu desempenho oscila muito entre partidas',
        action:
          'Padronize o inicio de partida: mesmo loadout para o mesmo tipo de mapa e uma rota inicial definida. Oscilacao alta costuma vir de adaptar a estrategia no meio da partida, nao de mira.',
        subject: { label: 'Regularidade' },
        factors: buildFactors(
          [
            {
              label: 'Coeficiente de variacao do K/D',
              value: `${round(coefficient, 2)}`,
              benchmark: `limite ${config.threshold}`,
              weight: 0.6,
              explanation: `Desvio padrao dividido pela media, para o numero significar a mesma coisa em qualquer patamar: um desvio de 0,8 e enorme para quem tem K/D 0,9 e normal para quem tem K/D 3.`,
            },
            {
              label: 'Variacao absoluta',
              value: `${snapshot.consistency.stdDev} de desvio`,
              benchmark: `media ${round(snapshot.consistency.mean, 2)}`,
              weight: 0.4,
              explanation:
                'A media sozinha nao distingue quem faz 15 kills toda partida de quem alterna 5 e 25 — as duas dao o mesmo numero.',
            },
          ],
          score,
        ),
        scoring: scoringOf(severity, confidence, relevance),
        evidence: {
          sampleSize: snapshot.perMatchKd.length,
          sampleLabel: `${snapshot.perMatchKd.length} partidas mais recentes`,
          minimumSample: config.minMatches,
          period: snapshot.period.info,
          sources: ['Jogadores › Consistencia'],
        },
        narration: NO_NARRATION,
      },
    ],
    skipped: [],
  };
};

// ---------------------------------------------------------------------------

/**
 * Registro de regras.
 *
 * Adicionar uma regra e escrever a funcao e incluir aqui. Nenhum outro arquivo
 * muda -- o motor itera sobre esta lista.
 */
export const RULES: Rule[] = [
  weaponAccuracyRule,
  modeTrendRule,
  modeWinRateRule,
  loadoutFitRule,
  consistencyRule,
];
