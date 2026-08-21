import { useState } from 'react';
import type { LoadoutRow, WeaponStatsRow } from '@cod/shared';
import { SectionCard } from '@/components/common/SectionCard';
import { EmptyState, TableSkeleton } from '@/components/common/StateViews';
import { Badge } from '@/components/ui/badge';
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs';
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
import { useLoadouts, useWeapons } from '@/lib/queries';
import {
  categoryLabel,
  formatDecimal,
  formatDuration,
  formatInt,
  formatPercent,
  formatRatio,
} from '@/lib/format';
import { cn } from '@/lib/utils';

export function WeaponsPage() {
  const { params } = usePeriod();
  const [scope, setScope] = useState<'mine' | 'global'>('mine');

  const weapons = useWeapons({ ...params, global: scope === 'global' });
  const loadouts = useLoadouts(params);

  return (
    <div className="space-y-5">
      <SectionCard
        title={scope === 'mine' ? 'Suas armas' : 'Meta da base'}
        description={
          scope === 'mine'
            ? 'Desempenho das armas que voce usou no periodo'
            : 'O que a base inteira esta usando — util para comparar as suas escolhas com o meta'
        }
        isLoading={weapons.isLoading}
        error={weapons.isError ? weapons.error : undefined}
        onRetry={() => void weapons.refetch()}
        skeleton={<TableSkeleton rows={10} columns={7} />}
        contentClassName="px-0 pt-0"
        actions={
          <Tabs value={scope} onValueChange={(value) => setScope(value as 'mine' | 'global')}>
            <TabsList>
              <TabsTrigger value="mine">Minhas armas</TabsTrigger>
              <TabsTrigger value="global">Meta global</TabsTrigger>
            </TabsList>
          </Tabs>
        }
      >
        {weapons.data && weapons.data.length === 0 ? (
          <EmptyState
            title="Nenhuma arma registrada"
            description="Nao ha uso de arma registrado nesta janela de tempo."
          />
        ) : weapons.data ? (
          <WeaponsTable rows={weapons.data} showPickRate={scope === 'global'} />
        ) : null}
      </SectionCard>

      <SectionCard
        title="Seus loadouts"
        description="Desempenho por combinacao de classe — a base da recomendacao de troca"
        isLoading={loadouts.isLoading}
        error={loadouts.isError ? loadouts.error : undefined}
        onRetry={() => void loadouts.refetch()}
        skeleton={<TableSkeleton rows={4} columns={6} />}
        contentClassName="px-0 pt-0"
      >
        {loadouts.data && loadouts.data.length === 0 ? (
          <EmptyState title="Nenhum loadout cadastrado" />
        ) : loadouts.data ? (
          <LoadoutsTable rows={loadouts.data} />
        ) : null}
      </SectionCard>
    </div>
  );
}

// ---------------------------------------------------------------------------

function WeaponsTable({
  rows,
  showPickRate,
}: {
  rows: WeaponStatsRow[];
  showPickRate: boolean;
}) {
  return (
    <TableWrapper>
      <Table>
        <TableHeader>
          <TableRow className="hover:bg-transparent">
            <TableHead className="pl-5">Arma</TableHead>
            <TableHead>Classe</TableHead>
            <TableHead className="text-right">Kills</TableHead>
            <TableHead className="text-right">K/D</TableHead>
            <TableHead className="text-right">Precisao</TableHead>
            <TableHead className="text-right">Headshot</TableHead>
            <TableHead className="text-right">Kills/min</TableHead>
            {showPickRate ? (
              <TableHead className="text-right">
                <InfoTooltip label="Fracao dos jogadores ativos no periodo que usaram esta arma ao menos uma vez.">
                  <span className="cursor-help border-b border-dotted border-current">
                    Pick rate
                  </span>
                </InfoTooltip>
              </TableHead>
            ) : null}
            <TableHead className="pr-5 text-right">Tempo de uso</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {rows.map((row) => (
            <TableRow key={row.weaponId}>
              <TableCell className="text-ink pl-5 font-medium">{row.weaponName}</TableCell>
              <TableCell className="text-ink-muted">{categoryLabel(row.category)}</TableCell>
              <TableCell className="tabular text-right">{formatInt(row.kills)}</TableCell>
              <TableCell className="tabular text-right">{formatRatio(row.kd)}</TableCell>
              <TableCell className="tabular text-right">{formatPercent(row.accuracy)}</TableCell>
              <TableCell className="tabular text-right">
                {formatPercent(row.headshotRate)}
              </TableCell>
              <TableCell className="tabular text-right">
                {formatDecimal(row.killsPerMinute)}
              </TableCell>
              {showPickRate ? (
                <TableCell className="tabular text-right">{formatPercent(row.pickRate)}</TableCell>
              ) : null}
              <TableCell className="text-ink-muted tabular pr-5 text-right">
                {formatDuration(row.timeUsedSec)}
              </TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </TableWrapper>
  );
}

function LoadoutsTable({ rows }: { rows: LoadoutRow[] }) {
  // Referencia para destacar o pior loadout: o melhor K/D entre os que tem
  // amostra suficiente. Comparar contra um loadout usado 2 vezes produziria
  // alarme falso.
  const RELEVANT_SAMPLE = 15;
  const relevant = rows.filter((row) => row.matches >= RELEVANT_SAMPLE);
  const bestKd = relevant.length > 0 ? Math.max(...relevant.map((row) => row.kd)) : 0;

  return (
    <TableWrapper>
      <Table>
        <TableHeader>
          <TableRow className="hover:bg-transparent">
            <TableHead className="pl-5">Loadout</TableHead>
            <TableHead>Armas</TableHead>
            <TableHead>Perks</TableHead>
            <TableHead className="text-right">Partidas</TableHead>
            <TableHead className="text-right">K/D</TableHead>
            <TableHead className="text-right">Vitorias</TableHead>
            <TableHead className="pr-5 text-right">Precisao</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {rows.map((row) => {
            // Marca como fraco somente com amostra suficiente E distancia real
            // do melhor. Sem os dois criterios, a etiqueta vira ruido.
            const isWeak =
              row.matches >= RELEVANT_SAMPLE && bestKd > 0 && row.kd < bestKd * 0.7;

            return (
              <TableRow key={row.loadoutId}>
                <TableCell className="pl-5">
                  <span className="text-ink font-medium">{row.name}</span>
                  {isWeak ? (
                    <Badge variant="warning" className="ml-2 px-1.5 py-0 text-[10px]">
                      abaixo do seu padrao
                    </Badge>
                  ) : null}
                </TableCell>
                <TableCell className="text-ink-2">
                  {row.primaryWeaponName}
                  <span className="text-ink-muted"> + {row.secondaryWeaponName}</span>
                </TableCell>
                <TableCell className="text-ink-muted max-w-[16rem] truncate text-xs">
                  {row.perks.join(' · ')}
                </TableCell>
                <TableCell className="tabular text-right">{formatInt(row.matches)}</TableCell>
                <TableCell
                  className={cn(
                    'tabular text-right font-medium',
                    isWeak ? 'text-warning' : 'text-ink',
                  )}
                >
                  {formatRatio(row.kd)}
                </TableCell>
                <TableCell className="tabular text-right">{formatPercent(row.winRate)}</TableCell>
                <TableCell className="tabular pr-5 text-right">
                  {formatPercent(row.accuracy)}
                </TableCell>
              </TableRow>
            );
          })}
        </TableBody>
      </Table>
    </TableWrapper>
  );
}
