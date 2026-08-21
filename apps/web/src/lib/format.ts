import { GAME_MODE_LABELS, MAP_SIZE_LABELS, WEAPON_CATEGORY_LABELS } from '@cod/shared';
import type { GameMode, MapSize, WeaponCategory } from '@cod/shared';

/**
 * Formatacao para exibicao.
 *
 * Regra: o frontend FORMATA, nunca CALCULA. Toda razao (K/D, precisao, SPM) ja
 * chega calculada pela API a partir de @cod/shared. Recalcular aqui criaria uma
 * segunda implementacao da mesma formula, e a divergencia entre as duas so
 * apareceria como "o numero da tabela nao bate com o do card".
 */

const numberFormatter = new Intl.NumberFormat('pt-BR');
const decimalFormatter = new Intl.NumberFormat('pt-BR', {
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});
const oneDecimalFormatter = new Intl.NumberFormat('pt-BR', {
  minimumFractionDigits: 1,
  maximumFractionDigits: 1,
});

export function formatInt(value: number): string {
  return numberFormatter.format(Math.round(value));
}

export function formatRatio(value: number): string {
  return decimalFormatter.format(value);
}

export function formatPercent(value: number, decimals = 1): string {
  return `${decimals === 0 ? numberFormatter.format(Math.round(value)) : oneDecimalFormatter.format(value)}%`;
}

export function formatDecimal(value: number): string {
  return oneDecimalFormatter.format(value);
}

/** Duracao em segundos -> "12min" ou "1h 24min". */
export function formatDuration(seconds: number): string {
  const totalMinutes = Math.round(seconds / 60);
  if (totalMinutes < 60) return `${totalMinutes}min`;
  const hours = Math.floor(totalMinutes / 60);
  const minutes = totalMinutes % 60;
  return minutes === 0 ? `${hours}h` : `${hours}h ${minutes}min`;
}

/** Duracao longa em horas cheias -- para "tempo total jogado". */
export function formatHours(seconds: number): string {
  const hours = seconds / 3600;
  return hours < 10 ? `${oneDecimalFormatter.format(hours)}h` : `${Math.round(hours)}h`;
}

const dateTimeFormatter = new Intl.DateTimeFormat('pt-BR', {
  day: '2-digit',
  month: '2-digit',
  hour: '2-digit',
  minute: '2-digit',
});

const dateFormatter = new Intl.DateTimeFormat('pt-BR', { day: '2-digit', month: '2-digit' });

const fullDateFormatter = new Intl.DateTimeFormat('pt-BR', {
  day: '2-digit',
  month: 'long',
  year: 'numeric',
});

export function formatDateTime(iso: string): string {
  return dateTimeFormatter.format(new Date(iso));
}

export function formatShortDate(iso: string): string {
  return dateFormatter.format(new Date(iso));
}

export function formatFullDate(iso: string): string {
  return fullDateFormatter.format(new Date(iso));
}

/** "YYYY-MM-DD" -> "21/08". Usado nos eixos de tendencia. */
export function formatDayKey(day: string): string {
  const [, month, dayOfMonth] = day.split('-');
  return `${dayOfMonth}/${month}`;
}

/**
 * Tempo relativo em portugues.
 *
 * Sem `Intl.RelativeTimeFormat` porque a escolha da unidade (minuto, hora, dia)
 * teria de ser feita a mao de qualquer forma, e o resultado dele para "agora"
 * fica esquisito ("em 0 segundos").
 */
export function formatRelativeTime(minutes: number | null): string {
  if (minutes === null) return 'nunca';
  if (minutes < 1) return 'agora mesmo';
  if (minutes < 60) return `ha ${minutes} min`;

  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `ha ${hours}h`;

  const days = Math.floor(hours / 24);
  return days === 1 ? 'ha 1 dia' : `ha ${days} dias`;
}

/** Variacao percentual com sinal explicito. `null` = sem base de comparacao. */
export function formatChange(changePct: number | null): string {
  if (changePct === null) return 'sem comparacao';
  const sign = changePct > 0 ? '+' : '';
  return `${sign}${oneDecimalFormatter.format(changePct)}%`;
}

// --- Rotulos de dominio ----------------------------------------------------

export function modeLabel(mode: GameMode): string {
  return GAME_MODE_LABELS[mode] ?? mode;
}

export function categoryLabel(category: WeaponCategory): string {
  return WEAPON_CATEGORY_LABELS[category] ?? category;
}

export function mapSizeLabel(size: MapSize): string {
  return MAP_SIZE_LABELS[size] ?? size;
}

/** Rotulo curto para eixos e legendas, onde "Fuzil de Assalto" nao cabe. */
export const CATEGORY_SHORT_LABELS: Record<WeaponCategory, string> = {
  ASSAULT_RIFLE: 'Fuzil',
  SMG: 'SMG',
  LMG: 'LMG',
  SNIPER: 'Sniper',
  MARKSMAN: 'Tatico',
  SHOTGUN: 'Escopeta',
  PISTOL: 'Pistola',
};
