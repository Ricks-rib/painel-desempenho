import { useEffect, useRef, useState, type FormEvent } from 'react';
import {
  AlertTriangle,
  ArrowUp,
  CircleCheck,
  CircleSlash,
  Database,
  Loader2,
  MessageSquare,
  ShieldCheck,
  Wrench,
} from 'lucide-react';
import type { ChatToolCall, ChatTurn } from '@cod/shared';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { InfoTooltip } from '@/components/ui/tooltip';
import { useAssistantStatus, useChat } from '@/lib/queries';
import { cn } from '@/lib/utils';

/**
 * Assistente conversacional.
 *
 * A decisao de interface mais importante aqui e mostrar AS CHAMADAS DE
 * FERRAMENTA junto de cada resposta.
 *
 * Um chat sobre dados que so exibe o texto pede confianca cega: nao ha como
 * distinguir um numero consultado de um numero inventado. Expondo qual funcao
 * rodou, com quais argumentos, quanto demorou e se voltou dado, o usuario
 * consegue auditar a resposta sem sair da tela -- e uma resposta com numero e
 * sem nenhuma consulta fica imediatamente suspeita.
 *
 * O selo "ancorado em dados" e a versao resumida disso: verde so quando ao
 * menos uma ferramenta devolveu dado de verdade.
 */

interface Turn extends ChatTurn {
  id: string;
  toolCalls?: ChatToolCall[];
  grounded?: boolean;
  latencyMs?: number;
  failed?: boolean;
}

const SUGGESTIONS = [
  'Qual foi meu K/D essa semana?',
  'Qual arma eu mais uso?',
  'Em qual modo eu vou pior?',
  'No que eu devo focar meu treino?',
  'Como foram minhas ultimas 3 partidas?',
  'Qual minha posicao no ranking?',
];

export function AssistantPage() {
  const status = useAssistantStatus();
  const chat = useChat();

  const [turns, setTurns] = useState<Turn[]>([]);
  const [draft, setDraft] = useState('');
  const bottomRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);

  // Rola para o fim quando chega mensagem — inclusive durante o "pensando".
  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
  }, [turns, chat.isPending]);

  const available = status.data?.available ?? false;

  function send(text: string): void {
    const message = text.trim();
    if (!message || chat.isPending || !available) return;

    const userTurn: Turn = { id: crypto.randomUUID(), role: 'user', content: message };

    // O historico enviado e o estado ANTES deste turno: a mensagem atual vai
    // no campo `message`, separada. Mandar as duas coisas duplicaria a
    // pergunta no contexto do modelo.
    const history: ChatTurn[] = turns.map((turn) => ({
      role: turn.role,
      content: turn.content,
    }));

    setTurns((previous) => [...previous, userTurn]);
    setDraft('');

    chat.mutate(
      { message, history },
      {
        onSuccess: (response) => {
          setTurns((previous) => [
            ...previous,
            {
              id: crypto.randomUUID(),
              role: 'assistant',
              content: response.reply,
              toolCalls: response.toolCalls,
              grounded: response.grounded,
              latencyMs: response.latencyMs,
            },
          ]);
        },
        onError: (error) => {
          // O erro entra na conversa como um turno, e nao como um alerta
          // solto: a falha pertence ao ponto da conversa em que aconteceu.
          setTurns((previous) => [
            ...previous,
            {
              id: crypto.randomUUID(),
              role: 'assistant',
              content: error.message,
              failed: true,
            },
          ]);
        },
        onSettled: () => inputRef.current?.focus(),
      },
    );
  }

  function handleSubmit(event: FormEvent): void {
    event.preventDefault();
    send(draft);
  }

  return (
    <div className="mx-auto flex h-full max-w-4xl flex-col gap-4">
      <StatusBanner
        available={available}
        isLoading={status.isLoading}
        reason={status.data?.reason}
        model={status.data?.model}
        toolCount={status.data?.tools.length ?? 0}
      />

      <Card className="flex min-h-0 flex-1 flex-col">
        <div className="min-h-0 flex-1 space-y-4 overflow-y-auto px-5 py-5">
          {turns.length === 0 ? (
            <EmptyConversation onPick={send} disabled={!available} />
          ) : (
            turns.map((turn) => <TurnBubble key={turn.id} turn={turn} />)
          )}

          {chat.isPending ? (
            <div className="text-ink-muted flex items-center gap-2 text-sm">
              <Loader2 className="size-3.5 animate-spin" aria-hidden="true" />
              Consultando os dados…
            </div>
          ) : null}

          <div ref={bottomRef} />
        </div>

        <form onSubmit={handleSubmit} className="border-hairline border-t p-3">
          <div className="bg-elevated border-hairline flex items-end gap-2 rounded-lg border p-2">
            <textarea
              ref={inputRef}
              value={draft}
              onChange={(event) => setDraft(event.target.value)}
              onKeyDown={(event) => {
                // Enter envia, Shift+Enter quebra linha — convencao de chat.
                if (event.key === 'Enter' && !event.shiftKey) {
                  event.preventDefault();
                  send(draft);
                }
              }}
              rows={1}
              maxLength={1000}
              disabled={!available || chat.isPending}
              placeholder={
                available
                  ? 'Pergunte sobre suas partidas, armas, modos…'
                  : 'Assistente indisponivel'
              }
              aria-label="Mensagem para o assistente"
              className="text-ink placeholder:text-ink-muted max-h-32 min-h-[2.25rem] flex-1 resize-none bg-transparent px-2 py-1.5 text-sm outline-none disabled:cursor-not-allowed"
            />
            <Button
              type="submit"
              size="icon"
              variant="primary"
              disabled={!available || chat.isPending || draft.trim().length === 0}
              aria-label="Enviar"
            >
              {chat.isPending ? <Loader2 className="animate-spin" /> : <ArrowUp />}
            </Button>
          </div>

          <p className="text-ink-muted mt-2 px-1 text-[11px]">
            O assistente so responde a partir de consultas reais ao banco. Quando a consulta nao
            traz o dado, ele diz que nao sabe.
          </p>
        </form>
      </Card>
    </div>
  );
}

