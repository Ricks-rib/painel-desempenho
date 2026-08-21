/**
 * Contratos HTTP da API.
 *
 * Este arquivo e a fronteira entre backend e frontend. O frontend nunca
 * importa tipo gerado pelo Prisma -- se importasse, a forma das tabelas
 * vazaria para a tela e qualquer refatoracao de schema viraria refatoracao de
 * componente. O que atravessa a rede e o que esta declarado aqui.
 */

import type {
  GameMode,
  MapSize,
  MatchResult,
  Platform,
  Team,
  WeaponCategory,
} from './domain.js';

// ---------------------------------------------------------------------------
// Envelopes genericos
// ---------------------------------------------------------------------------

/** Resposta de erro. Formato unico para toda a API. */
export interface ApiError {
  error: {
    code: string;
    message: string;
    /** Erros de validacao campo a campo, quando aplicavel. */
    details?: Array<{ path: string; message: string }>;
  };
}

export interface Paginated<T> {
  items: T[];
  page: number;
  pageSize: number;
  total: number;
  totalPages: number;
}

/**
 * Valor de indicador com comparacao contra o periodo anterior de mesma duracao.
 * `changePct` e null quando nao ha base anterior -- o frontend deve mostrar
 * "sem comparacao", nunca "+100%".
 */
export interface KpiValue {
  value: number;
  previousValue: number;
  changePct: number | null;
  /** Direcao que representa melhora. Define a cor do indicador na tela. */
  betterWhen: 'HIGHER' | 'LOWER';
}

export interface PeriodInfo {
  from: string;
  to: string;
  days: number;
}

// ---------------------------------------------------------------------------
// GET /api/overview
// ---------------------------------------------------------------------------

export interface ResultDistributionSlice {
  result: MatchResult;
  matches: number;
  /** Fracao 0-100, ja calculada no backend para as duas pontas baterem. */
  share: number;
}

export interface WeaponCategorySlice {
  category: WeaponCategory;
  kills: number;
  share: number;
}

/**
 * Estado da sincronizacao das partidas.
 *
 * Num sistema real este bloco reflete o ultimo run do ingestor da API externa.
 * Aqui reflete o ultimo run do job de rollup -- mesma semantica: o dashboard
 * declara ate que ponto o numero exibido e confiavel, em vez de fingir que
 * esta sempre atualizado.
 */
export interface SyncStatus {
  lastSyncedAt: string | null;
  /** Quando o rollup rodou pela ultima vez com sucesso. */
  lastRollupAt: string | null;
  matchesSyncedLast24h: number;
  totalMatches: number;
  /** Idade do dado em minutos. */
  staleMinutes: number | null;
  status: 'FRESH' | 'STALE' | 'NEVER_SYNCED';
}

export interface TopPlayerRow {
  /** Posicao no ranking do periodo, comecando em 1. */
  rank: number;
  playerId: string;
  gamertag: string;
  platform: Platform;
  isOwner: boolean;
  matches: number;
  kd: number;
  winRate: number;
  scorePerMinute: number;
  accuracy: number;
  /** Inclinacao do K/D nas ultimas partidas. Positivo = melhorando. */
  kdTrend: number;
}

export interface OverviewResponse {
  period: PeriodInfo;
  kpis: {
    totalMatches: KpiValue;
    avgKd: KpiValue;
    winRate: KpiValue;
    scorePerMinute: KpiValue;
  };
  resultDistribution: ResultDistributionSlice[];
  killsByWeaponCategory: WeaponCategorySlice[];
  sync: SyncStatus;
  /**
   * Ranking do periodo. Sempre inclui a linha do dono da conta, mesmo que ele
   * esteja fora do topo -- um ranking que esconde o proprio usuario obriga a
   * procurar em outra tela qual e a sua posicao.
   */
  topPlayers: TopPlayerRow[];
  ownerRank: number | null;
  /** Quantos jogadores tiveram partidas no periodo (denominador do ranking). */
  rankedPlayers: number;
}

// ---------------------------------------------------------------------------
// GET /api/matches
// ---------------------------------------------------------------------------

export interface MatchListItem {
  matchId: string;
  mode: GameMode;
  mapName: string;
  mapSize: MapSize;
  startedAt: string;
  durationSec: number;
  result: MatchResult;
  teamScore: number;
  enemyScore: number;
  kills: number;
  deaths: number;
  assists: number;
  score: number;
  kd: number;
  accuracy: number;
  scorePerMinute: number;
  /** Arma com mais kills do jogador nesta partida. */
  topWeaponName: string | null;
}

export interface ScoreboardRow {
  playerId: string;
  gamertag: string;
  platform: Platform;
  team: Team;
  isOwner: boolean;
  kills: number;
  deaths: number;
  assists: number;
  score: number;
  kd: number;
  accuracy: number;
  damageDealt: number;
}

export interface MatchWeaponBreakdown {
  weaponId: string;
  weaponName: string;
  category: WeaponCategory;
  kills: number;
  shotsFired: number;
  shotsHit: number;
  accuracy: number;
  headshots: number;
  headshotRate: number;
  timeUsedSec: number;
}

