import { CircleCheck, CircleSlash, Clock, RefreshCw } from 'lucide-react';
import type { SyncStatus } from '@cod/shared';
import { Badge } from '@/components/ui/badge';
import { InfoTooltip } from '@/components/ui/tooltip';
import { formatDateTime, formatInt, formatRelativeTime } from '@/lib/format';

/**
 * Estado da sincronizacao das partidas.
 *
 * ESTE COMPONENTE E A CONTRAPARTIDA VISIVEL DE UMA DECISAO DE ARQUITETURA.
 *
 * Os numeros do painel vem de um read model pre-agregado por um job, nao de
 * uma consulta ao vivo na tabela transacional. Isso torna a tela barata e o
 * sistema transacional protegido -- ao custo de consistencia eventual. Um
 * painel que assume esse custo e NAO informa a idade do dado esta mentindo por
 * omissao: o usuario acredita estar vendo agora, e nao esta.
 *
 * Por isso o indicador mostra as tres coisas que importam: quando chegou a
 * ultima partida, quantas chegaram nas ultimas 24h e quando o job rodou pela
 * ultima vez.
 */
export function SyncIndicator({ sync }: { sync: SyncStatus }) {
  const config = {
    FRESH: {
      variant: 'good' as const,
      icon: CircleCheck,
      label: 'Sincronizado',
    },
    STALE: {
      variant: 'warning' as const,
      icon: Clock,
      label: 'Defasado',
    },
    NEVER_SYNCED: {
      variant: 'critical' as const,
      icon: CircleSlash,
      label: 'Sem sincronizacao',
    },
  }[sync.status];

  const Icon = config.icon;

  return (
    <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5">
      <InfoTooltip
        label={
          sync.lastSyncedAt
            ? `Ultima partida recebida em ${formatDateTime(sync.lastSyncedAt)}. Acima de 90 minutos sem receber nada, o painel se declara defasado.`
            : 'Nenhuma partida foi sincronizada ainda.'
        }
      >
        <span>
          <Badge variant={config.variant} className="cursor-help">
            <Icon className="size-3" aria-hidden="true" />
            {config.label}
            <span className="opacity-70">· {formatRelativeTime(sync.staleMinutes)}</span>
          </Badge>
        </span>
      </InfoTooltip>

      <span className="text-ink-muted text-xs">
        <strong className="text-ink-2 font-medium">{formatInt(sync.matchesSyncedLast24h)}</strong>{' '}
        partidas nas ultimas 24h
      </span>

      <span className="text-ink-muted text-xs">
        <strong className="text-ink-2 font-medium">{formatInt(sync.totalMatches)}</strong> no
        historico
      </span>

      {sync.lastRollupAt ? (
        <InfoTooltip label="Momento em que o job de agregacao reescreveu as estatisticas que este painel le.">
          <span className="text-ink-muted inline-flex cursor-help items-center gap-1 text-xs">
            <RefreshCw className="size-3" aria-hidden="true" />
            agregado {formatDateTime(sync.lastRollupAt)}
          </span>
        </InfoTooltip>
      ) : null}
    </div>
  );
}