// ---------------------------------------------------------------------------

function StatusBanner({
  available,
  isLoading,
  reason,
  model,
  toolCount,
}: {
  available: boolean;
  isLoading: boolean;
  reason?: string;
  model?: string;
  toolCount: number;
}) {
  if (isLoading) {
    return (
      <Card className="text-ink-muted flex items-center gap-2 px-4 py-2.5 text-xs">
        <Loader2 className="size-3.5 animate-spin" aria-hidden="true" />
        Verificando o modelo local…
      </Card>
    );
  }

  if (!available) {
    return (
      <Card className="border-warning/25 bg-warning/5 flex items-start gap-3 px-4 py-3">
        <AlertTriangle className="text-warning mt-0.5 size-4 shrink-0" aria-hidden="true" />
        <div>
          <p className="text-ink text-sm font-medium">Assistente indisponivel</p>
          <p className="text-ink-muted mt-0.5 text-xs">
            {reason ?? 'O modelo local nao respondeu.'}
          </p>
          <p className="text-ink-muted mt-1 text-xs">
            O restante do painel continua funcionando normalmente — nenhuma metrica depende do
            modelo.
          </p>
        </div>
      </Card>
    );
  }

  return (
    <Card className="flex flex-wrap items-center gap-x-4 gap-y-2 px-4 py-2.5 text-xs">
      <Badge variant="good">
        <CircleCheck className="size-3" aria-hidden="true" />
        Modelo local ativo
      </Badge>
      <span className="text-ink-muted font-mono">{model}</span>

      <InfoTooltip label="O modelo escolhe qual funcao chamar; a funcao executa uma consulta ja escrita e revisada. Nao ha SQL gerado pelo modelo.">
        <span className="text-ink-muted inline-flex cursor-help items-center gap-1.5">
          <Wrench className="size-3" aria-hidden="true" />
          {toolCount} ferramentas de consulta
        </span>
      </InfoTooltip>

      <InfoTooltip label="O identificador do jogador e injetado pelo servidor na execucao da ferramenta — ele nao existe entre os parametros que o modelo consegue preencher. Nem prompt injection alcanca dado de outro usuario.">
        <span className="text-ink-muted inline-flex cursor-help items-center gap-1.5">
          <ShieldCheck className="size-3" aria-hidden="true" />
          identidade resolvida no servidor
        </span>
      </InfoTooltip>

      <InfoTooltip label="Roda no seu computador via Ollama. Nenhuma pergunta e nenhum dado de partida sai da maquina.">
        <span className="text-ink-muted inline-flex cursor-help items-center gap-1.5">
          <Database className="size-3" aria-hidden="true" />
          100% local
        </span>
      </InfoTooltip>
    </Card>
  );
}

