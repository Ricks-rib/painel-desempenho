/**
 * Contratos do motor de recomendacao.
 *
 * ---------------------------------------------------------------------------
 * A DECISAO CENTRAL DESTE MODULO
 * ---------------------------------------------------------------------------
 * A recomendacao e produzida por REGRA DE NEGOCIO sobre metricas medidas. O LLM
 * nao decide o que recomendar, nao ordena, nao atribui prioridade e nao produz
 * numero. Ele recebe o resultado pronto -- titulo, metrica, fatores, acao -- e
 * escreve a justificativa em linguagem natural.
 *
 * Por que assim, e nao um modelo decidindo:
 *
 *  - EXPLICABILIDADE. Cada recomendacao carrega os fatores que a produziram e o
 *    peso de cada um. "Por que isso apareceu em primeiro?" tem resposta exata,
 *    nao uma aproximacao a posteriori.
 *  - AJUSTABILIDADE. Achar que precisao pesa demais e mudar um numero num
 *    objeto de configuracao, nao retreinar nada.
 *  - CONSISTENCIA NUMERICA. LLM e ruim em aritmetica e em ordenar por criterio
 *    numerico de forma estavel. A mesma pergunta duas vezes pode ranquear
 *    diferente -- inaceitavel para um painel.
 *  - AUSENCIA DE ROTULO. Aprendizado supervisionado de ranking exigiria
 *    historico de "a recomendacao estava certa?", que nao existe no inicio de
 *    nenhum produto.
 *
 * O passo seguinte de maturidade seria aprender os PESOS a partir do historico
 * de aceitacao (learning-to-rank), mantendo a estrutura de regras -- nao
 * substituir tudo por um modelo caixa-preta.
 *
 * Consequencia pratica desta separacao: com o LLM fora do ar, a recomendacao
 * continua correta e completa; apenas o texto explicativo fica ausente. E o
 * teste de que a fronteira esta no lugar certo.
 */

import type { GameMode, PeriodInfo, WeaponCategory } from './index.js';

export const RECOMMENDATION_TYPES = [
  'WEAPON_ACCURACY',
  'MODE_TREND',
  'MODE_WINRATE',
  'LOADOUT_FIT',
  'CONSISTENCY',
] as const;
export type RecommendationType = (typeof RECOMMENDATION_TYPES)[number];

export const RECOMMENDATION_TYPE_LABELS: Record<RecommendationType, string> = {
  WEAPON_ACCURACY: 'Precisao com arma',
  MODE_TREND: 'Tendencia por modo',
  MODE_WINRATE: 'Aproveitamento por modo',
  LOADOUT_FIT: 'Composicao de loadout',
  CONSISTENCY: 'Regularidade',
};

export type Priority = 'HIGH' | 'MEDIUM' | 'LOW';

export const PRIORITY_LABELS: Record<Priority, string> = {
  HIGH: 'Alta',
  MEDIUM: 'Media',
  LOW: 'Baixa',
};

/**
 * Um fator que sustenta a recomendacao.
 *
 * `weight` e a parcela da GRAVIDADE atribuida a este fator (os pesos de uma
 * recomendacao somam 1). `contribution` e `weight x score`, entao a soma das
 * contribuicoes e exatamente o score -- a tela pode mostrar a conta fechando.
 *
 * Note que os fatores explicam O QUE ESTA ERRADO. O quanto confiamos no dado e
 * o quanto isso pesa na rotina do jogador nao sao fatores do problema: sao
 * multiplicadores de ranqueamento, e vivem em `scoring`. Misturar as duas
 * coisas produz o absurdo de "voce usa muito essa arma" aparecer como a maior
 * causa de "sua precisao com ela esta ruim".
 */
export interface RecommendationFactor {
  label: string;
  /** Valor observado, ja formatado para leitura. */
  value: string;
  /** Referencia contra a qual o valor foi comparado. */
  benchmark?: string;
  /** Parcela da gravidade (0-1). Os pesos de uma recomendacao somam 1. */
  weight: number;
  /** `weight x score`. As contribuicoes de uma recomendacao somam o score. */
  contribution: number;
  explanation: string;
}

/**
 * A conta do score, aberta.
 *
 *   score = 100 x gravidade x confianca x relevancia
 *
 * Expor os tres separadamente e o que permite responder "por que isto esta
 * acima daquilo?" com a conta, e nao com uma justificativa construida depois.
 * Tambem e o que torna o motor ajustavel de forma consciente: baixar o peso da
 * relevancia e uma decisao visivel, nao um efeito colateral.
 */
export interface RecommendationScoring {
  /** 0-1. Quao fora do esperado a metrica esta. */
  severity: number;
  /** 0-1. Quanto a amostra sustenta a conclusao. */
  confidence: number;
  /** 0-1. Quanto isso pesa na rotina do jogador. */
  relevance: number;
  /** Texto legivel da multiplicacao, para exibir na interface. */
  formula: string;
}

/** De onde saiu o numero. Sem isto, "confie em mim" e tudo que sobra. */
export interface RecommendationEvidence {
  /** Partidas (ou disparos) que sustentam a conclusao. */
  sampleSize: number;
  sampleLabel: string;
  /** Piso de amostra da regra. Abaixo dele, a regra nem roda. */
  minimumSample: number;
  period: PeriodInfo;
  /** Tabelas/telas onde o usuario pode conferir o mesmo numero. */
  sources: string[];
}

export type NarrationStatus = 'OK' | 'UNAVAILABLE' | 'SKIPPED';

/**
 * O texto do LLM.
 *
 * Separado do resto da recomendacao de proposito: e a unica parte que pode
 * faltar. `status` diz por que, e a tela mostra a recomendacao mesmo assim.
 */
export interface Narration {
  text: string | null;
  status: NarrationStatus;
  model: string | null;
  latencyMs: number | null;
  /** Motivo, quando `status` nao e OK. */
  reason?: string;
}

export interface Recommendation {
  id: string;
  type: RecommendationType;
  priority: Priority;
  /** 0-100, calculado pela regra. */
  score: number;
  /** Titulo deterministico, gerado pela regra -- nunca pelo LLM. */
  title: string;
  /** Acao sugerida, tambem deterministica. */
  action: string;
  subject: {
    label: string;
    weaponId?: string;
    weaponCategory?: WeaponCategory;
    mode?: GameMode;
    loadoutId?: string;
  };
  factors: RecommendationFactor[];
  scoring: RecommendationScoring;
  evidence: RecommendationEvidence;
  narration: Narration;
}

/**
 * Regra que nao gerou recomendacao, e por que.
 *
 * Isto e tao importante quanto a lista de recomendacoes. Um motor que so mostra
 * o que encontrou parece oniciente; mostrar o que ele NAO pode concluir, e o
 * motivo (amostra insuficiente, metrica dentro do esperado), e o que torna o
 * resultado auditavel -- e o que impede o usuario de supor que a ausencia de
 * alerta significa ausencia de problema.
 */
export interface SkippedRule {
  type: RecommendationType;
  subject: string;
  reason: string;
}

export interface RecommendationsResponse {
  playerId: string;
  gamertag: string;
  period: PeriodInfo;
  generatedAt: string;
  /** Tempo do calculo das regras, sem contar a narracao. */
  computedInMs: number;
  recommendations: Recommendation[];
  skipped: SkippedRule[];
  narrator: {
    enabled: boolean;
    model: string | null;
    status: NarrationStatus;
    latencyMs: number | null;
    reason?: string;
  };
}
