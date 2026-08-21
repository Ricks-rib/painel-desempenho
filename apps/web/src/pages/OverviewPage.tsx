import { Link } from 'react-router-dom';
import { ArrowUpRight, Minus, TrendingDown, TrendingUp } from 'lucide-react';
import type { TopPlayerRow } from '@cod/shared';
import { KpiCard } from '@/components/common/KpiCard';
import { SectionCard } from '@/components/common/SectionCard';
import { SyncIndicator } from '@/components/common/SyncIndicator';
import { ChartSkeleton, EmptyState, ErrorState, TableSkeleton } from '@/components/common/StateViews';
import { CategoryBars } from '@/components/charts/CategoryBars';
import { ResultDonut } from '@/components/charts/ResultDonut';
import { TrendChart } from '@/components/charts/TrendChart';
import { Badge } from '@/components/ui/badge';
import { Card } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
  TableWrapper,
} from '@/components/ui/table';
import { usePeriod } from '@/lib/period';
import { useMe, useOverview } from '@/lib/queries';
import { formatDecimal, formatInt, formatPercent, formatRatio } from '@/lib/format';
import { cn } from '@/lib/utils';

export function OverviewPage() {
  const { params } = usePeriod();
  const overview = useOverview(params);
  const me = useMe(params);

  if (overview.isError) {
    return (
      <Card>
        <ErrorState error={overview.error} onRetry={() => void overview.refetch()} />
      </Card>
    );
  }

  const data = overview.data;

  return (
    <div className="space-y-5">
      {/* Estado da sincronizacao: a primeira coisa a ler, porque define o
          quanto confiar em tudo abaixo. */}
      <Card className="px-5 py-3">
        {data ? <SyncIndicator sync={data.sync} /> : <Skeleton className="h-5 w-96" />}
      </Card>

      {/* Indicadores */}
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <KpiCard
          label="Partidas no periodo"
          kpi={data?.kpis.totalMatches ?? EMPTY_KPI}
          formatted={formatInt(data?.kpis.totalMatches.value ?? 0)}
          hint="Partidas suas registradas na janela selecionada."
          isLoading={!data}
        />
        <KpiCard
          label="K/D medio"
          kpi={data?.kpis.avgKd ?? EMPTY_KPI}
          formatted={formatRatio(data?.kpis.avgKd.value ?? 0)}
          hint="Kills divididas por mortes no periodo inteiro (nao a media dos K/D de cada partida — as duas contas dao resultados diferentes)."
          isLoading={!data}
        />
        <KpiCard
          label="Taxa de vitoria"
          kpi={data?.kpis.winRate ?? EMPTY_KPI}
          formatted={formatPercent(data?.kpis.winRate.value ?? 0)}
          hint="Vitorias sobre o total de partidas. Empate conta como meia vitoria."
          isLoading={!data}
        />
        <KpiCard
          label="Score por minuto"
          kpi={data?.kpis.scorePerMinute ?? EMPTY_KPI}
          formatted={formatDecimal(data?.kpis.scorePerMinute.value ?? 0)}
          hint="Melhor indicador de contribuicao em modo objetivo que o K/D, porque captura captura de ponto e defesa, nao so combate."
          isLoading={!data}
        />
      </div>

      {/* Graficos */}
      <div className="grid gap-4 lg:grid-cols-2">
        <SectionCard
          title="Distribuicao de resultados"
          description="Vitorias, derrotas e empates no periodo"
          isLoading={!data}
          skeleton={<ChartSkeleton height={220} />}
        >
          {data ? <ResultDonut data={data.resultDistribution} /> : null}
        </SectionCard>

        <SectionCard
          title="Kills por classe de arma"
          description="Onde as suas eliminacoes foram feitas"
          isLoading={!data}
          skeleton={<ChartSkeleton height={220} />}
        >
          {data ? <CategoryBars data={data.killsByWeaponCategory} /> : null}
        </SectionCard>
      </div>

      {/* Evolucao */}
      <SectionCard
        title="Evolucao no periodo"
        description="Uma metrica por vez — escalas diferentes nao dividem o mesmo eixo"
        isLoading={me.isLoading}
        error={me.isError ? me.error : undefined}
        onRetry={() => void me.refetch()}
        skeleton={<ChartSkeleton height={260} />}
      >
        {me.data ? <TrendChart data={me.data.trend} /> : null}
      </SectionCard>

      {/* Ranking */}
      <SectionCard
        title="Top jogadores"
        description={
          data
            ? `Ranqueados por K/D · ${formatInt(data.rankedPlayers)} jogadores com 5+ partidas no periodo`
            : 'Ranqueados por K/D'
        }
        isLoading={!data}
        skeleton={<TableSkeleton rows={8} columns={6} />}
        contentClassName="px-0 pt-0"
        actions={
          <Link
            to="/jogadores"
            className="text-ink-muted hover:text-ink inline-flex items-center gap-1 text-xs transition-colors"
          >
            Ver todos
            <ArrowUpRight className="size-3" />
          </Link>
        }
      >
        {data ? <TopPlayersTable rows={data.topPlayers} ownerRank={data.ownerRank} /> : null}
      </SectionCard>
    </div>
  );
}