export interface MatchDetailResponse {
  matchId: string;
  mode: GameMode;
  mapName: string;
  mapSize: MapSize;
  startedAt: string;
  syncedAt: string;
  durationSec: number;
  scoreTeamA: number;
  scoreTeamB: number;
  scoreboard: ScoreboardRow[];
  /** Detalhe de armas do jogador dono da conta nesta partida. */
  ownerWeapons: MatchWeaponBreakdown[];
}

// ---------------------------------------------------------------------------
// GET /api/players
// ---------------------------------------------------------------------------

export interface PlayerListItem {
  playerId: string;
  gamertag: string;
  platform: Platform;
  isOwner: boolean;
  matches: number;
  kills: number;
  deaths: number;
  kd: number;
  winRate: number;
  accuracy: number;
  scorePerMinute: number;
  lastPlayedAt: string | null;
}

export interface ModeBreakdown {
  mode: GameMode;
  matches: number;
  wins: number;
  kd: number;
  winRate: number;
  accuracy: number;
  scorePerMinute: number;
}

export interface WeaponBreakdown {
  weaponId: string;
  weaponName: string;
  category: WeaponCategory;
  kills: number;
  matches: number;
  accuracy: number;
  headshotRate: number;
  killsPerMinute: number;
  /** Fracao das kills totais do jogador feitas com esta arma (0-100). */
  usageShare: number;
}

export interface TrendPoint {
  /** Dia no formato YYYY-MM-DD. */
  day: string;
  matches: number;
  kd: number;
  winRate: number;
  accuracy: number;
  scorePerMinute: number;
}

export interface PlayerDetailResponse {
  playerId: string;
  gamertag: string;
  platform: Platform;
  isOwner: boolean;
  memberSince: string;
  period: PeriodInfo;
  totals: {
    matches: number;
    wins: number;
    losses: number;
    draws: number;
    kills: number;
    deaths: number;
    assists: number;
    kd: number;
    kda: number;
    winRate: number;
    accuracy: number;
    headshotRate: number;
    scorePerMinute: number;
    timePlayedSec: number;
    /** Desvio padrao do K/D por partida. Menor = mais consistente. */
    consistency: number;
  };
  byMode: ModeBreakdown[];
  byWeapon: WeaponBreakdown[];
  trend: TrendPoint[];
  recentMatches: MatchListItem[];
}

// ---------------------------------------------------------------------------
// GET /api/weapons  e  GET /api/loadouts
// ---------------------------------------------------------------------------

export interface WeaponStatsRow {
  weaponId: string;
  weaponName: string;
  category: WeaponCategory;
  matches: number;
  kills: number;
  deaths: number;
  kd: number;
  accuracy: number;
  headshotRate: number;
  killsPerMinute: number;
  timeUsedSec: number;
  /** Fracao dos jogadores que usaram a arma no periodo (0-100). */
  pickRate: number;
}

export interface LoadoutRow {
  loadoutId: string;
  name: string;
  primaryWeaponName: string;
  primaryCategory: WeaponCategory;
  secondaryWeaponName: string;
  perks: string[];
  equipment: string[];
  matches: number;
  kills: number;
  deaths: number;
  kd: number;
  winRate: number;
  accuracy: number;
}

// ---------------------------------------------------------------------------
// GET /api/meta  (opcoes para os filtros das telas)
// ---------------------------------------------------------------------------

export interface MetaResponse {
  owner: { playerId: string; gamertag: string; platform: Platform };
  modes: Array<{ value: GameMode; label: string }>;
  maps: Array<{ id: string; name: string; size: MapSize }>;
  weaponCategories: Array<{ value: WeaponCategory; label: string }>;
  /** Intervalo real coberto pelos dados, para o seletor de periodo. */
  dataRange: { from: string; to: string };
}

// ---------------------------------------------------------------------------
// Parametros de consulta aceitos pelas listagens
// ---------------------------------------------------------------------------

export interface PeriodQuery {
  from?: string;
  to?: string;
  /** Atalho para "ultimos N dias". Ignorado se `from`/`to` vierem preenchidos. */
  days?: number;
}

export interface MatchesQuery extends PeriodQuery {
  page?: number;
  pageSize?: number;
  playerId?: string;
  mode?: GameMode;
  mapId?: string;
  result?: MatchResult;
  /**
   * Apenas colunas que existem no banco.
   *
   * K/D nao esta na lista de proposito: e metrica derivada, e ordenar por ela
   * exigiria coluna calculada (ou SQL cru fora do client tipado). Ordenar a
   * pagina ja carregada seria pior -- daria uma ordenacao que muda conforme a
   * pagina, que e o tipo de bug que ninguem reproduz. Se a ordenacao por K/D
   * virasse requisito, a saida seria materializa-la no read model.
   */
  sort?: 'startedAt' | 'kills' | 'deaths' | 'score';
  order?: 'asc' | 'desc';
}

export interface PlayersQuery extends PeriodQuery {
  page?: number;
  pageSize?: number;
  search?: string;
  platform?: Platform;
  sort?: 'kd' | 'winRate' | 'scorePerMinute' | 'matches' | 'accuracy';
  order?: 'asc' | 'desc';
}
