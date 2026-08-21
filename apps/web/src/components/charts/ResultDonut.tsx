import { Cell, Pie, PieChart, ResponsiveContainer, Tooltip } from 'recharts';
import { MATCH_RESULT_LABELS, type ResultDistributionSlice } from '@cod/shared';
import { ChartTooltipBox } from './ChartTooltip';
import { token } from './theme';
import { formatInt, formatPercent } from '@/lib/format';

/**
 * Distribuicao de resultados.
 *
 * COR: vitoria / derrota / empate nao sao "series" arbitrarias, sao ESTADOS com
 * polaridade. Por isso usam a paleta reservada de status (bom / critico /
 * neutro) e nao as cores categoricas dos outros graficos -- e a unica situacao
 * em que essa paleta e apropriada, porque aqui o significado e literalmente
 * bom-e-ruim.
 *
 * A cor nunca carrega o sentido sozinha: cada fatia tem rotulo direto na
 * legenda ao lado, com contagem e porcentagem.
 *
 * O anel (em vez da pizza cheia) libera o centro para o total do periodo, que
 * e o numero que da contexto as fatias. Uma pizza cheia gastaria essa area com
 * tinta.
 */

const SLICE_COLORS: Record<string, () => string> = {
  WIN: () => token('good'),
  LOSS: () => token('critical'),
  DRAW: () => token('ink-muted'),
};

export function ResultDonut({ data }: { data: ResultDistributionSlice[] }) {
  const total = data.reduce((sum, slice) => sum + slice.matches, 0);
  // Fatia zerada e removida: um segmento invisivel continua ocupando linha na
  // legenda e entrada no hover, sem informar nada.
  const slices = data.filter((slice) => slice.matches > 0);

  if (total === 0) {
    return (
      <p className="text-ink-muted flex h-[220px] items-center justify-center text-xs">
        Nenhuma partida no periodo.
      </p>
    );
  }

  return (
    <div className="flex flex-col items-center gap-5 sm:flex-row sm:items-center">
      <div className="relative h-[200px] w-[200px] shrink-0">
        <ResponsiveContainer width="100%" height="100%">
          <PieChart>
            <Pie
              data={slices}
              dataKey="matches"
              nameKey="result"
              innerRadius={62}
              outerRadius={92}
              // Folga de 2px entre segmentos: sem ela, duas fatias vizinhas de
              // luminosidade parecida viram um bloco continuo.
              paddingAngle={2}
              stroke={token('surface')}
              strokeWidth={2}
              isAnimationActive={false}
            >
              {slices.map((slice) => (
                <Cell key={slice.result} fill={SLICE_COLORS[slice.result]?.() ?? token('series-1')} />
              ))}
            </Pie>
            <Tooltip
              content={({ active, payload }) => {
                if (!active || !payload?.length) return null;
                const slice = payload[0]?.payload as ResultDistributionSlice | undefined;
                if (!slice) return null;
                return (
                  <ChartTooltipBox
                    title={MATCH_RESULT_LABELS[slice.result]}
                    entries={[
                      {
                        label: 'Partidas',
                        value: formatInt(slice.matches),
                        color: SLICE_COLORS[slice.result]?.(),
                      },
                      { label: 'Participacao', value: formatPercent(slice.share) },
                    ]}
                  />
                );
              }}
            />
          </PieChart>
        </ResponsiveContainer>

        {/* Numero central: o total que contextualiza as fatias. */}
        <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center">
          <span className="text-ink text-2xl font-semibold">{formatInt(total)}</span>
          <span className="text-ink-muted text-[11px]">partidas</span>
        </div>
      </div>

      {/* Legenda com rotulo direto: identidade nunca depende so da cor. */}
      <ul className="w-full space-y-2.5">
        {slices.map((slice) => (
          <li key={slice.result} className="flex items-center gap-2.5">
            <span
              className="size-2.5 shrink-0 rounded-[3px]"
              style={{ backgroundColor: SLICE_COLORS[slice.result]?.() }}
              aria-hidden="true"
            />
            <span className="text-ink-2 flex-1 text-sm">{MATCH_RESULT_LABELS[slice.result]}</span>
            <span className="text-ink tabular text-sm font-medium">{formatInt(slice.matches)}</span>
            <span className="text-ink-muted tabular w-12 text-right text-xs">
              {formatPercent(slice.share)}
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
}
