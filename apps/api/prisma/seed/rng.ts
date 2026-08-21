/**
 * Gerador pseudoaleatorio com semente.
 *
 * Math.random() nao aceita semente, o que tornaria a base irreproduzivel: cada
 * `pnpm db:reset` geraria numeros diferentes e qualquer teste sobre o motor de
 * recomendacao ("essa recomendacao deveria aparecer") viraria loteria. Com
 * mulberry32 + SEED_RANDOM_SEED, a mesma semente produz exatamente a mesma
 * base em qualquer maquina.
 */
export class Rng {
  private state: number;

  constructor(seed: number) {
    this.state = seed >>> 0;
  }

  /** Float uniforme em [0, 1). */
  next(): number {
    this.state = (this.state + 0x6d2b79f5) >>> 0;
    let t = this.state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }

  /** Float uniforme em [min, max). */
  float(min: number, max: number): number {
    return min + this.next() * (max - min);
  }

  /** Inteiro uniforme em [min, max], inclusivo nas duas pontas. */
  int(min: number, max: number): number {
    return Math.floor(this.float(min, max + 1));
  }

  /** true com probabilidade `p`. */
  chance(p: number): boolean {
    return this.next() < p;
  }

  /**
   * Amostra normal (Box-Muller), truncada a +/- 3 desvios.
   * Desempenho humano se distribui em sino, nao em plato uniforme -- usar
   * uniforme aqui produziria uma base onde todo mundo joga igual.
   */
  normal(mean: number, stdDev: number): number {
    let u = 0;
    let v = 0;
    while (u === 0) u = this.next();
    while (v === 0) v = this.next();
    const z = Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v);
    return mean + clamp(z, -3, 3) * stdDev;
  }

  /** Normal truncada a um intervalo. */
  normalClamped(mean: number, stdDev: number, min: number, max: number): number {
    return clamp(this.normal(mean, stdDev), min, max);
  }

  /** Um item qualquer da lista. */
  pick<T>(items: readonly T[]): T {
    if (items.length === 0) throw new Error('Rng.pick: lista vazia');
    return items[this.int(0, items.length - 1)] as T;
  }

  /** Um item, com pesos relativos alinhados por indice. */
  weighted<T>(items: readonly T[], weights: readonly number[]): T {
    if (items.length === 0) throw new Error('Rng.weighted: lista vazia');
    const total = weights.reduce((a, b) => a + b, 0);
    let roll = this.next() * total;
    for (let i = 0; i < items.length; i += 1) {
      roll -= weights[i] ?? 0;
      if (roll <= 0) return items[i] as T;
    }
    return items[items.length - 1] as T;
  }

  /** `count` itens distintos, sem reposicao. */
  sample<T>(items: readonly T[], count: number): T[] {
    const pool = [...items];
    const taken: T[] = [];
    const n = Math.min(count, pool.length);
    for (let i = 0; i < n; i += 1) {
      const index = this.int(0, pool.length - 1);
      taken.push(pool.splice(index, 1)[0] as T);
    }
    return taken;
  }

  /** Fisher-Yates. Retorna uma copia embaralhada. */
  shuffle<T>(items: readonly T[]): T[] {
    const copy = [...items];
    for (let i = copy.length - 1; i > 0; i -= 1) {
      const j = this.int(0, i);
      [copy[i], copy[j]] = [copy[j] as T, copy[i] as T];
    }
    return copy;
  }
}

export function clamp(value: number, min: number, max: number): number {
  return Math.min(Math.max(value, min), max);
}

/**
 * Distribui um total inteiro entre N participantes proporcionalmente a seus
 * pesos, garantindo que a soma das partes seja exatamente o total.
 *
 * Arredondar cada parte isoladamente faria a soma divergir do total -- e uma
 * partida cujo placar nao bate com a soma das kills dos jogadores denuncia
 * dado falso na hora. O resto e distribuido pelas maiores fracoes truncadas
 * (metodo do maior resto).
 */
export function distributeInteger(total: number, weights: readonly number[]): number[] {
  const n = weights.length;
  if (n === 0) return [];
  if (total <= 0) return new Array<number>(n).fill(0);

  const weightSum = weights.reduce((a, b) => a + Math.max(b, 0), 0);
  if (weightSum <= 0) {
    const even = Math.floor(total / n);
    const parts = new Array<number>(n).fill(even);
    for (let i = 0; i < total - even * n; i += 1) parts[i] = (parts[i] ?? 0) + 1;
    return parts;
  }

  const exact = weights.map((w) => (Math.max(w, 0) / weightSum) * total);
  const floors = exact.map((value) => Math.floor(value));
  let remainder = total - floors.reduce((a, b) => a + b, 0);

  const byFraction = exact
    .map((value, index) => ({ index, fraction: value - Math.floor(value) }))
    .sort((a, b) => b.fraction - a.fraction);

  for (let i = 0; remainder > 0; i = (i + 1) % n) {
    const target = byFraction[i]?.index ?? 0;
    floors[target] = (floors[target] ?? 0) + 1;
    remainder -= 1;
  }

  return floors;
}
