import { useMutation, useQuery, type UseQueryResult } from '@tanstack/react-query';
import type {
  AssistantStatus,
  ChatRequest,
  ChatResponse,
  LoadoutRow,
  MatchDetailResponse,
  MatchListItem,
  MetaResponse,
  OverviewResponse,
  Paginated,
  PlayerDetailResponse,
  PlayerListItem,
  RecommendationsResponse,
  WeaponStatsRow,
} from '@cod/shared';
import { api, type PeriodParams } from './api.js';
import { ApiRequestError } from './api.js';

/**
 * Estado de servidor com React Query.
 *
 * O problema real de um dashboard nao e "buscar dado", e MANTER O NUMERO
 * ATUALIZADO sem recarregar a pagina e sem duplicar requisicao entre
 * componentes que pedem a mesma coisa. Cache por chave, deduplicacao,
 * invalidacao e refetch em foco resolvem exatamente isso -- e sao o motivo de
 * o estado de servidor nao morar no mesmo lugar que o estado de UI.
 */

/**
 * Chaves de cache centralizadas.
 *
 * Chave montada inline em cada componente e a origem de dois bugs recorrentes:
 * cache que nunca invalida (chave diferente para o mesmo dado) e cache que
 * invalida demais (chave igual para dados diferentes). Centralizar torna a
 * chave revisavel.
 */
/**
 * O parametro e `object` e nao `Record<string, unknown>` de proposito: uma
 * interface declarada (como `PeriodParams`) nao satisfaz `Record<string,
 * unknown>` em TypeScript, porque nao tem index signature. Exigir isso
 * obrigaria cada chamada a fazer um cast -- ruido puro, ja que a chave so
 * precisa ser serializavel.
 */
export const queryKeys = {
  meta: ['meta'] as const,
  overview: (params: object) => ['overview', params] as const,
  matches: (params: object) => ['matches', params] as const,
  match: (matchId: string) => ['match', matchId] as const,
  players: (params: object) => ['players', params] as const,
  player: (playerId: string, params: object) => ['player', playerId, params] as const,
  me: (params: object) => ['player', 'me', params] as const,
  weapons: (params: object) => ['weapons', params] as const,
  loadouts: (params: object) => ['loadouts', params] as const,
  recommendations: (params: object) => ['recommendations', params] as const,
  assistantStatus: ['assistant', 'status'] as const,
};

/**
 * Intervalo de polling da Visao Geral: 45 segundos.
 *
 * DECISAO: polling, nao WebSocket.
 *
 * O dado deste painel muda quando uma partida nova e sincronizada -- evento
 * raro em escala de segundos. WebSocket resolveria latencia que ninguem
 * percebe, ao custo de um canal persistente, pub/sub no backend e
 * reconexao a tratar. O caminho para push, se um dia for necessario, e o
 * hibrido conhecido: polling para os numeros gerais e canal de eventos apenas
 * para alerta critico pontual.
 */
const OVERVIEW_POLL_MS = 45_000;

/** Catalogo muda com atualizacao de conteudo do jogo, nao durante a sessao. */
const CATALOG_STALE_MS = 60 * 60 * 1000;

/** Dado agregado tolera alguns segundos de idade sem confundir ninguem. */
const DEFAULT_STALE_MS = 30_000;

export function useMeta(): UseQueryResult<MetaResponse, ApiRequestError> {
  return useQuery({
    queryKey: queryKeys.meta,
    queryFn: ({ signal }) => api.meta(signal),
    staleTime: CATALOG_STALE_MS,
  });
}

export function useOverview(params: PeriodParams): UseQueryResult<OverviewResponse, ApiRequestError> {
  return useQuery({
    queryKey: queryKeys.overview(params),
    queryFn: ({ signal }) => api.overview(params, signal),
    staleTime: DEFAULT_STALE_MS,
    refetchInterval: OVERVIEW_POLL_MS,
    // Sem isto, a aba em segundo plano continuaria consultando a API para
    // atualizar uma tela que ninguem esta olhando.
    refetchIntervalInBackground: false,
  });
}

export function useMatches(
  params: PeriodParams & Record<string, unknown>,
): UseQueryResult<Paginated<MatchListItem>, ApiRequestError> {
  return useQuery({
    queryKey: queryKeys.matches(params),
    queryFn: ({ signal }) => api.matches(params, signal),
    staleTime: DEFAULT_STALE_MS,
    // Mantem a pagina anterior visivel enquanto a proxima carrega: sem isso a
    // tabela pisca em branco a cada troca de pagina.
    placeholderData: (previous) => previous,
  });
}

export function useMatch(matchId: string | null): UseQueryResult<MatchDetailResponse, ApiRequestError> {
  return useQuery({
    queryKey: queryKeys.match(matchId ?? ''),
    queryFn: ({ signal }) => api.match(matchId as string, signal),
    enabled: Boolean(matchId),
    staleTime: CATALOG_STALE_MS, // partida encerrada nao muda mais
  });
}

