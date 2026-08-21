import { CalendarRange } from 'lucide-react';
import { PERIOD_OPTIONS, usePeriod, type PeriodDays } from '@/lib/period';
import { cn } from '@/lib/utils';

/**
 * Seletor de periodo.
 *
 * Controle de filtro fica numa linha unica acima do conteudo, nao espalhado
 * entre os cartoes -- filtro que muda varios graficos precisa estar
 * visivelmente acima de todos eles, senao parece afetar so o cartao vizinho.
 */
export function PeriodPicker() {
  const { days, setDays } = usePeriod();

  return (
    <div
      className="bg-elevated border-hairline flex items-center gap-0.5 rounded-md border p-0.5"
      role="group"
      aria-label="Periodo de analise"
    >
      <CalendarRange className="text-ink-muted mx-1.5 size-3.5 shrink-0" aria-hidden="true" />
      {PERIOD_OPTIONS.map((option) => (
        <button
          key={option.days}
          type="button"
          onClick={() => setDays(option.days as PeriodDays)}
          aria-pressed={days === option.days}
          className={cn(
            'rounded px-2.5 py-1 text-xs font-medium transition-colors',
            days === option.days
              ? 'bg-overlay text-ink'
              : 'text-ink-muted hover:text-ink-2',
          )}
        >
          {option.label}
        </button>
      ))}
    </div>
  );
}
