import type {
  ApiError,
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

/**
 * Cliente HTTP da API.
 *
 * Caminhos relativos (`/api/...`), nunca URL absoluta: em desenvolvimento o
 * Vite faz proxy para o backend, e em producao o mesmo build funciona atras de
 * qualquer host sem recompilar. URL de backend embutida no bundle e o motivo
 * classico de precisar de um build por ambiente.
 *
 * Todos os tipos de retorno vem de @cod/shared -- os mesmos que o backend usa
 * para montar a resposta. Mudar o contrato quebra a compilacao dos dois lados
 * no mesmo commit, que e exatamente o que se quer de um monorepo.
 */

const BASE = '/api';

/** Erro HTTP com o codigo estavel que o backend devolve. */
export class ApiRequestError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    message: string,
    readonly details?: Array<{ path: string; message: string }>,
  ) {
    super(message);
    this.name = 'ApiRequestError';
  }
}

type QueryParams = Record<string, string | number | boolean | undefined | null>;

function buildUrl(path: string, params?: QueryParams): string {
  const url = new URL(`${BASE}${path}`, window.location.origin);

  for (const [key, value] of Object.entries(params ?? {})) {
    // Parametro vazio e omitido, nao enviado como string vazia: `?mode=` faria
    // o backend rejeitar por enum invalido em vez de tratar como "sem filtro".
    if (value === undefined || value === null || value === '') continue;
    url.searchParams.set(key, String(value));
  }

  return `${url.pathname}${url.search}`;
}

async function request<T>(path: string, params?: QueryParams, signal?: AbortSignal): Promise<T> {
  let response: Response;

  try {
    response = await fetch(buildUrl(path, params), {
      headers: { Accept: 'application/json' },
      ...(signal ? { signal } : {}),
    });
  } catch (error) {
    // Falha de rede nao tem status HTTP. Sem este tratamento, o erro chegaria
    // na tela como "Failed to fetch", que nao diz nada ao usuario.
    if (error instanceof DOMException && error.name === 'AbortError') throw error;
    throw new ApiRequestError(
      0,
      'NETWORK_ERROR',
      'Nao foi possivel falar com a API. Verifique se o servidor esta rodando na porta 4000.',
    );
  }

  if (!response.ok) {
    let body: ApiError | null = null;
    try {
      body = (await response.json()) as ApiError;
    } catch {
      // Resposta de erro sem JSON (proxy fora do ar, HTML de erro): segue com
      // a mensagem generica abaixo.
    }

    throw new ApiRequestError(
      response.status,
      body?.error.code ?? 'HTTP_ERROR',
      body?.error.message ?? `Falha na requisicao (HTTP ${response.status})`,
      body?.error.details,
    );
  }

  return (await response.json()) as T;
}

// ---------------------------------------------------------------------------

export interface PeriodParams {
  days?: number;
  from?: string;
  to?: string;
}

export const api = {
  meta: (signal?: AbortSignal) => request<MetaResponse>('/meta', undefined, signal),

  overview: (params: PeriodParams, signal?: AbortSignal) =>
    request<OverviewResponse>('/overview', { ...params }, signal),

  matches: (
    params: PeriodParams & {
      page?: number;
      pageSize?: number;
      playerId?: string;
      mode?: string;
      mapId?: string;
      result?: string;
      sort?: string;
      order?: string;
    },
    signal?: AbortSignal,
  ) => request<Paginated<MatchListItem>>('/matches', { ...params }, signal),

  match: (matchId: string, signal?: AbortSignal) =>
    request<MatchDetailResponse>(`/matches/${encodeURIComponent(matchId)}`, undefined, signal),

  players: (
    params: PeriodParams & {
      page?: number;
      pageSize?: number;
      search?: string;
      platform?: string;
      sort?: string;
      order?: string;
    },
    signal?: AbortSignal,
  ) => request<Paginated<PlayerListItem>>('/players', { ...params }, signal),

  player: (playerId: string, params: PeriodParams, signal?: AbortSignal) =>
    request<PlayerDetailResponse>(
      `/players/${encodeURIComponent(playerId)}`,
      { ...params },
      signal,
    ),

  me: (params: PeriodParams, signal?: AbortSignal) =>
    request<PlayerDetailResponse>('/players/me', { ...params }, signal),

  weapons: (params: PeriodParams & { global?: boolean; playerId?: string }, signal?: AbortSignal) =>
    request<WeaponStatsRow[]>('/weapons', { ...params }, signal),

  loadouts: (params: PeriodParams & { playerId?: string }, signal?: AbortSignal) =>
    request<LoadoutRow[]>('/weapons/loadouts', { ...params }, signal),

  recommendations: (
    params: PeriodParams & { narrate?: boolean; playerId?: string },
    signal?: AbortSignal,
  ) => request<RecommendationsResponse>('/recommendations', { ...params }, signal),

  assistantStatus: (signal?: AbortSignal) =>
    request<AssistantStatus>('/assistant/status', undefined, signal),

  chat: (body: ChatRequest, signal?: AbortSignal) =>
    post<ChatResponse>('/assistant/chat', body, signal),
};

/**
 * POST com corpo JSON.
 *
 * Separado de `request` porque o unico POST da API tem tempo de resposta em
 * segundos (modelo local) e nao entra no esquema de parametros de consulta.
 * Reaproveita o mesmo tratamento de erro para a interface nao ter dois
 * formatos de falha.
 */
async function post<T>(path: string, body: unknown, signal?: AbortSignal): Promise<T> {
  let response: Response;

  try {
    response = await fetch(`${BASE}${path}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify(body),
      ...(signal ? { signal } : {}),
    });
  } catch (error) {
    if (error instanceof DOMException && error.name === 'AbortError') throw error;
    throw new ApiRequestError(
      0,
      'NETWORK_ERROR',
      'Nao foi possivel falar com a API. Verifique se o servidor esta rodando na porta 4000.',
    );
  }

  if (!response.ok) {
    let errorBody: ApiError | null = null;
    try {
      errorBody = (await response.json()) as ApiError;
    } catch {
      // Sem corpo JSON: usa a mensagem generica abaixo.
    }

    throw new ApiRequestError(
      response.status,
      errorBody?.error.code ?? 'HTTP_ERROR',
      errorBody?.error.message ?? `Falha na requisicao (HTTP ${response.status})`,
      errorBody?.error.details,
    );
  }

  return (await response.json()) as T;
}
