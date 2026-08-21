/**
 * Formulas das metricas do dominio.
 *
 * Regra de arquitetura: metrica derivada NAO e recalculada em cada camada.
 * A API, o job de rollup e o motor de recomendacao importam daqui; o frontend
 * apenas formata o numero que recebeu. Isso evita o modo de falha classico de
 * dashboard -- a mesma metrica com dois valores diferentes em duas telas
 * porque alguem arredondou de um jeito no SQL e de outro no React.
 */

/** Entradas cruas suficientes para derivar qualquer metrica de combate. */
export interface CombatTotals {
  kills: number;
  deaths: number;
  assists: number;
  shotsFired: number;
  shotsHit: number;
  headshots: number;
  score: number;
  timePlayedSec: number;
}

export interface ResultTotals {
  wins: number;
  losses: number;
  draws: number;
}

/**
 * K/D. Com zero mortes o quociente e indefinido; a convencao do genero
 * (usada por tracker.gg e afins) e tratar as mortes como 1 para nao exibir
 * infinito. E uma convencao de apresentacao, nao uma verdade matematica --
 * por isso fica explicita aqui e nao escondida num SQL.
 */
export function killDeathRatio(kills: number, deaths: number): number {
  return round(kills / Math.max(deaths, 1), 2);
}

/** K/D/A - da credito a assistencia, util em modos objetivos. */
export function killDeathAssistRatio(kills: number, deaths: number, assists: number): number {
  return round((kills + assists * 0.5) / Math.max(deaths, 1), 2);
}

/** Precisao em porcentagem (0-100). */
export function accuracy(shotsHit: number, shotsFired: number): number {
  if (shotsFired <= 0) return 0;
  return round((shotsHit / shotsFired) * 100, 1);
}

/** Taxa de headshot sobre acertos (0-100). Proxy de mira fina. */
export function headshotRate(headshots: number, shotsHit: number): number {
  if (shotsHit <= 0) return 0;
  return round((headshots / shotsHit) * 100, 1);
}

/** Score por minuto - melhor proxy de contribuicao em modo objetivo que K/D. */
export function scorePerMinute(score: number, timePlayedSec: number): number {
  if (timePlayedSec <= 0) return 0;
  return round(score / (timePlayedSec / 60), 1);
}

/** Kills por minuto. */
export function killsPerMinute(kills: number, timePlayedSec: number): number {
  if (timePlayedSec <= 0) return 0;
  return round(kills / (timePlayedSec / 60), 2);
}

/** Taxa de vitoria em porcentagem (0-100). Empate conta como meia vitoria. */
export function winRate({ wins, losses, draws }: ResultTotals): number {
  const total = wins + losses + draws;
  if (total <= 0) return 0;
  return round(((wins + draws * 0.5) / total) * 100, 1);
}

/** Kills necessarias por acerto - proxy inverso de eficiencia de dano. */
export function hitsPerKill(shotsHit: number, kills: number): number {
  if (kills <= 0) return 0;
  return round(shotsHit / kills, 1);
}

/**
 * Variacao percentual entre dois periodos. Retorna null quando o periodo
 * anterior nao tem base de comparacao -- exibir "+100%" saindo do zero e
 * enganoso, e o frontend precisa saber a diferenca entre "sem variacao" e
 * "sem dado anterior".
 */
export function percentChange(current: number, previous: number): number | null {
  if (previous === 0) return null;
  return round(((current - previous) / Math.abs(previous)) * 100, 1);
}

/** Soma acumuladores de combate. Usado pelo rollup e pelas agregacoes. */
export function sumCombat(items: readonly CombatTotals[]): CombatTotals {
  return items.reduce<CombatTotals>(
    (acc, item) => ({
      kills: acc.kills + item.kills,
      deaths: acc.deaths + item.deaths,
      assists: acc.assists + item.assists,
      shotsFired: acc.shotsFired + item.shotsFired,
      shotsHit: acc.shotsHit + item.shotsHit,
      headshots: acc.headshots + item.headshots,
      score: acc.score + item.score,
      timePlayedSec: acc.timePlayedSec + item.timePlayedSec,
    }),
    emptyCombat(),
  );
}

export function emptyCombat(): CombatTotals {
  return {
    kills: 0,
    deaths: 0,
    assists: 0,
    shotsFired: 0,
    shotsHit: 0,
    headshots: 0,
    score: 0,
    timePlayedSec: 0,
  };
}

/**
 * Ponto de uma serie temporal de combate, com o volume que o sustenta.
 */
export interface TrendPointTotals {
  matches: number;
  kills: number;
  deaths: number;
}

