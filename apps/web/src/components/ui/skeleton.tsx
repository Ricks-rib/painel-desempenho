import type { HTMLAttributes } from 'react';
import { cn } from '@/lib/utils';

/**
 * Placeholder de carregamento.
 *
 * Usado no lugar de um spinner central porque preserva o layout: a tela nao
 * "pula" quando o dado chega. Estados de carregamento, vazio e erro em toda
 * tela sao requisito, nao enfeite -- sem eles um dashboard lento e um
 * dashboard quebrado, do ponto de vista de quem olha.
 */
export function Skeleton({ className, ...props }: HTMLAttributes<HTMLDivElement>) {
  return (
    <div
      className={cn('bg-elevated animate-pulse-subtle rounded-md', className)}
      aria-hidden="true"
      {...props}
    />
  );
}
