import { NavLink } from 'react-router-dom';
import {
  BarChart3,
  Crosshair,
  FileText,
  LayoutDashboard,
  MessageSquare,
  Settings,
  Sparkles,
  Swords,
  Users,
} from 'lucide-react';
import { cn } from '@/lib/utils';
import { useMeta } from '@/lib/queries';

/**
 * Navegacao principal.
 *
 * Estrutura espelhada de um painel de gestao: uma secao por dominio, com as
 * capacidades de IA em secoes proprias em vez de escondidas dentro das telas
 * operacionais. A separacao e proposital -- recomendacao e assistente sao
 * funcionalidades com regras e limitacoes proprias, e misturar as duas com o
 * dado bruto apaga a fronteira entre "isto foi medido" e "isto foi sugerido".
 */

interface NavItem {
  to: string;
  label: string;
  icon: typeof LayoutDashboard;
  /** Marca as secoes construidas nas etapas seguintes. */
  pending?: boolean;
}

const PRIMARY: NavItem[] = [
  { to: '/', label: 'Visao Geral', icon: LayoutDashboard },
  { to: '/partidas', label: 'Partidas', icon: Swords },
  { to: '/jogadores', label: 'Jogadores', icon: Users },
  { to: '/armas', label: 'Armas & Loadouts', icon: Crosshair },
  { to: '/relatorios', label: 'Relatorios', icon: FileText },
];

const INTELLIGENCE: NavItem[] = [
  { to: '/recomendacoes', label: 'Recomendacoes IA', icon: Sparkles },
  { to: '/assistente', label: 'Assistente', icon: MessageSquare },
];

const SYSTEM: NavItem[] = [{ to: '/configuracoes', label: 'Configuracoes', icon: Settings }];

export function Sidebar() {
  const { data: meta } = useMeta();

  return (
    <aside className="bg-surface border-hairline hidden w-60 shrink-0 flex-col border-r lg:flex">
      <div className="border-hairline flex h-14 items-center gap-2.5 border-b px-5">
        <div className="bg-accent/15 text-accent flex size-7 items-center justify-center rounded">
          <BarChart3 className="size-4" />
        </div>
        <div className="leading-tight">
          <p className="text-ink text-sm font-semibold">COD Stats</p>
          <p className="text-ink-muted text-[10px]">Painel de desempenho</p>
        </div>
      </div>

      <nav className="flex-1 space-y-6 overflow-y-auto px-3 py-4">
        <NavGroup items={PRIMARY} />
        <NavGroup label="Inteligencia" items={INTELLIGENCE} />
        <NavGroup label="Sistema" items={SYSTEM} />
      </nav>

      {/*
        Identidade do usuario fixo. Login real esta fora de escopo, mas a tela
        declara de quem e o dado que ela mostra -- um painel que nao diz isso
        convida o usuario a assumir que os numeros sao de outra pessoa.
      */}
      <div className="border-hairline border-t px-4 py-3">
        <div className="flex items-center gap-2.5">
          <div className="bg-series-1/20 text-series-1 flex size-8 items-center justify-center rounded-full text-xs font-semibold">
            {meta?.owner.gamertag.slice(0, 2).toUpperCase() ?? '··'}
          </div>
          <div className="min-w-0 leading-tight">
            <p className="text-ink truncate text-xs font-medium">
              {meta?.owner.gamertag ?? 'Carregando...'}
            </p>
            <p className="text-ink-muted text-[10px]">{meta?.owner.platform ?? '—'}</p>
          </div>
        </div>
      </div>
    </aside>
  );
}

function NavGroup({ label, items }: { label?: string; items: NavItem[] }) {
  return (
    <div>
      {label ? (
        <p className="text-ink-muted mb-1.5 px-3 text-[10px] font-semibold tracking-wider uppercase">
          {label}
        </p>
      ) : null}
      <ul className="space-y-0.5">
        {items.map((item) => (
          <li key={item.to}>
            <NavLink
              to={item.to}
              // `end` so na raiz: sem isso, "/" ficaria ativo em toda rota,
              // porque toda rota comeca com "/".
              end={item.to === '/'}
              className={({ isActive }) =>
                cn(
                  'flex items-center gap-2.5 rounded-md px-3 py-2 text-sm transition-colors',
                  isActive
                    ? 'bg-elevated text-ink font-medium'
                    : 'text-ink-muted hover:bg-elevated/60 hover:text-ink-2',
                )
              }
            >
              <item.icon className="size-4 shrink-0" />
              <span className="truncate">{item.label}</span>
            </NavLink>
          </li>
        ))}
      </ul>
    </div>
  );
}
