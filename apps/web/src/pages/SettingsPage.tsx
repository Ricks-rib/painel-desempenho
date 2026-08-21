import { PLATFORM_LABELS } from '@cod/shared';
import { SectionCard } from '@/components/common/SectionCard';
import { SyncIndicator } from '@/components/common/SyncIndicator';
import { PeriodPicker } from '@/components/common/PeriodPicker';
import { Skeleton } from '@/components/ui/skeleton';
import { usePeriod } from '@/lib/period';
import { useMeta, useOverview } from '@/lib/queries';
import { formatFullDate } from '@/lib/format';

/**
 * Configuracoes e estado do sistema.
 *
 * Metade desta tela e diagnostico, nao preferencia. Um painel que le de um
 * modelo pre-agregado precisa expor em algum lugar quando esse modelo foi
 * atualizado e qual a janela real de dados -- caso contrario, a unica forma de
 * responder "por que este numero mudou?" e abrir o banco.
 */
export function SettingsPage() {
  const { params } = usePeriod();
  const meta = useMeta();
  const overview = useOverview(params);

  return (
    <div className="grid gap-5 lg:grid-cols-2">
      <SectionCard
        title="Conta"
        description="Usuario fixo simulado — autenticacao esta fora do escopo deste projeto"
        isLoading={meta.isLoading}
        error={meta.isError ? meta.error : undefined}
        onRetry={() => void meta.refetch()}
        skeleton={<Skeleton className="mx-5 mb-5 h-24" />}
      >
        {meta.data ? (
          <dl className="space-y-3 text-sm">
            <Row label="Gamertag" value={meta.data.owner.gamertag} />
            <Row label="Plataforma" value={PLATFORM_LABELS[meta.data.owner.platform]} />
            <Row label="Identificador" value={meta.data.owner.playerId} mono />
            <p className="text-ink-muted border-hairline border-t pt-3 text-xs">
              A identidade e resolvida no backend a cada requisicao, nunca enviada pelo cliente.
              Com login real, so muda a origem do identificador — nenhuma consulta precisa ser
              reescrita.
            </p>
          </dl>
        ) : null}
      </SectionCard>

      <SectionCard
        title="Estado dos dados"
        description="Origem e frescor dos numeros exibidos no painel"
        isLoading={overview.isLoading}
        error={overview.isError ? overview.error : undefined}
        onRetry={() => void overview.refetch()}
        skeleton={<Skeleton className="mx-5 mb-5 h-24" />}
      >
        {overview.data ? (
          <div className="space-y-4">
            <SyncIndicator sync={overview.data.sync} />

            {meta.data ? (
              <dl className="space-y-3 border-t border-hairline pt-4 text-sm">
                <Row
                  label="Janela coberta"
                  value={`${formatFullDate(meta.data.dataRange.from)} — ${formatFullDate(meta.data.dataRange.to)}`}
                />
                <Row label="Modos catalogados" value={String(meta.data.modes.length)} />
                <Row label="Mapas catalogados" value={String(meta.data.maps.length)} />
              </dl>
            ) : null}
          </div>
        ) : null}
      </SectionCard>

      <SectionCard
        title="Preferencias"
        description="Guardadas no navegador, nao no servidor"
      >
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <p className="text-ink text-sm">Periodo padrao</p>
              <p className="text-ink-muted text-xs">
                Aplicado a todas as telas de analise
              </p>
            </div>
            <PeriodPicker />
          </div>

          <div className="border-hairline flex flex-wrap items-center justify-between gap-3 border-t pt-4">
            <div>
              <p className="text-ink text-sm">Tema</p>
              <p className="text-ink-muted text-xs">
                Escuro, fixo — decisao de projeto, nao limitacao
              </p>
            </div>
            <span className="text-ink-muted text-xs">Escuro</span>
          </div>

          <div className="border-hairline flex flex-wrap items-center justify-between gap-3 border-t pt-4">
            <div>
              <p className="text-ink text-sm">Atualizacao automatica</p>
              <p className="text-ink-muted text-xs">
                A Visao Geral reconsulta a cada 45s enquanto a aba esta em primeiro plano
              </p>
            </div>
            <span className="text-ink-muted text-xs">Ativa</span>
          </div>
        </div>
      </SectionCard>
    </div>
  );
}

function Row({ label, value, mono }: { label: string; value: string; mono?: boolean }) {
  return (
    <div className="flex items-baseline justify-between gap-4">
      <dt className="text-ink-muted text-xs">{label}</dt>
      <dd className={mono ? 'text-ink-2 font-mono text-xs' : 'text-ink-2 text-sm'}>{value}</dd>
    </div>
  );
}