function EmptyConversation({
  onPick,
  disabled,
}: {
  onPick: (text: string) => void;
  disabled: boolean;
}) {
  return (
    <div className="py-6">
      <div className="bg-elevated text-ink-muted mx-auto mb-3 flex size-10 items-center justify-center rounded-full">
        <MessageSquare className="size-5" />
      </div>
      <p className="text-ink text-center text-sm font-medium">
        Pergunte sobre os seus dados
      </p>
      <p className="text-ink-muted mx-auto mt-1 max-w-md text-center text-xs">
        Cada resposta e montada a partir de consultas reais ao banco, feitas no momento da
        pergunta. As consultas usadas aparecem abaixo de cada resposta.
      </p>

      <div className="mt-5 flex flex-wrap justify-center gap-2">
        {SUGGESTIONS.map((suggestion) => (
          <button
            key={suggestion}
            type="button"
            disabled={disabled}
            onClick={() => onPick(suggestion)}
            className="bg-elevated border-hairline text-ink-2 hover:bg-overlay hover:text-ink rounded-full border px-3 py-1.5 text-xs transition-colors disabled:cursor-not-allowed disabled:opacity-50"
          >
            {suggestion}
          </button>
        ))}
      </div>
    </div>
  );
}

function TurnBubble({ turn }: { turn: Turn }) {
  if (turn.role === 'user') {
    return (
      <div className="flex justify-end">
        <div className="bg-series-1/15 border-series-1/20 text-ink max-w-[75%] rounded-lg rounded-br-sm border px-3.5 py-2.5 text-sm">
          {turn.content}
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-2">
      <div
        className={cn(
          'max-w-[85%] rounded-lg rounded-bl-sm border px-3.5 py-2.5 text-sm whitespace-pre-wrap',
          turn.failed
            ? 'border-critical/25 bg-critical/8 text-ink-2'
            : 'border-hairline bg-elevated text-ink-2',
        )}
      >
        {turn.content}
      </div>

      {turn.failed ? null : (
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5 pl-1">
          <GroundedBadge grounded={turn.grounded ?? false} />

          {(turn.toolCalls ?? []).map((call, index) => (
            <ToolCallChip key={`${call.name}-${index}`} call={call} />
          ))}

          {turn.latencyMs !== undefined ? (
            <span className="text-ink-muted/70 text-[11px]">
              {(turn.latencyMs / 1000).toFixed(1)}s
            </span>
          ) : null}
        </div>
      )}
    </div>
  );
}

/**
 * Selo de ancoragem.
 *
 * Verde exige que ao menos uma ferramenta tenha devolvido dado. Uma resposta
 * sem ancoragem nao e necessariamente errada -- "nao tenho essa informacao" e a
 * resposta certa e nao consulta nada -- mas o usuario merece saber a diferenca.
 */
function GroundedBadge({ grounded }: { grounded: boolean }) {
  return (
    <InfoTooltip
      label={
        grounded
          ? 'Ao menos uma consulta ao banco retornou dado, e a resposta foi construida sobre ele.'
          : 'Nenhuma consulta retornou dado. Se a resposta contiver algum numero, desconfie — e o sinal de alerta que este selo existe para dar.'
      }
    >
      <span
        className={cn(
          'inline-flex cursor-help items-center gap-1 rounded-full px-1.5 py-0.5 text-[11px] font-medium',
          grounded ? 'bg-good/15 text-good' : 'bg-elevated text-ink-muted',
        )}
      >
        {grounded ? (
          <CircleCheck className="size-3" aria-hidden="true" />
        ) : (
          <CircleSlash className="size-3" aria-hidden="true" />
        )}
        {grounded ? 'ancorado em dados' : 'sem consulta com dado'}
      </span>
    </InfoTooltip>
  );
}

const TOOL_STATUS_STYLE = {
  OK: 'bg-elevated text-ink-2',
  NO_DATA: 'bg-warning/12 text-warning',
  ERROR: 'bg-critical/12 text-critical',
};

function ToolCallChip({ call }: { call: ChatToolCall }) {
  const args = Object.entries(call.arguments)
    .map(([key, value]) => `${key}=${String(value)}`)
    .join(', ');

  return (
    <InfoTooltip
      label={
        <span className="block space-y-1">
          <span className="block font-mono text-[11px]">
            {call.name}({args})
          </span>
          <span className="block">{call.summary}</span>
          <span className="text-ink-muted block">
            {call.status === 'OK'
              ? 'Retornou dados'
              : call.status === 'NO_DATA'
                ? 'Consulta valida, sem dados no periodo'
                : 'A consulta falhou'}{' '}
            · {call.durationMs}ms
          </span>
        </span>
      }
    >
      <span
        className={cn(
          'inline-flex cursor-help items-center gap-1 rounded-full px-2 py-0.5 font-mono text-[11px]',
          TOOL_STATUS_STYLE[call.status],
        )}
      >
        <Wrench className="size-2.5" aria-hidden="true" />
        {call.name.replace('buscar_', '')}
      </span>
    </InfoTooltip>
  );
}
