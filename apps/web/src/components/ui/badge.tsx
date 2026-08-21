import { cva, type VariantProps } from 'class-variance-authority';
import type { HTMLAttributes } from 'react';
import { cn } from '@/lib/utils';

/**
 * Etiqueta de estado.
 *
 * As variantes de estado usam a paleta reservada de status, nunca as cores de
 * serie dos graficos -- assim uma cor de estado jamais se confunde com uma
 * serie. E toda variante carrega TEXTO: cor sozinha nao comunica estado para
 * quem nao distingue as duas.
 */
const badgeVariants = cva(
  'inline-flex items-center gap-1.5 rounded-full px-2 py-0.5 text-xs font-medium whitespace-nowrap',
  {
    variants: {
      variant: {
        neutral: 'bg-elevated text-ink-2 border border-hairline',
        good: 'bg-good/15 text-good border border-good/25',
        warning: 'bg-warning/15 text-warning border border-warning/25',
        serious: 'bg-serious/15 text-serious border border-serious/25',
        critical: 'bg-critical/15 text-critical border border-critical/25',
        accent: 'bg-accent/15 text-accent border border-accent/25',
      },
    },
    defaultVariants: { variant: 'neutral' },
  },
);

export interface BadgeProps
  extends HTMLAttributes<HTMLSpanElement>,
    VariantProps<typeof badgeVariants> {}

export function Badge({ className, variant, ...props }: BadgeProps) {
  return <span className={cn(badgeVariants({ variant }), className)} {...props} />;
}
