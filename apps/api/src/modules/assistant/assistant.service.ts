import type { ChatResponse, ChatToolCall, ChatTurn } from '@cod/shared';
import { env } from '../../config/env.js';
import { logger } from '../../lib/logger.js';
import { AppError } from '../../http/errors.js';
import { chat, checkAvailability, LlmUnavailableError, type ChatMessage } from '../../ai/ollama.js';
import { executeTool, TOOL_DEFINITIONS, type ToolContext } from '../../ai/tools.js';
import { checkGrounding, collectNumbers } from '../../ai/grounding.js';

/**
 * Laco de conversa com uso de ferramentas.
 *
 * O ciclo:
 *   1. Envia a conversa + a lista de ferramentas ao modelo.
 *   2. Se ele pedir ferramentas, executa TODAS as pedidas e devolve os
 *      resultados como mensagens de papel `tool`.
 *   3. Repete ate o modelo responder em texto, ou ate o teto de voltas.
 *
 * O teto nao e detalhe de implementacao: sem ele, um modelo que se confunde
 * pode pedir a mesma ferramenta indefinidamente, e cada volta custa segundos de
 * GPU. Um limite baixo e explicito transforma um travamento silencioso numa
 * resposta degradada e visivel.
 */

const MAX_ITERATIONS = 4;

/** Historico enviado ao modelo. Alem disso, o custo cresce sem ganho. */
const MAX_HISTORY_TURNS = 8;

const SYSTEM_PROMPT = `Voce e o assistente de um painel de estatisticas de Call of Duty multiplayer. Responde em portugues do Brasil, de forma direta e objetiva.

FONTE DOS DADOS
Voce NAO sabe nada sobre o desempenho do jogador por conta propria. Todo numero que voce disser precisa ter vindo do retorno de uma ferramenta nesta mesma conversa.

REGRAS INEGOCIAVEIS
1. Para qualquer pergunta sobre partidas, estatisticas, armas, modos, loadouts, ranking ou recomendacoes, CHAME UMA FERRAMENTA antes de responder. Nunca responda de memoria.
2. Nunca invente, estime, arredonde ou extrapole um numero. Use exatamente os valores retornados.
3. Se a ferramenta retornar status NO_DATA, ou se o dado pedido nao estiver no retorno, diga claramente que nao tem essa informacao e explique o que faltou. NAO tente deduzir.
4. Se a ferramenta retornar ERROR, diga que a consulta falhou. Nao invente um valor de substituicao.
5. Nao ha ferramenta para dados de OUTROS jogadores individualmente, alem do ranking publico. Se pedirem isso, diga que o painel so tem acesso detalhado aos dados do proprio usuario.
6. Quando o usuario nao especificar periodo, use 30 dias e DIGA na resposta qual periodo voce considerou.
7. PERGUNTA DE ACOMPANHAMENTO TAMBEM EXIGE FERRAMENTA. Se o usuario perguntar "e a precisao dela?" ou "e no mes passado?", voce NAO tem esse dado so porque conversou antes. Chame a ferramenta de novo.

FORMA DA RESPOSTA
- Curta: 1 a 4 frases, ou uma lista breve quando forem varios itens.
- Cite os numeros com a unidade correta (K/D sem unidade, precisao em %, tempo em horas).
- Sem markdown pesado, sem tabela, sem titulo. Texto corrido ou lista simples com hifen.
- Nao explique que voce chamou ferramentas — o usuario ja ve isso na interface.`;

