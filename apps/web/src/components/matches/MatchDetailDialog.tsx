import { MATCH_RESULT_LABELS } from '@cod/shared';
import type { ScoreboardRow } from '@cod/shared';
import {
  Dialog,
  DialogBody,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Badge } from '@/components/ui/badge';
import { Skeleton } from '@/components/ui/skeleton';
import { ErrorState } from '@/components/common/StateViews';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
  TableWrapper,
} from '@/components/ui/table';
import { useMatch } from '@/lib/queries';
import {
  categoryLabel,
  formatDateTime,
  formatDuration,
  formatInt,
  formatPercent,
  formatRatio,
  mapSizeLabel,
  modeLabel,
} from '@/lib/format';
import { cn } from '@/lib/utils';

/**
 * Placar completo de uma partida.
 *
 * Em dialogo, e nao em rota propria: a partida e um detalhe DE uma listagem,
 * e o usuario quase sempre quer olhar e voltar para a lista, mantendo pagina,
 * filtros e posicao de rolagem. Uma rota separada obrigaria a reconstruir esse
 * estado na volta.
 */
export function MatchDetailDialog({
  matchId,
  onClose,
}: {
  matchId: string | null;
  onClose: () => void;
}) {
  const query = useMatch(matchId);
  const match = query.data;

  return (
    <Dialog open={matchId !== null} onOpenChange={(open) => !open && onClose()}>
      <DialogContent>
        <DialogHeader>
          {match ? (
            <>
              <DialogTitle>
                {modeLabel(match.mode)} · {match.mapName}
              </DialogTitle>
              <DialogDescription>
                {formatDateTime(match.startedAt)} · {formatDuration(match.durationSec)} · mapa{' '}
                {mapSizeLabel(match.mapSize).toLowerCase()} · placar {match.scoreTeamA}–
                {match.scoreTeamB}
              </DialogDescription>
            </>
          ) : (
            <>
              <DialogTitle>Detalhe da partida</DialogTitle>
              <DialogDescription>Carregando…</DialogDescription>
            </>
          )}
        </DialogHeader>

        <DialogBody>
          {query.isError ? (
            <ErrorState error={query.error} onRetry={() => void query.refetch()} />
          ) : !match ? (
            <div className="space-y-2 p-5">
              {Array.from({ length: 8 }).map((_, index) => (
                <Skeleton key={index} className="h-7 w-full" />
              ))}
            </div>
          ) : (
            <div className="space-y-6 py-4">
              <ScoreboardSection rows={match.scoreboard} />

              {match.ownerWeapons.length > 0 ? (
                <section>
                  <h3 className="text-ink-muted px-5 pb-2 text-xs font-semibold tracking-wider uppercase">
                    Suas armas nesta partida
                  </h3>
                  <TableWrapper>
                    <Table>
                      <TableHeader>
                        <TableRow className="hover:bg-transparent">
                          <TableHead className="pl-5">Arma</TableHead>
                          <TableHead>Classe</TableHead>
                          <TableHead className="text-right">Kills</TableHead>
                          <TableHead className="text-right">Acertos/Tiros</TableHead>
                          <TableHead className="text-right">Precisao</TableHead>
                          <TableHead className="pr-5 text-right">Headshot</TableHead>
                        </TableRow>
                      </TableHeader>
                      <TableBody>
                        {match.ownerWeapons.map((weapon) => (
                          <TableRow key={weapon.weaponId}>
                            <TableCell className="text-ink pl-5 font-medium">
                              {weapon.weaponName}
                            </TableCell>
                            <TableCell className="text-ink-muted">
                              {categoryLabel(weapon.category)}
                            </TableCell>
                            <TableCell className="tabular text-right">
                              {formatInt(weapon.kills)}
                            </TableCell>
                            <TableCell className="tabular text-right">
                              {formatInt(weapon.shotsHit)}/{formatInt(weapon.shotsFired)}
                            </TableCell>
                            <TableCell className="tabular text-right">
                              {formatPercent(weapon.accuracy)}
                            </TableCell>
                            <TableCell className="tabular pr-5 text-right">
                              {formatPercent(weapon.headshotRate)}
                            </TableCell>
                          </TableRow>
                        ))}
                      </TableBody>
                    </Table>
                  </TableWrapper>
                </section>
              ) : null}
            </div>
          )}
        </DialogBody>
      </DialogContent>
    </Dialog>
  );
}

function ScoreboardSection({ rows }: { rows: ScoreboardRow[] }) {
  const teamA = rows.filter((row) => row.team === 'A');
  const teamB = rows.filter((row) => row.team === 'B');
  const ownerTeam = rows.find((row) => row.isOwner)?.team;

  /**
   * Rotulos relativos ao usuario, nao ao banco.
   *
   * "Time A" e "Time B" sao nomes internos: nao dizem nada a quem esta olhando.
   * Quando se sabe de que lado o dono da conta jogou, os dois times ganham nome
   * util. Sem essa informacao (partida em que o dono nao entrou), volta-se aos
   * rotulos neutros -- inventar "adversario" ai seria adversario de quem?
   */
  return (
    <div className="grid gap-6 lg:grid-cols-2">
      <TeamTable
        title={ownerTeam ? (ownerTeam === 'A' ? 'Seu time' : 'Time adversario') : 'Time A'}
        rows={teamA}
      />
      <TeamTable
        title={ownerTeam ? (ownerTeam === 'B' ? 'Seu time' : 'Time adversario') : 'Time B'}
        rows={teamB}
      />
    </div>
  );
}

function TeamTable({ title, rows }: { title: string; rows: ScoreboardRow[] }) {
  const kills = rows.reduce((sum, row) => sum + row.kills, 0);
  const deaths = rows.reduce((sum, row) => sum + row.deaths, 0);

  return (
    <section>
      <div className="flex items-baseline justify-between px-5 pb-2">
        <h3 className="text-ink-muted text-xs font-semibold tracking-wider uppercase">{title}</h3>
        <span className="text-ink-muted tabular text-xs">
          {formatInt(kills)} kills · {formatInt(deaths)} mortes
        </span>
      </div>

      <TableWrapper>
        <Table>
          <TableHeader>
            <TableRow className="hover:bg-transparent">
              <TableHead className="pl-5">Jogador</TableHead>
              <TableHead className="text-right">K/D/A</TableHead>
              <TableHead className="text-right">K/D</TableHead>
              <TableHead className="text-right">Score</TableHead>
              <TableHead className="pr-5 text-right">Dano</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {rows.map((row) => (
              <TableRow key={row.playerId} className={cn(row.isOwner && 'bg-series-1/8')}>
                <TableCell className="pl-5">
                  <span className={cn('font-medium', row.isOwner ? 'text-ink' : 'text-ink-2')}>
                    {row.gamertag}
                  </span>
                  {row.isOwner ? (
                    <Badge variant="accent" className="ml-2 px-1.5 py-0 text-[10px]">
                      voce
                    </Badge>
                  ) : null}
                </TableCell>
                <TableCell className="tabular text-right">
                  {row.kills}/{row.deaths}/{row.assists}
                </TableCell>
                <TableCell className="tabular text-right">{formatRatio(row.kd)}</TableCell>
                <TableCell className="tabular text-right">{formatInt(row.score)}</TableCell>
                <TableCell className="tabular pr-5 text-right">
                  {formatInt(row.damageDealt)}
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </TableWrapper>
    </section>
  );
}

/** Reexporta o rotulo para manter o import unico no arquivo de rotas. */
export { MATCH_RESULT_LABELS };
