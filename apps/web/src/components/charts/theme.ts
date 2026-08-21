/**
 * Cores dos graficos.
 *
 * O Recharts precisa de valor de cor real (`stroke="#3987e5"`), nao de classe
 * do Tailwind. A saida ingenua e escrever os hex de novo num arquivo TS -- e
 * dai passam a existir duas listas de cores que divergem no primeiro ajuste de
 * tema, com o grafico ficando com a paleta antiga e o resto da tela com a nova.
 *
 * Aqui os valores sao LIDOS das custom properties que o Tailwind emite a
 * partir do bloco `@theme` do index.css. Fonte unica: mudar o token no CSS muda
 * o grafico junto.
 *
 * A leitura e preguicosa e memoizada porque `getComputedStyle` no carregamento
 * do modulo pode rodar antes de o CSS ser aplicado, devolvendo string vazia.
 */

type TokenName =
  | 'surface'
  | 'elevated'
  | 'ink'
  | 'ink-2'
  | 'ink-muted'
  | 'grid'
  | 'axis'
  | 'hairline'
  | 'series-1'
  | 'series-2'
  | 'series-3'
  | 'series-4'
  | 'series-7'
  | 'good'
  | 'warning'
  | 'serious'
  | 'critical'
  | 'accent'
  | 'seq-100'
  | 'seq-200'
  | 'seq-300'
  | 'seq-400'
  | 'seq-500'
  | 'seq-600';

/** Usado se a leitura falhar (ex.: teste sem DOM estilizado). */
const FALLBACK: Record<TokenName, string> = {
  surface: '#141416',
  elevated: '#1c1c1f',
  ink: '#ffffff',
  'ink-2': '#c3c2b7',
  'ink-muted': '#898781',
  grid: '#2c2c2a',
  axis: '#383835',
  hairline: '#26262a',
  'series-1': '#3987e5',
  'series-2': '#d95926',
  'series-3': '#199e70',
  'series-4': '#c98500',
  'series-7': '#9085e9',
  good: '#0ca30c',
  warning: '#fab219',
  serious: '#ec835a',
  critical: '#d03b3b',
  accent: '#d95926',
  'seq-100': '#cde2fb',
  'seq-200': '#9ec5f4',
  'seq-300': '#6da7ec',
  'seq-400': '#3987e5',
  'seq-500': '#256abf',
  'seq-600': '#184f95',
};

const cache = new Map<TokenName, string>();

export function token(name: TokenName): string {
  const cached = cache.get(name);
  if (cached) return cached;

  if (typeof window === 'undefined') return FALLBACK[name];

  const value = getComputedStyle(document.documentElement)
    .getPropertyValue(`--color-${name}`)
    .trim();

  const resolved = value || FALLBACK[name];
  if (value) cache.set(name, resolved);
  return resolved;
}

/**
 * Rampa sequencial para barras ordenadas, na direcao correta para fundo
 * escuro: maior valor => mais claro (mais distante da superficie), menor valor
 * => mais escuro (mais proximo dela). Invertido, os valores pequenos ficariam
 * quase brancos e roubariam a atencao dos grandes.
 *
 * O passo mais escuro respeita o piso de contraste da paleta para uso ordinal.
 */
export function sequentialRamp(count: number): string[] {
  const steps = [
    '#86b6ef',
    token('seq-300'),
    '#5598e7',
    token('seq-400'),
    '#2a78d6',
    token('seq-500'),
    token('seq-600'),
  ];

  if (count <= 1) return [steps[3] as string];

  // Distribui os passos disponiveis pelo numero de barras, mantendo as pontas.
  return Array.from({ length: count }, (_, index) => {
    const position = Math.round((index / (count - 1)) * (steps.length - 1));
    return steps[position] as string;
  });
}

/** Eixos e grade recessivos: cromo nao disputa atencao com o dado. */
export const axisProps = {
  stroke: FALLBACK.axis,
  tick: { fill: FALLBACK['ink-muted'], fontSize: 11 },
  tickLine: false,
  axisLine: false,
} as const;
