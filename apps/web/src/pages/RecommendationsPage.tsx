import { useMemo } from 'react';
import {
  AlertTriangle,
  Ban,
  Calculator,
  CircleAlert,
  Info,
  Loader2,
  Sparkles,
  Target,
} from 'lucide-react';
import {
  PRIORITY_LABELS,
  RECOMMENDATION_TYPE_LABELS,
  type Recommendation,
  type SkippedRule,
} from '@cod/shared';
import { Badge } from '@/components/ui/badge';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';
import { InfoTooltip } from '@/components/ui/tooltip';
import { EmptyState, ErrorState } from '@/components/common/StateViews';
import { usePeriod } from '@/lib/period';
import { useNarratedRecommendations, useRecommendations } from '@/lib/queries';
import { formatDecimal, formatInt } from '@/lib/format';
import { cn } from '@/lib/utils';

/**
 * Recomendacoes.
 *
 * A tela e construida para deixar visivel a separacao que sustenta o modulo:
 * o que foi CALCULADO por regra aparece sempre; o que foi ESCRITO pelo modelo
 * aparece marcado como tal, e some sem quebrar nada quando o modelo nao esta
 * disponivel. Um painel que apresenta as duas coisas com o mesmo peso ensina o
 * usuario a nao distinguir uma da outra.
 */
export function RecommendationsPage() {
  const { params } = usePeriod();

  // Etapa 1: regras (milissegundos). Etapa 2: narracao (segundos).
  const base = useRecommendations(params);
  const narrated = useNarratedRecommendations(params, base.isSuccess);

  /**
   * Mescla a narracao na lista ja exibida, casando por id.
   *
   * Nao substitui a lista inteira pela versao narrada: as duas consultas podem
   * ter sido calculadas em instantes diferentes, e trocar o conteudo faria os
   * cards saltarem na tela quando o texto chegasse.
   */
  const recommendations = useMemo(() => {
    if (!base.data) return [];
    if (!narrated.data) return base.data.recommendations;

    const byId = new Map(narrated.data.recommendations.map((item) => [item.id, item.narration]));
    return base.data.recommendations.map((item) => ({
      ...item,
      narration: byId.get(item.id) ?? item.narration,
    }));
  }, [base.data, narrated.data]);

  if (base.isError) {
    return (
      <Card>
        <ErrorState error={base.error} onRetry={() => void base.refetch()} />
      </Card>
    );
  }

  return (
    <div className="space-y-5">
      <MethodNote
        computedInMs={base.data?.computedInMs ?? null}
        narratorStatus={
          narrated.isFetching
            ? 'LOADING'
            : (narrated.data?.narrator.status ?? (narrated.isError ? 'UNAVAILABLE' : 'LOADING'))
        }
        narratorModel={narrated.data?.narrator.model ?? null}
        narratorReason={
          narrated.data?.narrator.reason ??
          (narrated.isError ? narrated.error.message : undefined)
        }
      />

      {base.isLoading ? (
        <div className="space-y-4">
          {[0, 1, 2].map((index) => (
            <Skeleton key={index} className="h-52 w-full" />
          ))}
        </div>
      ) : recommendations.length === 0 ? (
        <Card>
          <EmptyState
            title="Nenhuma recomendacao no periodo"
            description="Nenhuma metrica ficou fora do esperado com amostra suficiente para sustentar uma conclusao. Amplie o periodo para dar mais dados as regras."
          />
        </Card>
      ) : (
        <div className="space-y-4">
          {recommendations.map((recommendation) => (
            <RecommendationCard key={recommendation.id} recommendation={recommendation} />
          ))}
        </div>
      )}

      {base.data && base.data.skipped.length > 0 ? (
        <SkippedSection skipped={base.data.skipped} />
      ) : null}
    </div>
  );
}

// ---------------------------------------------------------------------------

