import { Download } from 'lucide-react';
import { SectionCard } from '@/components/common/SectionCard';
import { TableSkeleton } from '@/components/common/StateViews';
import { Button } from '@/components/ui/button';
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
import { useMe, useWeapons } from '@/lib/queries';
import {
  categoryLabel,
  formatDecimal,
  formatInt,
  formatPercent,
  formatRatio,
  modeLabel,
} from '@/lib/format';

/**
 * Relatorios consolidados.
 *
 * O recorte por modo merece tela propria porque comparar K/D entre modos e um
 * erro de leitura comum: em Search & Destroy nao ha respawn, entao o numero de
 * mortes possiveis por partida e limitado e o K/D nao significa a mesma coisa
 * que em Team Deathmatch. Colocar os modos lado a lado com a contagem de
 * partidas deixa a comparacao correta a vista.
 */
export function ReportsPage() {
  const { params, days } = usePeriod();
  const me = useMe(params);
  const weapons = useWeapons(params);

  const exportCsv = () => {
    if (!me.data) return;

    const rows: string[][] = [
      ['Relatorio de desempenho'],
      ['Jogador', me.data.gamertag],
      ['Periodo (dias)', String(days)],
      ['Gerado em', new Date().toISOString()],
      [],
      ['Modo', 'Partidas', 'Vitorias', 'K/D', 'Taxa de vitoria %', 'Precisao %', 'Score/min'],
      ...me.data.byMode.map((row) => [
        modeLabel(row.mode),
        String(row.matches),
        String(row.wins),
        String(row.kd),
        String(row.winRate),
        String(row.accuracy),
        String(row.scorePerMinute),
      ]),
      [],
      ['Arma', 'Classe', 'Kills', 'Uso %', 'Precisao %', 'Headshot %'],
      ...me.data.byWeapon.map((row) => [
        row.weaponName,
        categoryLabel(row.category),
        String(row.kills),
        String(row.usageShare),
        String(row.accuracy),
        String(row.headshotRate),
      ]),
    ];

    downloadCsv(rows, `cod-stats-${me.data.gamertag}-${days}d.csv`);
  };

  return (
    <div className="space-y-5">
      <SectionCard
        title="Consolidado por modo"
        description="K/D so e comparavel entre partidas do mesmo modo — modos sem respawn limitam as mortes possiveis"
        isLoading={me.isLoading}
        error={me.isError ? me.error : undefined}
        onRetry={() => void me.refetch()}
        skeleton={<TableSkeleton rows={6} columns={7} />}
        contentClassName="px-0 pt-0"
        actions={
          <Button size="sm" variant="secondary" onClick={exportCsv} disabled={!me.data}>
            <Download />
            Exportar CSV
          </Button>
        }
      >
        {me.data ? (
          <TableWrapper>
            <Table>
              <TableHeader>
                <TableRow className="hover:bg-transparent">
                  <TableHead className="pl-5">Modo</TableHead>
                  <TableHead className="text-right">Partidas</TableHead>
                  <TableHead className="text-right">Vitorias</TableHead>
                  <TableHead className="text-right">Taxa de vitoria</TableHead>
                  <TableHead className="text-right">K/D</TableHead>
                  <TableHead className="text-right">Precisao</TableHead>
                  <TableHead className="pr-5 text-right">Score/min</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {me.data.byMode.map((row) => (
                  <TableRow key={row.mode}>
                    <TableCell className="text-ink pl-5 font-medium">
                      {modeLabel(row.mode)}
                    </TableCell>
                    <TableCell className="tabular text-right">{formatInt(row.matches)}</TableCell>
                    <TableCell className="tabular text-right">{formatInt(row.wins)}</TableCell>
                    <TableCell className="tabular text-right">
                      {formatPercent(row.winRate)}
                    </TableCell>
                    <TableCell className="text-ink tabular text-right font-medium">
                      {formatRatio(row.kd)}
                    </TableCell>
                    <TableCell className="tabular text-right">
                      {formatPercent(row.accuracy)}
                    </TableCell>
                    <TableCell className="tabular pr-5 text-right">
                      {formatDecimal(row.scorePerMinute)}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </TableWrapper>
        ) : null}
      </SectionCard>

      <SectionCard
        title="Consolidado por arma"
        description="Todas as armas que voce usou no periodo"
        isLoading={weapons.isLoading}
        error={weapons.isError ? weapons.error : undefined}
        onRetry={() => void weapons.refetch()}
        skeleton={<TableSkeleton rows={8} columns={6} />}
        contentClassName="px-0 pt-0"
      >
        {weapons.data ? (
          <TableWrapper>
            <Table>
              <TableHeader>
                <TableRow className="hover:bg-transparent">
                  <TableHead className="pl-5">Arma</TableHead>
                  <TableHead>Classe</TableHead>
                  <TableHead className="text-right">Kills</TableHead>
                  <TableHead className="text-right">Mortes</TableHead>
                  <TableHead className="text-right">K/D</TableHead>
                  <TableHead className="text-right">Precisao</TableHead>
                  <TableHead className="pr-5 text-right">Headshot</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {weapons.data.map((row) => (
                  <TableRow key={row.weaponId}>
                    <TableCell className="text-ink pl-5 font-medium">{row.weaponName}</TableCell>
                    <TableCell className="text-ink-muted">{categoryLabel(row.category)}</TableCell>
                    <TableCell className="tabular text-right">{formatInt(row.kills)}</TableCell>
                    <TableCell className="tabular text-right">{formatInt(row.deaths)}</TableCell>
                    <TableCell className="tabular text-right">{formatRatio(row.kd)}</TableCell>
                    <TableCell className="tabular text-right">
                      {formatPercent(row.accuracy)}
                    </TableCell>
                    <TableCell className="tabular pr-5 text-right">
                      {formatPercent(row.headshotRate)}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </TableWrapper>
        ) : null}
      </SectionCard>
    </div>
  );
}

/**
 * Exporta CSV no cliente.
 *
 * Feito no navegador porque o dado ja esta na tela: mandar o servidor gerar o
 * mesmo arquivo obrigaria a repetir a consulta e a formatacao no backend, com
 * risco de os dois lados divergirem. Se o relatorio crescesse a ponto de nao
 * caber na resposta da tela, o certo seria inverter -- gerar no servidor e
 * transmitir por streaming.
 *
 * Separador `;` e BOM UTF-8: e o que faz o Excel em portugues abrir o arquivo
 * com as colunas separadas e os acentos corretos, sem passar pelo assistente
 * de importacao.
 */
function downloadCsv(rows: string[][], filename: string): void {
  const escape = (cell: string): string =>
    /[";\n]/.test(cell) ? `"${cell.replaceAll('"', '""')}"` : cell;

  const csv = rows.map((row) => row.map(escape).join(';')).join('\r\n');
  const blob = new Blob([`﻿${csv}`], { type: 'text/csv;charset=utf-8;' });

  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  link.click();
  URL.revokeObjectURL(url);
}
