import * as TooltipPrimitive from '@radix-ui/react-tooltip';
import type { ComponentPropsWithoutRef, ReactNode } from 'react';
import { cn } from '@/lib/utils';

export const TooltipProvider = TooltipPrimitive.Provider;

export function TooltipContent({
  className,
  sideOffset = 6,
  ...props
}: ComponentPropsWithoutRef<typeof TooltipPrimitive.Content>) {
  return (
    <TooltipPrimitive.Portal>
      <TooltipPrimitive.Content
        sideOffset={sideOffset}
        className={cn(
          'bg-overlay border-hairline text-ink-2 z-50 max-w-xs rounded-md border px-2.5 py-1.5 text-xs shadow-lg shadow-black/40',
          className,
        )}
        {...props}
      />
    </TooltipPrimitive.Portal>
  );
}

/**
 * Atalho para o caso mais comum: um gatilho e um texto.
 *
 * Serve para explicar a metrica onde ela aparece. Um painel cheio de siglas
 * (K/D, SPM, pick rate) sem definicao a mao obriga o usuario a adivinhar ou
 * perguntar -- e as duas coisas custam mais que uma linha de texto.
 */
export function InfoTooltip({ children, label }: { children: ReactNode; label: ReactNode }) {
  return (
    <TooltipPrimitive.Root>
      <TooltipPrimitive.Trigger asChild>{children}</TooltipPrimitive.Trigger>
      <TooltipContent>{label}</TooltipContent>
    </TooltipPrimitive.Root>
  );
}