function MethodNote({
  computedInMs,
  narratorStatus,
  narratorModel,
  narratorReason,
}: {
  computedInMs: number | null;
  narratorStatus: 'OK' | 'UNAVAILABLE' | 'SKIPPED' | 'LOADING';
  narratorModel: string | null;
  narratorReason?: string;
}) {
  return (
    <Card className="px-5 py-4">
      <div className="flex flex-wrap items-start gap-x-6 gap-y-3">
        <div className="flex min-w-[16rem] flex-1 items-start gap-3">
          <div className="bg-series-1/15 text-series-1 mt-0.5 flex size-8 shrink-0 items-center justify-center rounded">
            <Calculator className="size-4" />
          </div>
          <div>
            <p className="text-ink text-sm font-medium">
              Prioridades calculadas por regra de negocio
            </p>
            <p className="text-ink-muted mt-0.5 text-xs">
              Score = gravidade x confianca da amostra x relevancia. Nenhum modelo decide o que
              aparece aqui.
              {computedInMs !== null ? ` Calculado em ${computedInMs}ms.` : ''}
            </p>
          </div>
        </div>

        <div className="flex min-w-[16rem] flex-1 items-start gap-3">
          <div
            className={cn(
              'mt-0.5 flex size-8 shrink-0 items-center justify-center rounded',
              narratorStatus === 'OK'
                ? 'bg-accent/15 text-accent'
                : 'bg-elevated text-ink-muted',
            )}
          >
            {narratorStatus === 'LOADING' ? (
              <Loader2 className="size-4 animate-spin" />
            ) : (
              <Sparkles className="size-4" />
            )}
          </div>
          <div>
            <p className="text-ink text-sm font-medium">
              O LLM apenas explica o resultado
              {narratorModel ? (
                <span className="text-ink-muted ml-1.5 font-mono text-xs font-normal">
                  {narratorModel}
                </span>
              ) : null}
            </p>
            <p className="text-ink-muted mt-0.5 text-xs">
              {narratorStatus === 'LOADING'
                ? 'Gerando as explicacoes… as recomendacoes ao lado ja estao completas.'
                : narratorStatus === 'OK'
                  ? 'Ele recebe o score e os fatores ja calculados e escreve a justificativa. Roda localmente — nenhum dado sai da maquina.'
                  : (narratorReason ??
                    'Modelo indisponivel. As recomendacoes seguem completas, sem o texto explicativo.')}
            </p>
          </div>
        </div>
      </div>
    </Card>
  );
}

const PRIORITY_STYLE = {
  HIGH: { variant: 'critical' as const, icon: AlertTriangle },
  MEDIUM: { variant: 'warning' as const, icon: CircleAlert },
  LOW: { variant: 'neutral' as const, icon: Info },
};

function RecommendationCard({ recommendation }: { recommendation: Recommendation }) {
  const style = PRIORITY_STYLE[recommendation.priority];
  const Icon = style.icon;
  const { narration } = recommendation;

  return (
    <Card>
      <CardHeader>
        <div className="min-w-0 flex-1">
          <div className="mb-2 flex flex-wrap items-center gap-2">
            <Badge variant={style.variant}>
              <Icon className="size-3" aria-hidden="true" />
              Prioridade {PRIORITY_LABELS[recommendation.priority].toLowerCase()}
            </Badge>
            <Badge variant="neutral">
              {RECOMMENDATION_TYPE_LABELS[recommendation.type]}
            </Badge>
            <InfoTooltip label={recommendation.scoring.formula}>
              <span className="text-ink-muted tabular cursor-help text-xs">
                score {formatDecimal(recommendation.score)}
              </span>
            </InfoTooltip>
          </div>

          <CardTitle className="text-base leading-snug">{recommendation.title}</CardTitle>

          <CardDescription className="mt-1.5 flex items-start gap-1.5 text-xs">
            <Target className="mt-0.5 size-3 shrink-0" aria-hidden="true" />
            <span className="text-ink-2">{recommendation.action}</span>
          </CardDescription>
        </div>
      </CardHeader>

      <CardContent className="space-y-4">
        {/* Narracao: sempre rotulada como gerada por modelo. */}
        <NarrationBlock narration={narration} />

        {/* Fatores: a conta que produziu o score. */}
        <div>
          <p className="text-ink-muted mb-2 text-[11px] font-semibold tracking-wider uppercase">
            Por que este score
          </p>
          <ul className="space-y-2.5">
            {recommendation.factors.map((factor) => (
              <li key={factor.label} className="border-hairline rounded-md border px-3 py-2.5">
                <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
                  <span className="text-ink text-sm font-medium">{factor.label}</span>
                  <span className="flex items-baseline gap-2">
                    <span className="text-ink tabular text-sm font-semibold">{factor.value}</span>
                    {factor.benchmark ? (
                      <span className="text-ink-muted text-xs">vs. {factor.benchmark}</span>
                    ) : null}
                  </span>
                </div>

                <p className="text-ink-muted mt-1.5 text-xs leading-relaxed">
                  {factor.explanation}
                </p>

                {/* Barra de contribuicao: mostra a parcela do score. */}
                <div className="mt-2 flex items-center gap-2">
                  <div className="bg-elevated h-1 flex-1 overflow-hidden rounded-full">
                    <div
                      className="bg-series-1 h-full rounded-full"
                      style={{ width: `${Math.round(factor.weight * 100)}%` }}
                    />
                  </div>
                  <span className="text-ink-muted tabular w-24 shrink-0 text-right text-[11px]">
                    {formatDecimal(factor.contribution)} do score
                  </span>
                </div>
              </li>
            ))}
          </ul>
        </div>

        {/* Evidencia */}
        <div className="border-hairline flex flex-wrap items-center gap-x-4 gap-y-1.5 border-t pt-3 text-xs">
          <span className="text-ink-muted">
            Base:{' '}
            <strong className="text-ink-2 font-medium">
              {recommendation.evidence.sampleLabel}
            </strong>
          </span>
          <InfoTooltip label="Abaixo deste piso a regra nao roda. Sem ele, uma sequencia de azar em poucas partidas viraria diagnostico.">
            <span className="text-ink-muted cursor-help">
              piso da regra: {formatInt(recommendation.evidence.minimumSample)}
            </span>
          </InfoTooltip>
          <span className="text-ink-muted">
            Confira em: {recommendation.evidence.sources.join(' · ')}
          </span>
        </div>
      </CardContent>
    </Card>
  );
}

