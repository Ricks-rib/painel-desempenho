import { Link, useParams } from 'react-router-dom';
import { ArrowLeft } from 'lucide-react';
import { PLATFORM_LABELS } from '@cod/shared';
import type { ModeBreakdown, WeaponBreakdown } from '@cod/shared';
import { SectionCard } from '@/components/common/SectionCard';
import { ChartSkeleton, ErrorState, TableSkeleton } from '@/components/common/StateViews';
import { TrendChart } from '@/components/charts/TrendChart';
import { Badge } from '@/components/ui/badge';
import { Card } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';
import { InfoTooltip } from '@/components/ui/tooltip';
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
import { usePlayer } from '@/lib/queries';
import {
  categoryLabel,
  formatDecimal,
  formatHours,
  formatInt,
  formatPercent,
  formatRatio,
  modeLabel,
} from '@/lib/format';

export function PlayerDetailPage() {
  const { playerId } = useParams<{ playerId: string }>();
  const { params } = usePeriod();
  const query = usePlayer(playerId ?? null, params);

  if (query.isError) {
    return (
      <Card>
        <ErrorState error={query.error} onRetry={() => void query.refetch()} />
      </Card>
    );
  }

  const player = query.data;

  return (
    <div className="space-y-5">
      <Link
        to="/jogadores"
        className="text-ink-muted hover:text-ink inline-flex items-center gap-1.5 text-xs transition-colors"
      >
        <ArrowLeft className="size-3.5" />
        Voltar ao ranking
      </Link>

      {/* Cartao de identidade + totais */}
      <Card className="p-5">
        {player ? (
          <>
            <div className="flex flex-wrap items-center gap-3">
              <div className="bg-series-1/20 text-series-1 flex size-11 items-center justify-center rounded-full text-sm font-semibold">
                {player.gamertag.slice(0, 2).toUpperCase()}
              </div>
              <div>
                <div className="flex items-center gap-2">
                  <h2 className="text-ink text-lg font-semibold">{player.gamertag}</h2>
                  {player.isOwner ? <Badge variant="accent">voce</Badge> : null}
                </div>
                <p className="text-ink-muted text-xs">
                  {PLATFORM_LABELS[player.platform]} · {formatInt(player.totals.matches)} partidas
                  no periodo · {formatHours(player.totals.timePlayedSec)} jogadas
                </p>
              </div>
            </div>

            <dl className="border-hairline mt-5 grid gap-x-6 gap-y-4 border-t pt-5 sm:grid-cols-3 lg:grid-cols-6">
              <Stat label="K/D" value={formatRatio(player.totals.kd)} />
              <Stat
                label="KDA"
                value={formatRatio(player.totals.kda)}
                hint="Kills mais metade das assistencias, dividido por mortes. Da credito a contribuicao em modo objetivo."
              />
              <Stat label="Vitorias" value={formatPercent(player.totals.winRate)} />
              <Stat label="Precisao" value={formatPercent(player.totals.accuracy)} />
              <Stat label="Headshot" value={formatPercent(player.totals.headshotRate)} />
              <Stat
                label="Consistencia"
                value={formatDecimal(player.totals.consistency)}
                hint="Desvio padrao do K/D partida a partida nas ultimas 50 partidas. Menor e mais regular: a media sozinha nao distingue quem faz 15 kills toda partida de quem alterna 5 e 25."
              />
            </dl>
          </>
        ) : (
          <div className="space-y-4">
            <Skeleton className="h-11 w-64" />
            <Skeleton className="h-16 w-full" />
          </div>
        )}
      </Card>

      <SectionCard
        title="Evolucao"
        description="Serie diaria do periodo selecionado"
        isLoading={!player}
        skeleton={<ChartSkeleton height={260} />}
      >
        {player ? <TrendChart data={player.trend} /> : null}
      </SectionCard>

      <div className="grid gap-4 xl:grid-cols-2">
        <SectionCard
          title="Desempenho por modo"
          description="K/D so e comparavel dentro do mesmo modo"
          isLoading={!player}
          skeleton={<TableSkeleton rows={6} columns={5} />}
          contentClassName="px-0 pt-0"
        >
          {player ? <ModeTable rows={player.byMode} /> : null}
        </SectionCard>

        <SectionCard
          title="Armas mais usadas"
          description="Ordenado por kills no periodo"
          isLoading={!player}
          skeleton={<TableSkeleton rows={6} columns={5} />}
          contentClassName="px-0 pt-0"
        >
          {player ? <WeaponTable rows={player.byWeapon.slice(0, 10)} /> : null}
        </SectionCard>
      </div>
    </div>
  );
}

function Stat({ label, value, hint }: { label: string; value: string; hint?: string }) {
  return (
    <div>
      <dt className="text-ink-muted flex items-center gap-1 text-xs">
        {hint ? (
          <InfoTooltip label={hint}>
            <span className="cursor-help border-b border-dotted border-current">{label}</span>
          </InfoTooltip>
        ) : (
          label
        )}
      </dt>
      <dd className="text-ink mt-1 text-xl font-semibold">{value}</dd>
    </div>
  );
}

function ModeTable({ rows }: { rows: ModeBreakdown[] }) {
  return (
    <TableWrapper>
      <Table>
        <TableHeader>
          <TableRow className="hover:bg-transparent">
            <TableHead className="pl-5">Modo</TableHead>
            <TableHead className="text-right">Partidas</TableHead>
            <TableHead className="text-right">K/D</TableHead>
            <TableHead className="text-right">Vitorias</TableHead>
            <TableHead className="text-right">Precisao</TableHead>
            <TableHead className="pr-5 text-right">Score/min</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {rows.map((row) => (
            <TableRow key={row.mode}>
              <TableCell className="text-ink pl-5 font-medium">{modeLabel(row.mode)}</TableCell>
              <TableCell className="tabular text-right">{formatInt(row.matches)}</TableCell>
              <TableCell className="tabular text-right">{formatRatio(row.kd)}</TableCell>
              <TableCell className="tabular text-right">{formatPercent(row.winRate)}</TableCell>
              <TableCell className="tabular text-right">{formatPercent(row.accuracy)}</TableCell>
              <TableCell className="tabular pr-5 text-right">
                {formatDecimal(row.scorePerMinute)}
              </TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </TableWrapper>
  );
}

function WeaponTable({ rows }: { rows: WeaponBreakdown[] }) {
  return (
    <TableWrapper>
      <Table>
        <TableHeader>
          <TableRow className="hover:bg-transparent">
            <TableHead className="pl-5">Arma</TableHead>
            <TableHead>Classe</TableHead>
            <TableHead className="text-right">Kills</TableHead>
            <TableHead className="text-right">Uso</TableHead>
            <TableHead className="text-right">Precisao</TableHead>
            <TableHead className="pr-5 text-right">Headshot</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {rows.map((row) => (
            <TableRow key={row.weaponId}>
              <TableCell className="text-ink pl-5 font-medium">{row.weaponName}</TableCell>
              <TableCell className="text-ink-muted">{categoryLabel(row.category)}</TableCell>
              <TableCell className="tabular text-right">{formatInt(row.kills)}</TableCell>
              <TableCell className="tabular text-right">{formatPercent(row.usageShare)}</TableCell>
              <TableCell className="tabular text-right">{formatPercent(row.accuracy)}</TableCell>
              <TableCell className="tabular pr-5 text-right">
                {formatPercent(row.headshotRate)}
              </TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </TableWrapper>
  );
}
