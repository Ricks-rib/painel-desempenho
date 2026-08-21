import { AlertTriangle, Inbox, RefreshCw, WifiOff } from 'lucide-react';
import type { ReactNode } from 'react';
import { ApiRequestError } from '@/lib/api';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { cn } from '@/lib/utils';

/**
 * Estados de carregamento, erro e vazio.
 *
 * Sao tres telas distintas com causas distintas, e trata-las como uma so e o
 * defeito mais comum de dashboard: "nao carregou ainda", "falhou" e "carregou e
 * nao ha nada" viram todas um retangulo em branco, e o usuario nao consegue
 * distinguir bug de ausencia de dado. Cada estado aqui diz o que aconteceu e,
 * quando cabe, o que fazer a respeito.
 */

export function ErrorState({
  error,
  onRetry,
  className,
}: {
  error: unknown;
  onRetry?: () => void;
  className?: string;
}) {
  const isNetwork = error instanceof ApiRequestError && error.code === 'NETWORK_ERROR';
  const message =
    error instanceof ApiRequestError
      ? error.message
      : error instanceof Error
        ? error.message
        : 'Erro inesperado.';

  return (
    <div
      className={cn('flex flex-col items-center justify-center gap-3 px-6 py-12 text-center', className)}
      role="alert"
    >
      <div className="bg-critical/15 text-critical flex size-10 items-center justify-center rounded-full">
        {isNetwork ? <WifiOff className="size-5" /> : <AlertTriangle className="size-5" />}
      </div>
      <div className="space-y-1">
        <p className="text-ink text-sm font-medium">
          {isNetwork ? 'API indisponivel' : 'Nao foi possivel carregar'}
        </p>
        <p className="text-ink-muted max-w-sm text-xs">{message}</p>
        {isNetwork ? (
          <p className="text-ink-muted max-w-sm pt-1 font-mono text-[11px]">pnpm dev:api</p>
        ) : null}
      </div>
      {onRetry ? (
        <Button size="sm" variant="secondary" onClick={onRetry}>
          <RefreshCw />
          Tentar de novo
        </Button>
      ) : null}
    </div>
  );
}

export function EmptyState({
  title,
  description,
  action,
  className,
}: {
  title: string;
  description?: string;
  action?: ReactNode;
  className?: string;
}) {
  return (
    <div
      className={cn('flex flex-col items-center justify-center gap-3 px-6 py-12 text-center', className)}
    >
      <div className="bg-elevated text-ink-muted flex size-10 items-center justify-center rounded-full">
        <Inbox className="size-5" />
      </div>
      <div className="space-y-1">
        <p className="text-ink text-sm font-medium">{title}</p>
        {description ? <p className="text-ink-muted max-w-sm text-xs">{description}</p> : null}
      </div>
      {action}
    </div>
  );
}

/** Esqueleto de tabela, com a mesma altura de linha do conteudo real. */
export function TableSkeleton({ rows = 6, columns = 5 }: { rows?: number; columns?: number }) {
  return (
    <div className="space-y-2 px-5 py-4">
      {Array.from({ length: rows }).map((_, rowIndex) => (
        <div key={rowIndex} className="flex gap-3">
          {Array.from({ length: columns }).map((_, columnIndex) => (
            <Skeleton
              key={columnIndex}
              className={cn('h-6', columnIndex === 0 ? 'flex-[2]' : 'flex-1')}
            />
          ))}
        </div>
      ))}
    </div>
  );
}

/** Esqueleto de grafico: reserva a mesma altura do grafico final. */
export function ChartSkeleton({ height = 240 }: { height?: number }) {
  return (
    <div className="flex items-end gap-2 px-5 py-4" style={{ height }}>
      {[68, 42, 84, 55, 92, 38, 71, 60].map((value, index) => (
        <Skeleton key={index} className="flex-1" style={{ height: `${value}%` }} />
      ))}
    </div>
  );
}
