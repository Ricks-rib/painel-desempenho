import type { ReactNode } from 'react';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { ErrorState } from './StateViews';
import { cn } from '@/lib/utils';

/**
 * Cartao de secao com estados embutidos.
 *
 * Concentra o trio carregando / erro / conteudo num lugar so. Sem isso, cada
 * pagina repete o mesmo `if (isLoading) ... if (error) ...`, e basta uma delas
 * esquecer o ramo de erro para a tela virar um cartao vazio silencioso.
 */
export function SectionCard({
  title,
  description,
  actions,
  isLoading,
  error,
  onRetry,
  skeleton,
  children,
  className,
  contentClassName,
}: {
  title: string;
  description?: string;
  actions?: ReactNode;
  isLoading?: boolean;
  error?: unknown;
  onRetry?: () => void;
  skeleton?: ReactNode;
  children: ReactNode;
  className?: string;
  contentClassName?: string;
}) {
  return (
    <Card className={className}>
      <CardHeader>
        <div className="min-w-0">
          <CardTitle>{title}</CardTitle>
          {description ? <CardDescription>{description}</CardDescription> : null}
        </div>
        {actions ? <div className="shrink-0">{actions}</div> : null}
      </CardHeader>

      {error ? (
        <ErrorState error={error} {...(onRetry ? { onRetry } : {})} />
      ) : isLoading ? (
        (skeleton ?? <div className="px-5 pb-5" />)
      ) : (
        <CardContent className={cn(contentClassName)}>{children}</CardContent>
      )}
    </Card>
  );
}