function NarrationBlock({ narration }: { narration: Recommendation['narration'] }) {
  if (narration.status === 'OK' && narration.text) {
    return (
      <div className="bg-accent/8 border-accent/20 rounded-md border px-3.5 py-3">
        <p className="text-accent mb-1.5 flex items-center gap-1.5 text-[11px] font-semibold tracking-wider uppercase">
          <Sparkles className="size-3" aria-hidden="true" />
          Explicacao gerada por IA
        </p>
        <p className="text-ink-2 text-sm leading-relaxed">{narration.text}</p>
      </div>
    );
  }

  return (
    <div className="border-hairline rounded-md border border-dashed px-3.5 py-2.5">
      <p className="text-ink-muted flex items-center gap-1.5 text-xs">
        <Sparkles className="size-3 shrink-0" aria-hidden="true" />
        {narration.status === 'SKIPPED' && narration.reason
          ? narration.reason
          : narration.status === 'UNAVAILABLE'
            ? (narration.reason ?? 'Explicacao em linguagem natural indisponivel.')
            : 'Gerando explicacao…'}
        <span className="text-ink-muted/70">
          A recomendacao acima nao depende disso — ela ja esta completa.
        </span>
      </p>
    </div>
  );
}

/**
 * O que o motor NAO concluiu, e por que.
 *
 * Tao importante quanto a lista de recomendacoes. Sem esta secao, o usuario
 * assume que ausencia de alerta significa ausencia de problema -- quando muitas
 * vezes significa apenas amostra insuficiente para afirmar qualquer coisa.
 */
function SkippedSection({ skipped }: { skipped: SkippedRule[] }) {
  return (
    <Card>
      <CardHeader>
        <div>
          <CardTitle className="flex items-center gap-2">
            <Ban className="text-ink-muted size-3.5" aria-hidden="true" />
            Regras que nao concluiram ({skipped.length})
          </CardTitle>
          <CardDescription>
            Ausencia de alerta nao e o mesmo que ausencia de problema. Estas regras rodaram e
            pararam por falta de base — e dizem exatamente o que faltou.
          </CardDescription>
        </div>
      </CardHeader>
      <CardContent>
        <ul className="space-y-2">
          {skipped.map((item, index) => (
            <li
              key={`${item.type}-${item.subject}-${index}`}
              className="border-hairline flex flex-wrap items-baseline gap-x-2 gap-y-0.5 border-b pb-2 text-xs last:border-0 last:pb-0"
            >
              <span className="text-ink-2 font-medium">{item.subject}</span>
              <span className="text-ink-muted/60">
                {RECOMMENDATION_TYPE_LABELS[item.type]}
              </span>
              <span className="text-ink-muted w-full sm:w-auto sm:flex-1">{item.reason}</span>
            </li>
          ))}
        </ul>
      </CardContent>
    </Card>
  );
}
