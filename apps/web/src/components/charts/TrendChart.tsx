import { useState } from 'react';
import {
  CartesianGrid,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import type { TrendPoint } from '@cod/shared';
import { ChartTooltipBox } from './ChartTooltip';
import { token } from './theme';
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs';
import {
  formatDayKey,
  formatDecimal,
  formatInt,
  formatPercent,
  formatRatio,
} from '@/lib/format';

/**
 * Evolucao no periodo.
 *
 * DECISAO: UMA metrica por vez, escolhida no seletor -- nunca duas linhas com
 * dois eixos y.
 *
 * K/D varia entre 0 e 3; precisao, entre 0 e 50%; score por minuto, entre 0 e
 * 400. Plotar duas dessas juntas exige um segundo eixo, e grafico de eixo duplo
 * e o erro mais caro de dashboard: a posicao relativa das duas linhas passa a
 * depender de como cada escala foi ajustada, entao o cruzamento entre elas
 * sugere uma relacao que nao existe no dado. Com uma metrica por vez, o eixo e
 * um so e a leitura e sempre honesta.
 *
 * Serie unica tambem dispensa legenda: o titulo do seletor ja nomeia o que
 * esta na tela.
 */

type MetricKey = 'kd' | 'accuracy' | 'scorePerMinute' | 'winRate';

interface MetricConfig {
  label: string;
  color: () => string;
  format: (value: number) => string;
  /** Sufixo do eixo, quando a unidade nao e obvia. */
  axisFormat: (value: number) => string;
  domain?: [number | 'auto', number | 'auto'];
}

const METRICS: Record<MetricKey, MetricConfig> = {
  kd: {
    label: 'K/D',
    color: () => token('series-1'),
    format: (value) => formatRatio(value),
    axisFormat: (value) => formatDecimal(value),
    domain: [0, 'auto'],
  },
  accuracy: {
    label: 'Precisao',
    color: () => token('series-3'),
    format: (value) => formatPercent(value),
    axisFormat: (value) => `${Math.round(value)}%`,
    domain: [0, 'auto'],
  },
  scorePerMinute: {
    label: 'Score/min',
    color: () => token('series-4'),
    format: (value) => formatDecimal(value),
    axisFormat: (value) => formatInt(value),
    domain: [0, 'auto'],
  },
  winRate: {
    label: 'Vitorias',
    color: () => token('series-7'),
    format: (value) => formatPercent(value),
    axisFormat: (value) => `${Math.round(value)}%`,
    domain: [0, 100],
  },
};

const METRIC_ORDER: MetricKey[] = ['kd', 'accuracy', 'scorePerMinute', 'winRate'];

export function TrendChart({ data }: { data: TrendPoint[] }) {
  const [metric, setMetric] = useState<MetricKey>('kd');
  const config = METRICS[metric];

  if (data.length === 0) {
    return (
      <p className="text-ink-muted flex h-[260px] items-center justify-center text-xs">
        Sem partidas no periodo para montar a serie.
      </p>
    );
  }

  return (
    <div className="space-y-4">
      <Tabs value={metric} onValueChange={(value) => setMetric(value as MetricKey)}>
        <TabsList>
          {METRIC_ORDER.map((key) => (
            <TabsTrigger key={key} value={key}>
              {METRICS[key].label}
            </TabsTrigger>
          ))}
        </TabsList>
      </Tabs>

      <ResponsiveContainer width="100%" height={250}>
        <LineChart data={data} margin={{ top: 8, right: 12, bottom: 0, left: -12 }}>
          {/* Apenas linhas horizontais: as verticais competem com a serie. */}
          <CartesianGrid stroke={token('grid')} strokeDasharray="0" vertical={false} />

          <XAxis
            dataKey="day"
            tickLine={false}
            axisLine={false}
            tick={{ fill: token('ink-muted'), fontSize: 11 }}
            tickFormatter={formatDayKey}
            // Com 90 dias o eixo nao comporta um rotulo por dia; o Recharts
            // seleciona sozinho quais cabem.
            interval="preserveStartEnd"
            minTickGap={28}
          />
          <YAxis
            tickLine={false}
            axisLine={false}
            tick={{ fill: token('ink-muted'), fontSize: 11 }}
            tickFormatter={config.axisFormat}
            width={52}
            {...(config.domain ? { domain: config.domain } : {})}
          />

          <Tooltip
            // Mira vertical: liga o ponto ao rotulo do eixo sem esconder a linha.
            cursor={{ stroke: token('axis'), strokeWidth: 1 }}
            content={({ active, payload }) => {
              if (!active || !payload?.length) return null;
              const point = payload[0]?.payload as TrendPoint | undefined;
              if (!point) return null;
              return (
                <ChartTooltipBox
                  title={formatDayKey(point.day)}
                  entries={[
                    {
                      label: config.label,
                      value: config.format(point[metric]),
                      color: config.color(),
                    },
                  ]}
                  footer={`${formatInt(point.matches)} ${point.matches === 1 ? 'partida' : 'partidas'} nesse dia`}
                />
              );
            }}
          />

          <Line
            type="monotone"
            dataKey={metric}
            stroke={config.color()}
            strokeWidth={2}
            // Ponto por dia poluiria a linha em 90 dias; o marcador aparece no
            // hover, com area de toque generosa.
            dot={false}
            activeDot={{ r: 4.5, strokeWidth: 2, stroke: token('surface') }}
            isAnimationActive={false}
          />
        </LineChart>
      </ResponsiveContainer>
    </div>
  );
}
