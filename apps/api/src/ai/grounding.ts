/**
 * Verificacao de ancoragem.
 *
 * ---------------------------------------------------------------------------
 * O PROBLEMA QUE ISTO RESOLVE
 * ---------------------------------------------------------------------------
 * Observado em teste real, e vale registrar porque e o modo de falha mais
 * traicoeiro deste tipo de assistente:
 *
 *   Usuario: "qual arma eu mais uso?"
 *   Modelo:  chama a ferramenta, responde "M4A1, 232 kills"          [correto]
 *   Usuario: "e qual a minha precisao com ela?"
 *   Modelo:  NAO chama ferramenta nenhuma e responde "68%"           [inventado]
 *
 * A precisao real era 31,3%. O modelo tinha o nome da arma no historico da
 * conversa, concluiu que ja "sabia" do que se tratava e produziu um numero
 * plausivel do nada. A instrucao no prompt de sistema dizia explicitamente para
 * chamar uma ferramenta antes de responder -- e foi ignorada.
 *
 * A licao: prompt e mitigacao, nao mecanismo. Toda regra que precisa valer
 * SEMPRE tem de existir em codigo, fora do alcance do modelo.
 *
 * ---------------------------------------------------------------------------
 * COMO FUNCIONA
 * ---------------------------------------------------------------------------
 * Reune todo numero que apareceu no retorno das ferramentas neste turno e
 * confere contra todo numero presente na resposta. Um numero na resposta que
 * nao veio de nenhuma ferramenta e, por definicao, inventado.
 *
 * Toleram-se:
 *  - inteiros de 0 a 12, que aparecem como linguagem ("as tres armas", "top 5")
 *  - arredondamentos de um valor permitido (31,3 -> 31), porque reformular o
 *    numero e trabalho legitimo de redacao
 *
 * O que acontece com uma resposta reprovada e decisao de quem chama: aqui, o
 * servico do assistente forca mais uma volta do laco exigindo a consulta, e so
 * substitui a resposta se falhar de novo.
 */

export interface GroundingCheck {
  ok: boolean;
  /** Numeros presentes na resposta sem origem em nenhuma ferramenta. */
  unsupported: string[];
}

/** Extrai numeros de qualquer estrutura, recursivamente. */
export function collectNumbers(value: unknown, into: Set<string> = new Set()): Set<string> {
  if (value === null || value === undefined) return into;

  if (typeof value === 'number') {
    addWithRoundings(into, value);
    return into;
  }

  if (typeof value === 'string') {
    for (const match of value.matchAll(/-?\d+(?:[.,]\d+)?/g)) {
      const parsed = Number(match[0].replace(',', '.'));
      if (Number.isFinite(parsed)) addWithRoundings(into, parsed);
    }
    return into;
  }

  if (Array.isArray(value)) {
    for (const item of value) collectNumbers(item, into);
    return into;
  }

  if (typeof value === 'object') {
    for (const item of Object.values(value)) collectNumbers(item, into);
    return into;
  }

  return into;
}

/**
 * Registra o valor e suas formas arredondadas.
 *
 * Sem isto, uma ferramenta que devolve 31.3 reprovaria a resposta "cerca de
 * 31%" -- que e reformulacao correta, nao invencao.
 */
function addWithRoundings(into: Set<string>, value: number): void {
  into.add(normalize(value));
  into.add(normalize(Math.round(value)));
  into.add(normalize(Math.floor(value)));
  into.add(normalize(Math.ceil(value)));
  into.add(normalize(Math.round(value * 10) / 10));
}

function normalize(value: number): string {
  return String(Number(value.toFixed(4)));
}

/** Numeros pequenos usados como linguagem, nao como medicao. */
const LANGUAGE_NUMBERS = new Set(
  Array.from({ length: 13 }, (_, index) => String(index)),
);

export function checkGrounding(reply: string, allowed: Set<string>): GroundingCheck {
  const unsupported: string[] = [];

  for (const match of reply.matchAll(/-?\d+(?:[.,]\d+)?/g)) {
    const raw = match[0];
    const parsed = Number(raw.replace(',', '.'));
    if (!Number.isFinite(parsed)) continue;

    const key = normalize(parsed);
    if (allowed.has(key) || LANGUAGE_NUMBERS.has(key)) continue;

    unsupported.push(raw);
  }

  return { ok: unsupported.length === 0, unsupported };
}