export function usePlayers(
  params: PeriodParams & Record<string, unknown>,
): UseQueryResult<Paginated<PlayerListItem>, ApiRequestError> {
  return useQuery({
    queryKey: queryKeys.players(params),
    queryFn: ({ signal }) => api.players(params, signal),
    staleTime: DEFAULT_STALE_MS,
    placeholderData: (previous) => previous,
  });
}

export function usePlayer(
  playerId: string | null,
  params: PeriodParams,
): UseQueryResult<PlayerDetailResponse, ApiRequestError> {
  return useQuery({
    queryKey: queryKeys.player(playerId ?? '', params),
    queryFn: ({ signal }) => api.player(playerId as string, params, signal),
    enabled: Boolean(playerId),
    staleTime: DEFAULT_STALE_MS,
  });
}

export function useMe(params: PeriodParams): UseQueryResult<PlayerDetailResponse, ApiRequestError> {
  return useQuery({
    queryKey: queryKeys.me(params),
    queryFn: ({ signal }) => api.me(params, signal),
    staleTime: DEFAULT_STALE_MS,
  });
}

export function useWeapons(
  params: PeriodParams & { global?: boolean },
): UseQueryResult<WeaponStatsRow[], ApiRequestError> {
  return useQuery({
    queryKey: queryKeys.weapons(params),
    queryFn: ({ signal }) => api.weapons(params, signal),
    staleTime: DEFAULT_STALE_MS,
  });
}

export function useLoadouts(params: PeriodParams): UseQueryResult<LoadoutRow[], ApiRequestError> {
  return useQuery({
    queryKey: queryKeys.loadouts(params),
    queryFn: ({ signal }) => api.loadouts(params, signal),
    staleTime: DEFAULT_STALE_MS,
  });
}

/**
 * Recomendacoes em DUAS ETAPAS.
 *
 * O motor de regras responde em milissegundos; a narracao por um modelo local
 * de 14B leva alguns segundos. Servir as duas coisas na mesma espera faria a
 * tela inteira ficar refem da parte opcional.
 *
 * Entao sao duas consultas independentes sobre o mesmo endpoint:
 *   - `narrate=false` -> pinta a tela imediatamente, ja completa e correta
 *   - `narrate=true`  -> chega depois e preenche os textos
 *
 * Isso nao e so otimizacao: e a mesma fronteira arquitetural do backend
 * aparecendo na interface. A recomendacao existe sem o LLM; o LLM so explica.
 * Se a segunda consulta nunca voltar, a tela continua util.
 */
export function useRecommendations(
  params: PeriodParams,
): UseQueryResult<RecommendationsResponse, ApiRequestError> {
  return useQuery({
    queryKey: queryKeys.recommendations({ ...params, narrate: false }),
    queryFn: ({ signal }) => api.recommendations({ ...params, narrate: false }, signal),
    staleTime: DEFAULT_STALE_MS,
  });
}

/**
 * Estado do assistente.
 *
 * Consultado antes de habilitar o campo de digitacao: descobrir que o modelo
 * esta fora do ar depois de escrever a pergunta desperdica o tempo do usuario.
 * Revalidado periodicamente para o campo destravar sozinho quando o Ollama
 * subir, sem precisar recarregar a pagina.
 */
export function useAssistantStatus(): UseQueryResult<AssistantStatus, ApiRequestError> {
  return useQuery({
    queryKey: queryKeys.assistantStatus,
    queryFn: ({ signal }) => api.assistantStatus(signal),
    staleTime: 30_000,
    refetchInterval: 60_000,
    refetchIntervalInBackground: false,
  });
}

/**
 * Envio de mensagem.
 *
 * `useMutation` e nao `useQuery` porque mandar uma pergunta e uma acao com
 * efeito, nao a leitura de um recurso enderecavel: nao deve ser cacheada,
 * repetida ao focar a janela, nem deduplicada com outra igual. Duas perguntas
 * identicas sao dois turnos distintos da conversa.
 */
export function useChat() {
  return useMutation<ChatResponse, ApiRequestError, ChatRequest>({
    mutationFn: (body) => api.chat(body),
    // Uma pergunta reenviada sozinha apareceria como turno duplicado na
    // conversa. Repetir e decisao do usuario.
    retry: false,
  });
}

export function useNarratedRecommendations(
  params: PeriodParams,
  enabled: boolean,
): UseQueryResult<RecommendationsResponse, ApiRequestError> {
  return useQuery({
    queryKey: queryKeys.recommendations({ ...params, narrate: true }),
    queryFn: ({ signal }) => api.recommendations({ ...params, narrate: true }, signal),
    enabled,
    // Texto gerado nao muda sozinho, e cada regeneracao custa segundos de GPU.
    staleTime: 10 * 60 * 1000,
    // Uma narracao que falha por timeout vai falhar de novo; repetir so
    // prolonga a espera por um texto que e opcional.
    retry: false,
  });
}
