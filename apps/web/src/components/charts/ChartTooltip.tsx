import type { ReactNode } from 'react';

/**
 * Tooltip dos graficos.
 *
 * Um grafico em HTML e interativo por natureza; nao aproveitar isso desperdica
 * o meio. O valor exato vai no hover, o que permite manter o grafico limpo --
 * sem rotulo em cima de cada ponto, que e o que polui a leitura da forma geral.
 *
 * O texto usa tinta neutra e a identidade da serie vem do quadradinho colorido
 * ao lado: numero pintado com a cor da serie fica ilegivel quando a cor e
 * escura o bastante para funcionar como marca.
 */

export interface TooltipEntry {
  label: string;
  value: string;
  color?: string;
}

export function ChartTooltipBox({
  title,
  entries,
  footer,
}: {
  title: string;
  entries: TooltipEntry[];
  footer?: ReactNode;
}) {
  return (
    <div className="bg-overlay border-hairline min-w-[10rem] rounded-md border px-3 py-2 shadow-lg shadow-black/50">
      <p className="text-ink mb-1.5 text-xs font-semibold">{title}</p>
      <div className="space-y-1">
        {entries.map((entry) => (
          <div key={entry.label} className="flex items-center justify-between gap-4 text-xs">
            <span className="text-ink-muted flex items-center gap-1.5">
              {entry.color ? (
                <span
                  className="size-2 shrink-0 rounded-[2px]"
                  style={{ backgroundColor: entry.color }}
                  aria-hidden="true"
                />
              ) : null}
              {entry.label}
            </span>
            <span className="text-ink-2 tabular font-medium">{entry.value}</span>
          </div>
        ))}
      </div>
      {footer ? <div className="text-ink-muted mt-1.5 text-[11px]">{footer}</div> : null}
    </div>
  );
}
