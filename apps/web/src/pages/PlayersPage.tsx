import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { Search } from 'lucide-react';
import { PLATFORMS, PLATFORM_LABELS } from '@cod/shared';
import { SectionCard } from '@/components/common/SectionCard';
import { EmptyState, TableSkeleton } from '@/components/common/StateViews';
import { Pagination } from './MatchesPage';
import { Badge } from '@/components/ui/badge';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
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
import { usePlayers } from '@/lib/queries';
import { formatDecimal, formatInt, formatPercent, formatRatio, formatShortDate } from '@/lib/format';
import { cn } from '@/lib/utils';

const PAGE_SIZE = 20;
const ALL = 'ALL';

const SORT_OPTIONS = [
  { value: 'kd', label: 'K/D' },
  { value: 'winRate', label: 'Taxa de vitoria' },
  { value: 'scorePerMinute', label: 'Score por minuto' },
  { value: 'accuracy', label: 'Precisao' },
  { value: 'matches', label: 'Partidas' },
] as const;

export function PlayersPage() {
  const { params } = usePeriod();

  const [page, setPage] = useState(1);
  const [searchInput, setSearchInput] = useState('');
  const [platform, setPlatform] = useState<string>(ALL);
  const [sort, setSort] = useState<string>('kd');

  /**
   * Debounce da busca.
   *
   * Sem ele, cada tecla digitada vira uma chave de cache diferente e uma
   * requisicao -- "Ghost" dispara cinco chamadas, das quais quatro sao
   * descartadas. 300ms e o intervalo em que a digitacao ainda parece
   * instantanea e as chamadas intermediarias desaparecem.
   */
  const [search, setSearch] = useState('');
  useEffect(() => {
    const timer = setTimeout(() => {
      setSearch(searchInput.trim());
      setPage(1);
    }, 300);
    return () => clearTimeout(timer);
  }, [searchInput]);

  const query = usePlayers(
    useMemo(
      () => ({
        ...params,
        page,
        pageSize: PAGE_SIZE,
        sort,
        order: 'desc',
        ...(search ? { search } : {}),
        ...(platform !== ALL ? { platform } : {}),
      }),
      [params, page, sort, search, platform],
    ),
  );

  const data = query.data;

  return (
    <SectionCard
      title="Ranking de jogadores"
      description={
        data
          ? `${formatInt(data.total)} ${data.total === 1 ? 'jogador' : 'jogadores'} com atividade no periodo`
          : undefined
      }
      isLoading={query.isLoading}
      error={query.isError ? query.error : undefined}
      onRetry={() => void query.refetch()}
      skeleton={<TableSkeleton rows={10} columns={7} />}
      contentClassName="px-0 pt-0"
      actions={
        <div className="flex flex-wrap items-center gap-2">
          <div className="relative">
            <Search
              className="text-ink-muted pointer-events-none absolute top-1/2 left-2.5 size-3.5 -translate-y-1/2"
              aria-hidden="true"
            />
            <input
              type="search"
              value={searchInput}
              onChange={(event) => setSearchInput(event.target.value)}
              placeholder="Buscar gamertag"
              aria-label="Buscar gamertag"
              className="bg-elevated border-hairline text-ink placeholder:text-ink-muted h-9 w-44 rounded-md border pr-3 pl-8 text-sm outline-none"
            />
          </div>

          <Select
            value={platform}
            onValueChange={(value) => {
              setPlatform(value);
              setPage(1);
            }}
          >
            <SelectTrigger className="w-[9.5rem]" aria-label="Filtrar por plataforma">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value={ALL}>Todas as plataformas</SelectItem>
              {PLATFORMS.map((value) => (
                <SelectItem key={value} value={value}>
                  {PLATFORM_LABELS[value]}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>

          <Select
            value={sort}
            onValueChange={(value) => {
              setSort(value);
              setPage(1);
            }}
          >
            <SelectTrigger className="w-[11rem]" aria-label="Ordenar por">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {SORT_OPTIONS.map((option) => (
                <SelectItem key={option.value} value={option.value}>
                  Ordenar por {option.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
      }
    >
      {data && data.items.length === 0 ? (
        <EmptyState
          title="Nenhum jogador encontrado"
          description="Nenhum jogador combina com a busca e os filtros neste periodo."
        />
      ) : data ? (
        <>
          <TableWrapper>
            <Table>
              <TableHeader>
                <TableRow className="hover:bg-transparent">
                  <TableHead className="w-12 pl-5">#</TableHead>
                  <TableHead>Jogador</TableHead>
                  <TableHead>Plataforma</TableHead>
                  <TableHead className="text-right">Partidas</TableHead>
                  <TableHead className="text-right">Kills</TableHead>
                  <TableHead className="text-right">Mortes</TableHead>
                  <TableHead className="text-right">K/D</TableHead>
                  <TableHead className="text-right">Vitorias</TableHead>
                  <TableHead className="text-right">Score/min</TableHead>
                  <TableHead className="text-right">Precisao</TableHead>
                  <TableHead className="pr-5 text-right">Ultimo dia</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {data.items.map((player, index) => (
                  <TableRow key={player.playerId} className={cn(player.isOwner && 'bg-series-1/8')}>
                    <TableCell className="text-ink-muted tabular pl-5">
                      {(data.page - 1) * data.pageSize + index + 1}
                    </TableCell>
                    <TableCell>
                      <Link
                        to={`/jogadores/${player.playerId}`}
                        className="hover:text-ink inline-flex items-center gap-2 transition-colors"
                      >
                        <span
                          className={cn(
                            'font-medium',
                            player.isOwner ? 'text-ink' : 'text-ink-2',
                          )}
                        >
                          {player.gamertag}
                        </span>
                        {player.isOwner ? (
                          <Badge variant="accent" className="px-1.5 py-0 text-[10px]">
                            voce
                          </Badge>
                        ) : null}
                      </Link>
                    </TableCell>
                    <TableCell className="text-ink-muted">
                      {PLATFORM_LABELS[player.platform]}
                    </TableCell>
                    <TableCell className="tabular text-right">
                      {formatInt(player.matches)}
                    </TableCell>
                    <TableCell className="tabular text-right">{formatInt(player.kills)}</TableCell>
                    <TableCell className="tabular text-right">{formatInt(player.deaths)}</TableCell>
                    <TableCell className="text-ink tabular text-right font-medium">
                      {formatRatio(player.kd)}
                    </TableCell>
                    <TableCell className="tabular text-right">
                      {formatPercent(player.winRate)}
                    </TableCell>
                    <TableCell className="tabular text-right">
                      {formatDecimal(player.scorePerMinute)}
                    </TableCell>
                    <TableCell className="tabular text-right">
                      {formatPercent(player.accuracy)}
                    </TableCell>
                    <TableCell className="text-ink-muted tabular pr-5 text-right">
                      {player.lastPlayedAt ? formatShortDate(player.lastPlayedAt) : '—'}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </TableWrapper>

          <Pagination
            page={data.page}
            totalPages={data.totalPages}
            total={data.total}
            pageSize={data.pageSize}
            onChange={setPage}
            isFetching={query.isFetching}
          />
        </>
      ) : null}
    </SectionCard>
  );
}
