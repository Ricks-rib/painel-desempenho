import { createContext, useCallback, useContext, useMemo, useState, type ReactNode } from 'react';

/**
 * Periodo selecionado, compartilhado por todas as telas.
 *
 * DECISAO: o periodo e estado GLOBAL de UI, nao estado local de cada pagina.
 *
 * Se cada tela guardasse o proprio, navegar de "Visao Geral (30 dias)" para
 * "Partidas" mostraria 30 dias em uma e o padrao na outra, e o usuario
 * compararia numeros de janelas diferentes sem perceber. Um seletor no topo,
 * um valor para todas as telas.
 *
 * Note que isto NAO e estado de servidor: e a pergunta, nao a resposta. A
 * resposta vive no cache do React Query, chaveada por este valor.
 */

export const PERIOD_OPTIONS = [
  { days: 7, label: '7 dias' },
  { days: 30, label: '30 dias' },
  { days: 90, label: '90 dias' },
] as const;

export type PeriodDays = (typeof PERIOD_OPTIONS)[number]['days'];

const DEFAULT_DAYS: PeriodDays = 30;
const STORAGE_KEY = 'cod-dashboard:period-days';

interface PeriodContextValue {
  days: PeriodDays;
  setDays: (days: PeriodDays) => void;
  /** Pronto para virar parametro de consulta da API. */
  params: { days: PeriodDays };
}

const PeriodContext = createContext<PeriodContextValue | null>(null);

function readStored(): PeriodDays {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    const parsed = Number(raw);
    const match = PERIOD_OPTIONS.find((option) => option.days === parsed);
    return match?.days ?? DEFAULT_DAYS;
  } catch {
    // Modo privado ou armazenamento bloqueado: o padrao resolve.
    return DEFAULT_DAYS;
  }
}

export function PeriodProvider({ children }: { children: ReactNode }) {
  const [days, setDaysState] = useState<PeriodDays>(readStored);

  const setDays = useCallback((next: PeriodDays) => {
    setDaysState(next);
    try {
      window.localStorage.setItem(STORAGE_KEY, String(next));
    } catch {
      // Nao poder lembrar a preferencia nao pode impedir de aplica-la agora.
    }
  }, []);

  const value = useMemo<PeriodContextValue>(
    () => ({ days, setDays, params: { days } }),
    [days, setDays],
  );

  return <PeriodContext.Provider value={value}>{children}</PeriodContext.Provider>;
}

export function usePeriod(): PeriodContextValue {
  const context = useContext(PeriodContext);
  if (!context) throw new Error('usePeriod precisa estar dentro de <PeriodProvider>');
  return context;
}
