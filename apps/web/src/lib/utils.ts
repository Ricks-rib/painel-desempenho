import { clsx, type ClassValue } from 'clsx';
import { twMerge } from 'tailwind-merge';

/**
 * Junta classes resolvendo conflitos do Tailwind.
 *
 * `clsx` monta a lista condicional; `twMerge` resolve o conflito real -- sem
 * ele, `cn('p-2', 'p-4')` gera as duas classes e qual vence depende da ordem
 * no CSS gerado, nao da ordem na chamada. E o que permite um componente aceitar
 * `className` e ter suas proprias classes sobrescritas de forma previsivel.
 */
export function cn(...inputs: ClassValue[]): string {
  return twMerge(clsx(inputs));
}