export async function runChat(
  message: string,
  history: ChatTurn[],
  ctx: ToolContext,
): Promise<ChatResponse> {
  const availability = await checkAvailability();

  if (!availability.available) {
    // 503 e o codigo certo: nao e culpa da requisicao, e uma dependencia fora
    // do ar. A interface distingue isso de erro de validacao.
    throw new AppError(
      503,
      'ASSISTANT_UNAVAILABLE',
      availability.reason ?? 'O modelo local nao esta disponivel.',
    );
  }

  const startedAt = Date.now();

  const messages: ChatMessage[] = [
    { role: 'system', content: SYSTEM_PROMPT },
    ...history.slice(-MAX_HISTORY_TURNS).map((turn) => ({
      role: turn.role,
      content: turn.content,
    })),
    { role: 'user', content: message },
  ];

  const toolCalls: ChatToolCall[] = [];
  /** Todo numero que passou pelo retorno de alguma ferramenta neste turno. */
  const groundedNumbers = new Set<string>();
  let iterations = 0;
  let model = env.OLLAMA_MODEL;
  /** Evita pedir correcao em laco infinito quando o modelo insiste no erro. */
  let groundingRetried = false;

  try {
    for (iterations = 1; iterations <= MAX_ITERATIONS; iterations += 1) {
      const result = await chat({
        messages,
        tools: TOOL_DEFINITIONS,
        temperature: 0.1,
        timeoutMs: 90_000,
      });

      model = result.model;

      if (result.toolCalls.length === 0) {
        const reply = result.content || fallbackReply(toolCalls);

        /**
         * VERIFICACAO DE ANCORAGEM.
         *
         * Um numero na resposta que nao passou por nenhuma ferramenta foi
         * inventado. Acontece principalmente em pergunta de acompanhamento, em
         * que o modelo assume que ja "sabe" do que se trata porque conversou
         * sobre aquilo antes.
         *
         * A primeira reprovacao vira uma correcao explicita e mais uma volta do
         * laco. Se reincidir, a resposta e substituida: melhor admitir que nao
         * conseguiu do que entregar um numero falso com aparencia de fato.
         */
        const grounding = checkGrounding(reply, groundedNumbers);

        if (!grounding.ok) {
          logger.warn('resposta com numero sem origem em ferramenta', {
            numeros: grounding.unsupported,
            tentativaDeCorrecao: !groundingRetried,
          });

          if (!groundingRetried && iterations < MAX_ITERATIONS) {
            groundingRetried = true;
            messages.push({ role: 'assistant', content: reply });
            messages.push({
              role: 'user',
              content: `CORRECAO DO SISTEMA: a sua resposta citou ${grounding.unsupported.map((n) => `"${n}"`).join(', ')}, e esse valor nao veio de nenhuma ferramenta. Voce nao tem esse dado. Chame a ferramenta apropriada agora para obte-lo, ou responda que nao possui a informacao. Nao repita o numero.`,
            });
            continue;
          }

          return {
            reply:
              'Nao consigo responder isso com seguranca: a consulta necessaria nao retornou o dado, e eu nao vou estimar um numero. Tente perguntar de forma mais especifica, indicando a arma, o modo ou o periodo.',
            toolCalls,
            grounded: false,
            model,
            latencyMs: Date.now() - startedAt,
            iterations,
          };
        }

        return {
          reply,
          toolCalls,
          grounded: toolCalls.some((call) => call.status === 'OK'),
          model,
          latencyMs: Date.now() - startedAt,
          iterations,
        };
      }

      // Preserva a mensagem do assistente que contem os pedidos de ferramenta:
      // sem ela no historico, o modelo perde o vinculo entre o que pediu e o
      // que recebeu de volta.
      messages.push({
        role: 'assistant',
        content: result.content,
        tool_calls: result.toolCalls,
      });

      for (const call of result.toolCalls) {
        const callStartedAt = Date.now();
        const args = call.function.arguments ?? {};

        // O `ctx` -- e portanto o identificador do jogador -- e injetado aqui,
        // no servidor. Ele nunca esteve entre os parametros que o modelo pode
        // preencher.
        const output = await executeTool(call.function.name, args, ctx);
        const durationMs = Date.now() - callStartedAt;

        // Registra os numeros que o modelo passou a ter direito de citar.
        collectNumbers(output.data, groundedNumbers);
        // O periodo pedido tambem e legitimo na resposta ("nos ultimos 30 dias").
        collectNumbers(args, groundedNumbers);

        toolCalls.push({
          name: call.function.name,
          arguments: args,
          status: output.status,
          summary: output.summary,
          durationMs,
        });

        logger.info('ferramenta executada', {
          nome: call.function.name,
          status: output.status,
          ms: durationMs,
          jogador: ctx.gamertag,
        });

        messages.push({
          role: 'tool',
          tool_name: call.function.name,
          content: JSON.stringify({ status: output.status, ...(output.data as object) }),
        });
      }
    }

    // Teto de voltas atingido: o modelo continua pedindo ferramentas sem
    // concluir. Devolve o que se sabe em vez de girar mais.
    logger.warn('laco de ferramentas atingiu o teto', {
      iteracoes: MAX_ITERATIONS,
      chamadas: toolCalls.length,
    });

    return {
      reply:
        'Consultei os dados, mas nao consegui fechar a resposta. Tente reformular a pergunta de forma mais especifica — por exemplo, dizendo o periodo e o modo de jogo.',
      toolCalls,
      grounded: toolCalls.some((call) => call.status === 'OK'),
      model,
      latencyMs: Date.now() - startedAt,
      iterations: MAX_ITERATIONS,
    };
  } catch (error) {
    if (error instanceof LlmUnavailableError) {
      throw new AppError(503, 'ASSISTANT_UNAVAILABLE', error.message);
    }
    throw error;
  }
}

/**
 * Resposta quando o modelo devolve texto vazio.
 *
 * Acontece de vez em quando com modelo local depois de uma rodada de
 * ferramentas. Uma bolha em branco na conversa parece bug; dizer que os dados
 * foram consultados mas a resposta nao saiu e honesto e acionavel.
 */
function fallbackReply(toolCalls: ChatToolCall[]): string {
  if (toolCalls.length === 0) {
    return 'Nao consegui formular uma resposta. Pode reformular a pergunta?';
  }

  const withData = toolCalls.filter((call) => call.status === 'OK');

  return withData.length > 0
    ? `Consultei ${withData.map((call) => call.name).join(', ')}, mas nao consegui redigir a resposta. Tente perguntar de forma mais especifica.`
    : 'As consultas nao retornaram dados para essa pergunta no periodo considerado.';
}
