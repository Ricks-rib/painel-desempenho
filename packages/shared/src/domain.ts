/**
 * Vocabulario de dominio.
 *
 * Cada conjunto e declarado como tupla `as const` e o tipo e derivado dela.
 * Motivo: SQLite nao suporta ENUM nativo (e portanto o Prisma tambem nao, com
 * esse provider). A alternativa seria guardar texto livre e torcer. Aqui a
 * coluna e String no banco, mas a lista canonica vive em um unico lugar e e
 * validada na borda da API com Zod -- o banco aceita qualquer texto, o sistema
 * nao. Trocando para Postgres, estas listas viram enums nativos sem mudar o
 * codigo que as consome.
 */

// ---------------------------------------------------------------------------
// Plataforma
// ---------------------------------------------------------------------------

export const PLATFORMS = ['PC', 'PLAYSTATION', 'XBOX'] as const;
export type Platform = (typeof PLATFORMS)[number];

export const PLATFORM_LABELS: Record<Platform, string> = {
  PC: 'PC',
  PLAYSTATION: 'PlayStation',
  XBOX: 'Xbox',
};

// ---------------------------------------------------------------------------
// Modos de jogo
// ---------------------------------------------------------------------------

export const GAME_MODES = [
  'TEAM_DEATHMATCH',
  'DOMINATION',
  'SEARCH_AND_DESTROY',
  'HARDPOINT',
  'KILL_CONFIRMED',
  'CONTROL',
] as const;
export type GameMode = (typeof GAME_MODES)[number];

export const GAME_MODE_LABELS: Record<GameMode, string> = {
  TEAM_DEATHMATCH: 'Team Deathmatch',
  DOMINATION: 'Domination',
  SEARCH_AND_DESTROY: 'Search & Destroy',
  HARDPOINT: 'Hardpoint',
  KILL_CONFIRMED: 'Kill Confirmed',
  CONTROL: 'Control',
};

/**
 * Modos de vida unica (sem respawn). Muda radicalmente a leitura das metricas:
 * um K/D de 1.2 em Search & Destroy nao significa o mesmo que em TDM, porque o
 * numero de mortes possiveis por partida e limitado. O motor de recomendacao
 * compara jogador consigo mesmo dentro do modo, nunca entre modos.
 */
export const SINGLE_LIFE_MODES: readonly GameMode[] = ['SEARCH_AND_DESTROY'];

// ---------------------------------------------------------------------------
// Armas
// ---------------------------------------------------------------------------

export const WEAPON_CATEGORIES = [
  'ASSAULT_RIFLE',
  'SMG',
  'LMG',
  'SNIPER',
  'MARKSMAN',
  'SHOTGUN',
  'PISTOL',
] as const;
export type WeaponCategory = (typeof WEAPON_CATEGORIES)[number];

export const WEAPON_CATEGORY_LABELS: Record<WeaponCategory, string> = {
  ASSAULT_RIFLE: 'Fuzil de Assalto',
  SMG: 'Submetralhadora',
  LMG: 'Metralhadora',
  SNIPER: 'Sniper',
  MARKSMAN: 'Rifle Tatico',
  SHOTGUN: 'Escopeta',
  PISTOL: 'Pistola',
};

// ---------------------------------------------------------------------------
// Mapas
// ---------------------------------------------------------------------------

export const MAP_SIZES = ['SMALL', 'MEDIUM', 'LARGE'] as const;
export type MapSize = (typeof MAP_SIZES)[number];

export const MAP_SIZE_LABELS: Record<MapSize, string> = {
  SMALL: 'Pequeno',
  MEDIUM: 'Medio',
  LARGE: 'Grande',
};

// ---------------------------------------------------------------------------
// Resultado
// ---------------------------------------------------------------------------

export const MATCH_RESULTS = ['WIN', 'LOSS', 'DRAW'] as const;
export type MatchResult = (typeof MATCH_RESULTS)[number];

export const MATCH_RESULT_LABELS: Record<MatchResult, string> = {
  WIN: 'Vitoria',
  LOSS: 'Derrota',
  DRAW: 'Empate',
};

export const TEAMS = ['A', 'B'] as const;
export type Team = (typeof TEAMS)[number];

// ---------------------------------------------------------------------------
// Helpers de guarda
// ---------------------------------------------------------------------------

export function isGameMode(value: string): value is GameMode {
  return (GAME_MODES as readonly string[]).includes(value);
}

export function isWeaponCategory(value: string): value is WeaponCategory {
  return (WEAPON_CATEGORIES as readonly string[]).includes(value);
}

export function isMatchResult(value: string): value is MatchResult {
  return (MATCH_RESULTS as readonly string[]).includes(value);
}
