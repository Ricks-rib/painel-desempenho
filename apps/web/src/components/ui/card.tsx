import type { HTMLAttributes } from 'react';
import { cn } from '@/lib/utils';

/**
 * Superficie de conteudo.
 *
 * Toda a tela e composta destes blocos -- e o componente repetido que o
 * checklist de design manda identificar antes de comecar, e nao depois de ter
 * espalhado `bg-[#141416] rounded-xl border ...` por vinte arquivos.
 */
export function Card({ className, ...props }: HTMLAttributes<HTMLDivElement>) {
  return (
    <div
      className={cn(
        'bg-surface border-hairline rounded-card border shadow-sm shadow-black/20',
        className,
      )}
      {...props}
    />
  );
}

export function CardHeader({ className, ...props }: HTMLAttributes<HTMLDivElement>) {
  return (
    <div
      className={cn('flex items-start justify-between gap-4 px-5 pt-4 pb-3', className)}
      {...props}
    />
  );
}

export function CardTitle({ className, ...props }: HTMLAttributes<HTMLHeadingElement>) {
  return <h2 className={cn('text-ink text-sm font-semibold tracking-tight', className)} {...props} />;
}

export function CardDescription({ className, ...props }: HTMLAttributes<HTMLParagraphElement>) {
  return <p className={cn('text-ink-muted mt-0.5 text-xs', className)} {...props} />;
}

export function CardContent({ className, ...props }: HTMLAttributes<HTMLDivElement>) {
  return <div className={cn('px-5 pt-1 pb-5', className)} {...props} />;
}

export function CardFooter({ className, ...props }: HTMLAttributes<HTMLDivElement>) {
  return (
    <div
      className={cn('border-hairline text-ink-muted border-t px-5 py-3 text-xs', className)}
      {...props}
    />
  );
}
