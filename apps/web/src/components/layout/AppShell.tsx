import { Outlet, useLocation } from 'react-router-dom';
import { Sidebar } from './Sidebar';
import { PeriodPicker } from '@/components/common/PeriodPicker';

/**
 * Moldura da aplicacao.
 *
 * A barra lateral e o cabecalho ficam fora do <Outlet>: sao persistentes entre
 * rotas, entao nao remontam a cada navegacao. Isso mantem o estado do menu e
 * evita o "pisca" da barra lateral que aparece quando o layout e recriado
 * dentro de cada pagina.
 */

const PAGE_TITLES: Record<string, { title: string; subtitle: string }> = {
  '/': {
    title: 'Visao Geral',
    subtitle: 'Indicadores, resultados e ranking do periodo',
  },
  '/partidas': {
    title: 'Partidas',
    subtitle: 'Historico detalhado das suas partidas',
  },
  '/jogadores': {
    title: 'Jogadores',
    subtitle: 'Ranking e perfil dos jogadores da base',
  },
  '/armas': {
    title: 'Armas & Loadouts',
    subtitle: 'Desempenho por arma e por combinacao de classe',
  },
  '/relatorios': {
    title: 'Relatorios',
    subtitle: 'Recortes consolidados por modo, mapa e periodo',
  },
  '/recomendacoes': {
    title: 'Recomendacoes IA',
    subtitle: 'Prioridades de treino calculadas por regra de negocio',
  },
  '/assistente': {
    title: 'Assistente',
    subtitle: 'Perguntas em linguagem natural sobre os seus dados',
  },
  '/configuracoes': {
    title: 'Configuracoes',
    subtitle: 'Preferencias do painel e estado do sistema',
  },
};

/** Telas em que o seletor de periodo nao muda nada. */
const PERIODLESS_ROUTES = new Set(['/configuracoes', '/assistente']);

export function AppShell() {
  const { pathname } = useLocation();

  // Rotas de detalhe (/partidas/:id) herdam o cabecalho da secao pai.
  const sectionPath = `/${pathname.split('/')[1] ?? ''}`;
  const page = PAGE_TITLES[pathname] ?? PAGE_TITLES[sectionPath] ?? PAGE_TITLES['/'];

  return (
    <div className="bg-plane flex h-full">
      <Sidebar />

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="border-hairline bg-plane/90 sticky top-0 z-30 flex min-h-14 flex-wrap items-center justify-between gap-3 border-b px-5 py-3 backdrop-blur">
          <div className="min-w-0">
            <h1 className="text-ink truncate text-base font-semibold">{page?.title}</h1>
            <p className="text-ink-muted truncate text-xs">{page?.subtitle}</p>
          </div>

          {PERIODLESS_ROUTES.has(pathname) ? null : <PeriodPicker />}
        </header>

        <main className="min-w-0 flex-1 overflow-y-auto p-5">
          <Outlet />
        </main>
      </div>
    </div>
  );
}