export interface RatioTrend {
  /** K/D agregado da primeira metade do periodo. */
  first: number;
  /** K/D agregado da segunda metade. */
  second: number;
  /** Variacao relativa entre as duas metades (-1 a +inf). */
  relativeChange: number;
  matchesFirst: number;
  matchesSecond: number;
}

/**
 * Tendencia de uma razao ao longo do periodo, comparando metades agregadas.
 *
 * POR QUE NAO UMA REGRESSAO SOBRE O K/D DIARIO
 * --------------------------------------------
 * Duas armadilhas, ambas silenciosas:
 *
 * 1. MEDIA DE RAZOES NAO E A RAZAO DO TODO. Um dia com 1 kill e 0 mortes da
 *    K/D 1,0; outro com 10 kills e 20 mortes da 0,5. A media das duas e 0,75,
 *    mas o K/D real dos dois dias juntos e 11/20 = 0,55. Somar numerador e
 *    denominador antes de dividir e a unica conta correta.
 *
 * 2. REGRESSAO SEM PESO TRATA UM DIA DE 1 PARTIDA COMO UM DIA DE 8. Uma unica
 *    partida sortuda num dia vago vira ponto de alavanca e move a inclinacao
 *    inteira. Foi assim que uma versao anterior deste motor concluiu que o
 *    MELHOR modo do jogador estava em queda acentuada.
 *
 * Comparar as duas metades do periodo, cada uma agregada a partir dos
 * contadores crus, resolve as duas de uma vez: o peso por volume e automatico e
 * a razao e calculada uma unica vez por metade.
 *
 * Retorna `null` quando qualquer das metades nao tem partidas suficientes --
 * sem base de comparacao, a resposta honesta e "nao da para dizer".
 */
export function ratioTrend(
  points: readonly TrendPointTotals[],
  minMatchesPerHalf = 4,
): RatioTrend | null {
  const active = points.filter((point) => point.matches > 0);
  if (active.length < 2) return null;

  const midpoint = Math.floor(active.length / 2);
  const firstHalf = active.slice(0, midpoint);
  const secondHalf = active.slice(midpoint);

  const sumHalf = (half: readonly TrendPointTotals[]) =>
    half.reduce(
      (acc, point) => ({
        matches: acc.matches + point.matches,
        kills: acc.kills + point.kills,
        deaths: acc.deaths + point.deaths,
      }),
      { matches: 0, kills: 0, deaths: 0 },
    );

  const a = sumHalf(firstHalf);
  const b = sumHalf(secondHalf);

  if (a.matches < minMatchesPerHalf || b.matches < minMatchesPerHalf) return null;

  const first = killDeathRatio(a.kills, a.deaths);
  const second = killDeathRatio(b.kills, b.deaths);
  if (first <= 0) return null;

  return {
    first,
    second,
    relativeChange: round((second - first) / first, 4),
    matchesFirst: a.matches,
    matchesSecond: b.matches,
  };
}

/**
 * Regressao linear simples sobre uma serie -> inclinacao por posicao.
 *
 * ATENCAO: nao usar sobre serie de RAZOES (K/D diario, precisao diaria) para
 * concluir tendencia -- ver `ratioTrend` acima para o motivo. Continua util
 * para series ja homogeneas em volume, ou como indicador visual grosseiro.
 */
export function linearTrend(values: readonly number[]): number {
  const n = values.length;
  if (n < 2) return 0;

  const meanX = (n - 1) / 2;
  const meanY = values.reduce((a, b) => a + b, 0) / n;

  let numerator = 0;
  let denominator = 0;
  for (let i = 0; i < n; i += 1) {
    const dx = i - meanX;
    numerator += dx * ((values[i] ?? 0) - meanY);
    denominator += dx * dx;
  }

  if (denominator === 0) return 0;
  return round(numerator / denominator, 4);
}

/** Media aritmetica com guarda de lista vazia. */
export function mean(values: readonly number[]): number {
  if (values.length === 0) return 0;
  return values.reduce((a, b) => a + b, 0) / values.length;
}

/** Desvio padrao populacional. Usado para medir consistencia do jogador. */
export function stdDev(values: readonly number[]): number {
  if (values.length < 2) return 0;
  const m = mean(values);
  const variance = mean(values.map((v) => (v - m) ** 2));
  return round(Math.sqrt(variance), 3);
}

export function round(value: number, decimals: number): number {
  if (!Number.isFinite(value)) return 0;
  const factor = 10 ** decimals;
  return Math.round(value * factor) / factor;
}

/** Restringe um numero a um intervalo. */
export function clamp(value: number, min: number, max: number): number {
  return Math.min(Math.max(value, min), max);
}
