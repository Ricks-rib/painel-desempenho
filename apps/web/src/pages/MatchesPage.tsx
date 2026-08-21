import { useState } from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { GAME_MODES, MATCH_RESULTS, MATCH_RESULT_LABELS } from '@cod/shared';
import type { MatchListItem } from '@cod/shared';
import { SectionCard } from '@/components/common/SectionCard';
import { EmptyState, TableSkeleton } from '@/components/common/StateViews';
import { MatchDetailDialog } from '@/components/matches/MatchDetailDialog';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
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
import { useMatches, useMeta } from '@/lib/queries';
import {
  formatDateTime,
  formatDuration,
  formatInt,
  formatPercent,
  formatRatio,
  modeLabel,
} from '@/lib/format';

const PAGE_SIZE = 20;
const ALL = 'ALL';

export function MatchesPage() {
  const { params } = usePeriod();
  const { data: meta } = useMeta();

  const [page, setPage] = useState(1);
  const [mode, setMode] = useState<string>(ALL);
  const [result, setResult] = useState<string>(ALL);
  const [mapId, setMapId] = useState<string>(ALL);
  const [openMatchId, setOpenMatchId] = useState<string | null>(null);

  const query = useMatches({
    ...params,
    page,
    pageSize: PAGE_SIZE,
    ...(mode !== ALL ? { mode } : {}),
    ...(result !== ALL ? { result } : {}),
    ...(mapId !== ALL ? { mapId } : {}),
  });

  /** Trocar filtro sem voltar para a pagina 1 mostraria "pagina 7 de 2". */
  const applyFilter = (setter: (value: string) => void) => (value: string) => {
    setter(value);
    setPage(1);
  };

  const data = query.data;

  return (
    <>
      <SectionCard
        title="Historico de partidas"
        description={
          data
            ? `${formatInt(data.total)} ${data.total === 1 ? 'partida' : 'partidas'} no periodo`
            : undefined
        }
        isLoading={query.isLoading}
        error={query.isError ? query.error : undefined}
        onRetry={() => void query.refetch()}
        skeleton={<TableSkeleton rows={10} columns={7} />}
        contentClassName="px-0 pt-0"
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <Select value={mode} onValueChange={applyFilter(setMode)}>
              <SelectTrigger className="w-[11rem]" aria-label="Filtrar por modo">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value={ALL}>Todos os modos</SelectItem>
                {GAME_MODES.map((value) => (
                  <SelectItem key={value} value={value}>
                    {modeLabel(value)}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>

            <Select value={mapId} onValueChange={applyFilter(setMapId)}>
              <SelectTrigger className="w-[9.5rem]" aria-label="Filtrar por mapa">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value={ALL}>Todos os mapas</SelectItem>
                {/* As opcoes vem da API, nao de uma lista escrita a mao no
                    frontend — que divergiria do banco na primeira mudanca. */}
                {(meta?.maps ?? []).map((map) => (
                  <SelectItem key={map.id} value={map.id}>
                    {map.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>

            <Select value={result} onValueChange={applyFilter(setResult)}>
              <SelectTrigger className="w-[9rem]" aria-label="Filtrar por resultado">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value={ALL}>Todos os resultados</SelectItem>
                {MATCH_RESULTS.map((value) => (
                  <SelectItem key={value} value={value}>
                    {MATCH_RESULT_LABELS[value]}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        }
      >
        {data && data.items.length === 0 ? (
          <EmptyState
            title="Nenhuma partida encontrada"
            description="Nenhuma partida combina com os filtros aplicados neste periodo. Tente ampliar a janela ou limpar os filtros."
          />
        ) : data ? (
          <>
            <TableWrapper>
              <Table>
                <TableHeader>
                  <TableRow className="hover:bg-transparent">
                    <TableHead className="pl-5">Quando</TableHead>
                    <TableHead>Modo</TableHead>
                    <TableHead>Mapa</TableHead>
                    <TableHead>Resultado</TableHead>
                    <TableHead className="text-right">Placar</TableHead>
                    <TableHead className="text-right">K/D/A</TableHead>
                    <TableHead className="text-right">K/D</TableHead>
                    <TableHead className="text-right">Precisao</TableHead>
                    <TableHead>Arma principal</TableHead>
                    <TableHead className="pr-5 text-right">Duracao</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {data.items.map((match) => (
                    <MatchRow
                      key={match.matchId}
                      match={match}
                      onOpen={() => setOpenMatchId(match.matchId)}
                    />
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

      <MatchDetailDialog matchId={openMatchId} onClose={() => setOpenMatchId(null)} />
    </>
  );
}

// ---------------------------------------------------------------------------

function MatchRow({ match, onOpen }: { match: MatchListItem; onOpen: () => void }) {
  const resultVariant =
    match.result === 'WIN' ? 'good' : match.result === 'LOSS' ? 'critical' : 'neutral';

  return (
    <TableRow
      className="cursor-pointer"
      onClick={onOpen}
      // A linha e clicavel, entao precisa ser alcancavel por teclado tambem --
      // caso contrario metade da tela some para quem nao usa mouse.
      tabIndex={0}
      role="button"
      onKeyDown={(event) => {
        if (event.key === 'Enter' || event.key === ' ') {
          event.preventDefault();
          onOpen();
        }
      }}
    >
      <TableCell className="text-ink-muted pl-5">{formatDateTime(match.startedAt)}</TableCell>
      <TableCell>{modeLabel(match.mode)}</TableCell>
      <TableCell>{match.mapName}</TableCell>
      <TableCell>
        <Badge variant={resultVariant}>{MATCH_RESULT_LABELS[match.result]}</Badge>
      </TableCell>
      <TableCell className="tabular text-right">
        {match.teamScore}–{match.enemyScore}
      </TableCell>
      <TableCell className="tabular text-right">
        {match.kills}/{match.deaths}/{match.assists}
      </TableCell>
      <TableCell className="text-ink tabular text-right font-medium">
        {formatRatio(match.kd)}
      </TableCell>
      <TableCell className="tabular text-right">{formatPercent(match.accuracy)}</TableCell>
      <TableCell className="text-ink-muted">{match.topWeaponName ?? '—'}</TableCell>
      <TableCell className="tabular pr-5 text-right">{formatDuration(match.durationSec)}</TableCell>
    </TableRow>
  );
}

export function Pagination({
  page,
  totalPages,
  total,
  pageSize,
  onChange,
  isFetching,
}: {
  page: number;
  totalPages: number;
  total: number;
  pageSize: number;
  onChange: (page: number) => void;
  isFetching?: boolean;
}) {
  const first = (page - 1) * pageSize + 1;
  const last = Math.min(page * pageSize, total);

  return (
    <div className="border-hairline flex items-center justify-between gap-3 border-t px-5 py-3">
      <p className="text-ink-muted text-xs">
        {total === 0
          ? 'Nenhum resultado'
          : `${formatInt(first)}–${formatInt(last)} de ${formatInt(total)}`}
        {isFetching ? <span className="ml-2 opacity-60">atualizando…</span> : null}
      </p>

      <div className="flex items-center gap-2">
        <Button
          size="sm"
          variant="ghost"
          disabled={page <= 1}
          onClick={() => onChange(page - 1)}
          aria-label="Pagina anterior"
        >
          <ChevronLeft />
          Anterior
        </Button>
        <span className="text-ink-muted tabular text-xs">
          {page} / {totalPages}
        </span>
        <Button
          size="sm"
          variant="ghost"
          disabled={page >= totalPages}
          onClick={() => onChange(page + 1)}
          aria-label="Proxima pagina"
        >
          Proxima
          <ChevronRight />
        </Button>
      </div>
    </div>
  );
}