// ---------------------------------------------------------------------------

function TopPlayersTable({ rows, ownerRank }: { rows: TopPlayerRow[]; ownerRank: number | null }) {
  if (rows.length === 0) {
    return (
      <EmptyState
        title="Ninguem ranqueado no periodo"
        description="Sao necessarias ao menos 5 partidas para entrar no ranking — sem esse piso, quem jogou uma vez lideraria por sorte."
      />
    );
  }

  return (
    <TableWrapper>
      <Table>
        <TableHeader>
          <TableRow className="hover:bg-transparent">
            <TableHead className="w-12 pl-5">#</TableHead>
            <TableHead>Jogador</TableHead>
            <TableHead className="text-right">Partidas</TableHead>
            <TableHead className="text-right">K/D</TableHead>
            <TableHead className="text-right">Vitorias</TableHead>
            <TableHead className="text-right">Score/min</TableHead>
            <TableHead className="text-right">Precisao</TableHead>
            <TableHead className="pr-5 text-right">Tendencia</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {rows.map((row, index) => {
            // Salto de posicao => a linha do dono foi anexada fora do topo.
            const previous = rows[index - 1];
            const isGap = previous !== undefined && row.rank > previous.rank + 1;

            return (
              <TableRow
                key={row.playerId}
                className={cn(
                  row.isOwner && 'bg-series-1/8',
                  isGap && 'border-t-hairline border-t-2',
                )}
              >
                <TableCell className="text-ink-muted tabular pl-5">{row.rank}</TableCell>
                <TableCell>
                  <Link
                    to={`/jogadores/${row.playerId}`}
                    className="hover:text-ink inline-flex items-center gap-2 transition-colors"
                  >
                    <span className={cn('font-medium', row.isOwner ? 'text-ink' : 'text-ink-2')}>
                      {row.gamertag}
                    </span>
                    {row.isOwner ? (
                      <Badge variant="accent" className="px-1.5 py-0 text-[10px]">
                        voce
                      </Badge>
                    ) : null}
                  </Link>
                </TableCell>
                <TableCell className="tabular text-right">{formatInt(row.matches)}</TableCell>
                <TableCell className="text-ink tabular text-right font-medium">
                  {formatRatio(row.kd)}
                </TableCell>
                <TableCell className="tabular text-right">{formatPercent(row.winRate)}</TableCell>
                <TableCell className="tabular text-right">
                  {formatDecimal(row.scorePerMinute)}
                </TableCell>
                <TableCell className="tabular text-right">{formatPercent(row.accuracy)}</TableCell>
                <TableCell className="pr-5 text-right">
                  <TrendCell value={row.kdTrend} />
                </TableCell>
              </TableRow>
            );
          })}
        </TableBody>
      </Table>

      {ownerRank !== null && ownerRank > rows.length ? null : null}
    </TableWrapper>
  );
}

/**
 * Tendencia do K/D.
 *
 * O valor e a inclinacao de uma regressao sobre os K/D diarios do periodo, e
 * nao a diferenca entre a primeira e a ultima partida -- a diferenca entre
 * pontas confunde um dia ruim isolado com uma queda real. A faixa morta evita
 * chamar de "tendencia" o que e so ruido.
 */
function TrendCell({ value }: { value: number }) {
  const DEAD_ZONE = 0.005;

  if (Math.abs(value) < DEAD_ZONE) {
    return (
      <span className="text-ink-muted inline-flex items-center justify-end gap-1 text-xs">
        <Minus className="size-3" aria-hidden="true" />
        estavel
      </span>
    );
  }

  const rising = value > 0;
  const Icon = rising ? TrendingUp : TrendingDown;

  return (
    <span
      className={cn(
        'inline-flex items-center justify-end gap-1 text-xs font-medium',
        rising ? 'text-good' : 'text-critical',
      )}
    >
      <Icon className="size-3" aria-hidden="true" />
      {rising ? 'subindo' : 'caindo'}
    </span>
  );
}

/** Placeholder de KPI enquanto o dado carrega. */
const EMPTY_KPI = {
  value: 0,
  previousValue: 0,
  changePct: null,
  betterWhen: 'HIGHER',
} as const;
