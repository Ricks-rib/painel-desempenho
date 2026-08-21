/**
 * Contratos do assistente conversacional.
 *
 * ---------------------------------------------------------------------------
 * FUNCTION CALLING, E NAO RAG
 * ---------------------------------------------------------------------------
 * As duas arquiteturas resolvem problemas diferentes:
 *
 *  RAG (embeddings + banco vetorial) serve a conteudo NAO ESTRUTURADO e
 *  relativamente estavel -- manuais, politicas, documentacao. E pessimo para
 *  "quantas partidas eu joguei hoje": o indice e uma copia, e copia envelhece.
 *
 *  FUNCTION CALLING da ao modelo ferramentas que disparam consultas REAIS no
 *  momento da pergunta. O dado e o dado, nao uma representacao dele.
 *
 * Como todo o dado deste sistema e estruturado e muda a cada partida, so a
 * segunda arquitetura se aplica. Num sistema que tambem tivesse documentos
 * (regras de campeonato, patch notes), as duas conviveriam: a busca vetorial
 * seria mais uma ferramenta na lista, e o modelo escolheria quando usa-la --
 * o padrao as vezes chamado de "agentic RAG", em que o modelo decide se e
 * quando buscar, em vez de o sistema fazer busca vetorial cegamente antes de
 * toda pergunta.
 *
 * ---------------------------------------------------------------------------
 * COMO A ALUCINACAO E CONTIDA
 * ---------------------------------------------------------------------------
 * 1. O prompt de sistema restringe a resposta ao retorno das ferramentas.
 * 2. Ferramenta sem dado devolve `NO_DATA` explicito, e a instrucao e dizer que
 *    nao sabe -- nao estimar.
 * 3. Nao existe SQL gerado pelo modelo. Parametros tipados, consultas prontas.
 * 4. `toolCalls` volta para a interface e e EXIBIDO. O usuario ve quais
 *    consultas alimentaram a resposta e o que cada uma devolveu. Uma resposta
 *    com numero e sem chamada de ferramenta fica visivelmente suspeita.
 * 5. `grounded` marca se alguma ferramenta devolveu dado de fato.
 *
 * Nenhuma dessas defesas depende de o modelo "se comportar", exceto a primeira
 * -- que e a mais fraca e por isso nao esta sozinha.
 */

export type ToolCallStatus = 'OK' | 'NO_DATA' | 'ERROR';

/** Registro de uma chamada de ferramenta, exibido na interface. */
export interface ChatToolCall {
  name: string;
  /** Argumentos escolhidos pelo modelo (o identificador do jogador nao esta aqui). */
  arguments: Record<string, unknown>;
  status: ToolCallStatus;
  summary: string;
  durationMs: number;
}

export interface ChatTurn {
  role: 'user' | 'assistant';
  content: string;
}

export interface ChatRequest {
  message: string;
  /** Historico da conversa. O servidor nao guarda estado entre requisicoes. */
  history: ChatTurn[];
}

export interface ChatResponse {
  reply: string;
  toolCalls: ChatToolCall[];
  /** true se ao menos uma ferramenta devolveu dado. */
  grounded: boolean;
  model: string;
  latencyMs: number;
  /** Voltas do laco de ferramentas ate a resposta final. */
  iterations: number;
}

/** Estado do assistente, para a interface avisar antes de o usuario digitar. */
export interface AssistantStatus {
  available: boolean;
  model: string;
  reason?: string;
  tools: Array<{ name: string; description: string }>;
}
