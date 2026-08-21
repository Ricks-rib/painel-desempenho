/**
 * Datas.
 *
 * DECISAO: a agregacao diaria usa o dia LOCAL do servidor, nao UTC.
 *
 * Um jogador brasileiro que joga as 22h de terca espera ver aquela partida em
 * terca. Agrupando por UTC (01h de quarta) ela cai no dia seguinte, e o
 * grafico de tendencia fica sistematicamente deslocado. Como o sistema e
 * mono-usuario e roda na maquina do proprio jogador, o fuso do servidor E o
 * fuso do usuario, e a escolha e segura.
 *
 * O que mudaria num sistema multi-tenant: o fuso passaria a ser atributo do
 * usuario, o rollup teria de agregar por (usuario, dia no fuso do usuario), e
 * este modulo receberia o fuso como parametro em vez de assumir o do processo.
 * Deixar isso implicito e a origem classica do bug de "meu numero de ontem
 * mudou hoje de manha".
 */

export const MS_PER_DAY = 86_400_000;

/** Meia-noite local do dia da data informada. */
export function startOfDay(date: Date): Date {
  const copy = new Date(date);
  copy.setHours(0, 0, 0, 0);
  return copy;
}

/** Ultimo instante local do dia da data informada. */
export function endOfDay(date: Date): Date {
  const copy = new Date(date);
  copy.setHours(23, 59, 59, 999);
  return copy;
}

export function addDays(date: Date, days: number): Date {
  const copy = new Date(date);
  copy.setDate(copy.getDate() + days);
  return copy;
}

/** Chave YYYY-MM-DD no fuso local. Nao usar toISOString: converte para UTC. */
export function dayKey(date: Date): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

/** Interpreta YYYY-MM-DD como meia-noite local. */
export function parseDayKey(key: string): Date {
  const [year, month, day] = key.split('-').map(Number);
  return new Date(year ?? 1970, (month ?? 1) - 1, day ?? 1, 0, 0, 0, 0);
}

/** Dias inteiros entre duas datas (pela meia-noite local de cada uma). */
export function daysBetween(from: Date, to: Date): number {
  return Math.round((startOfDay(to).getTime() - startOfDay(from).getTime()) / MS_PER_DAY);
}

/** Lista de meia-noites locais de `from` ate `to`, inclusive. */
export function eachDay(from: Date, to: Date): Date[] {
  const days: Date[] = [];
  let cursor = startOfDay(from);
  const last = startOfDay(to);
  while (cursor.getTime() <= last.getTime()) {
    days.push(cursor);
    cursor = addDays(cursor, 1);
  }
  return days;
}

/**
 * Periodo imediatamente anterior, de mesma duracao. Base de comparacao dos
 * KPIs -- "vs. periodo anterior" so significa alguma coisa se o periodo
 * anterior tiver o mesmo tamanho.
 */
export function previousPeriod(from: Date, to: Date): { from: Date; to: Date } {
  const spanMs = to.getTime() - from.getTime();
  return {
    from: new Date(from.getTime() - spanMs - 1),
    to: new Date(from.getTime() - 1),
  };
}

export function minutesSince(date: Date, now: Date = new Date()): number {
  return Math.max(0, Math.round((now.getTime() - date.getTime()) / 60_000));
}
