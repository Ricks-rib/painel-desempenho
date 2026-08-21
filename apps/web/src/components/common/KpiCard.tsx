import { ArrowDownRight, ArrowRight, ArrowUpRight, Info } from 'lucide-react';
import type { KpiValue } from '@cod/shared';
import { Card } from '@/components/ui/card';
import { InfoTooltip } from '@/components/ui/tooltip';
import { Skeleton } from '@/components/ui/skeleton';
import { formatChange } from '@/lib/format';
import { cn } from '@/lib/utils';

/**
 * Indicador do topo (stat tile).
 *
 * FORMA: valor + variacao, nao um grafico de barra de um valor so. Um numero
 * unico com comparacao e o formato correto para isso -- transformar cada KPI em
 * grafico gasta area de tela para transmitir menos.
 *
 * COR DA VARIACAO: derivada de `betterWhen`, que vem do backend. Uma variacao
 * de -12% e boa ou ruim conforme a metrica (mortes caindo e bom, K/D caindo nao
 * e), e essa semantica pertence a definicao da metrica, nao ao componente que a
 * desenha. Alem disso a variacao SEMPRE traz seta e texto: cor sozinha nao
 * comunica direcao para quem nao distingue verde de vermelho.
 */

export interface KpiCardProps {
  label: string;
  kpi: KpiValue;
  /** Valor ja formatado. O card exibe, nao calcula. */
  formatted: string;
  hint?: string;
  isLoading?: boolean;
}

export function KpiCard({ label, kpi, formatted, hint, isLoading }: KpiCardProps) {
  if (isLoading) {
    return (
      <Card className="p-5">
        <Skeleton className="h-3 w-24" />
        <Skeleton className="mt-3 h-8 w-20" />
        <Skeleton className="mt-3 h-3 w-32" />
      </Card>
    );
  }

  const direction = resolveDirection(kpi);

  return (
    <Card className="p-5">
      <div className="flex items-center gap-1.5">
        <p className="text-ink-muted text-xs font-medium">{label}</p>
        {hint ? (
          <InfoTooltip label={hint}>
            <button
              type="button"
              className="text-ink-muted hover:text-ink-2 transition-colors"
              aria-label={`O que e ${label}`}
            >
              <Info className="size-3" />
            </button>
          </InfoTooltip>
        ) : null}
      </div>

      {/* Numero grande e isolado: algarismos proporcionais, nao tabulares. */}
      <p className="text-ink mt-2 text-3xl font-semibold tracking-tight">{formatted}</p>

      <div className="mt-2.5 flex items-center gap-1.5 text-xs">
        <span
          className={cn(
            'inline-flex items-center gap-1 font-medium',
            direction === 'good' && 'text-good',
            direction === 'bad' && 'text-critical',
            direction === 'flat' && 'text-ink-muted',
          )}
        >
          {direction === 'good' ? (
            <ArrowUpRight className="size-3.5" aria-hidden="true" />
          ) : direction === 'bad' ? (
            <ArrowDownRight className="size-3.5" aria-hidden="true" />
          ) : (
            <ArrowRight className="size-3.5" aria-hidden="true" />
          )}
          {formatChange(kpi.changePct)}
        </span>
        <span className="text-ink-muted">vs. periodo anterior</span>
      </div>
    </Card>
  );
}

type Direction = 'good' | 'bad' | 'flat';

/**
 * Traduz a variacao em julgamento.
 *
 * `changePct === null` significa que o periodo anterior nao tinha base de
 * comparacao -- e nesse caso a resposta honesta e "sem comparacao", nunca uma
 * seta apontando para algum lado.
 */
function resolveDirection(kpi: KpiValue): Direction {
  if (kpi.changePct === null || kpi.changePct === 0) return 'flat';
  const improved = kpi.betterWhen === 'HIGHER' ? kpi.changePct > 0 : kpi.changePct < 0;
  return improved ? 'good' : 'bad';
}
