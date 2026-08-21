import { Bar, BarChart, Cell, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import type { WeaponCategorySlice } from '@cod/shared';
import { ChartTooltipBox } from './ChartTooltip';
import { sequentialRamp, token } from './theme';
import { CATEGORY_SHORT_LABELS, categoryLabel, formatInt, formatPercent } from '@/lib/format';

/**
 * Kills por classe de arma.
 *
 * FORMA: barras horizontais, nao uma segunda pizza.
 *
 * Sao sete classes -- no teto do que uma escala categorica suporta, e muito
 * alem do que uma pizza comunica: sete fatias de tamanhos parecidos sao
 * impossiveis de comparar por angulo, e sete cores distintas nesse mesmo painel
 * competiriam com o grafico de resultados ao lado. Barra resolve comparacao de
 * magnitude melhor que qualquer forma radial, e a horizontal acomoda nomes de
 * categoria sem girar texto.
 *
 * COR: uma unica matiz em rampa sequencial. A cor aqui e redundante com o
 * comprimento (mais e mais claro), o que reforca a leitura sem introduzir
 * identidade falsa -- nao ha nada de "identitario" numa classe de arma neste
 * grafico, so magnitude.
 */
export function CategoryBars({ data }: { data: WeaponCategorySlice[] }) {
  if (data.length === 0) {
    return (
      <p className="text-ink-muted flex h-[220px] items-center justify-center text-xs">
        Nenhuma kill registrada no periodo.
      </p>
    );
  }

  const ordered = [...data].sort((a, b) => b.kills - a.kills);
  const ramp = sequentialRamp(ordered.length);

  return (
    <ResponsiveContainer width="100%" height={Math.max(200, ordered.length * 34)}>
      <BarChart
        data={ordered}
        layout="vertical"
        margin={{ top: 4, right: 44, bottom: 4, left: 4 }}
        barCategoryGap={6}
      >
        <XAxis type="number" hide />
        <YAxis
          type="category"
          dataKey="category"
          width={72}
          tickLine={false}
          axisLine={false}
          tick={{ fill: token('ink-muted'), fontSize: 11 }}
          tickFormatter={(value: string) =>
            CATEGORY_SHORT_LABELS[value as keyof typeof CATEGORY_SHORT_LABELS] ?? value
          }
        />
        <Tooltip
          // Realce do hover discreto: um retangulo claro atras da barra rouba a
          // leitura da propria barra.
          cursor={{ fill: token('elevated'), opacity: 0.5 }}
          content={({ active, payload }) => {
            if (!active || !payload?.length) return null;
            const slice = payload[0]?.payload as WeaponCategorySlice | undefined;
            if (!slice) return null;
            return (
              <ChartTooltipBox
                title={categoryLabel(slice.category)}
                entries={[
                  { label: 'Kills', value: formatInt(slice.kills) },
                  { label: 'Participacao', value: formatPercent(slice.share) },
                ]}
              />
            );
          }}
        />
        <Bar
          dataKey="kills"
          // Ponta arredondada apenas na extremidade do dado; a base fica
          // ancorada no eixo.
          radius={[0, 4, 4, 0]}
          isAnimationActive={false}
          label={{
            position: 'right',
            fill: token('ink-2'),
            fontSize: 11,
            formatter: (value: number) => formatInt(value),
          }}
        >
          {ordered.map((slice, index) => (
            <Cell key={slice.category} fill={ramp[index]} />
          ))}
        </Bar>
      </BarChart>
    </ResponsiveContainer>
  );
}
