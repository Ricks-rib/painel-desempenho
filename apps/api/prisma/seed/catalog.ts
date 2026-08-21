import type { MapSize, WeaponCategory } from '@cod/shared';

/**
 * Catalogo de referencia do jogo.
 *
 * Os nomes sao designacoes genericas de armas reais, nao nomes proprietarios de
 * nenhum titulo -- e um projeto de portfolio, nao um clone.
 *
 * Alem dos campos persistidos, cada arma carrega parametros usados so pelo
 * simulador (`shotsToKill`, `popularity`). Eles nao vao para o banco: sao o
 * "motor fisico" que faz os numeros gerados serem coerentes entre si. Uma
 * sniper precisa ter alta razao de headshot, baixa cadencia e poucos tiros por
 * kill; se esses numeros forem sorteados independentemente, a base fica
 * estatisticamente impossivel e qualquer analise em cima dela e ficcao.
 */
export interface SeedWeapon {
  id: string;
  name: string;
  category: WeaponCategory;
  baseAccuracy: number; // 0-1, precisao esperada de um jogador mediano
  baseHeadshotRate: number; // headshots por acerto, 0-1
  ttkMs: number;
  magazineSize: number;
  idealRangeM: number;
  /** Balas que acertam necessarias para uma kill. Deriva a contagem de tiros. */
  shotsToKill: number;
  /** Peso relativo de escolha no meta. Define quais armas dominam a base. */
  popularity: number;
}

export const WEAPONS: SeedWeapon[] = [
  // --- Fuzis de assalto: o meio-termo, dominam o uso geral ------------------
  { id: 'wpn_m4a1', name: 'M4A1', category: 'ASSAULT_RIFLE', baseAccuracy: 0.27, baseHeadshotRate: 0.19, ttkMs: 320, magazineSize: 30, idealRangeM: 42, shotsToKill: 4, popularity: 16 },
  { id: 'wpn_ak74', name: 'AK-74', category: 'ASSAULT_RIFLE', baseAccuracy: 0.24, baseHeadshotRate: 0.21, ttkMs: 300, magazineSize: 30, idealRangeM: 46, shotsToKill: 4, popularity: 13 },
  { id: 'wpn_scarh', name: 'SCAR-H', category: 'ASSAULT_RIFLE', baseAccuracy: 0.29, baseHeadshotRate: 0.22, ttkMs: 340, magazineSize: 20, idealRangeM: 52, shotsToKill: 3, popularity: 8 },
  { id: 'wpn_aug', name: 'AUG', category: 'ASSAULT_RIFLE', baseAccuracy: 0.28, baseHeadshotRate: 0.2, ttkMs: 310, magazineSize: 30, idealRangeM: 44, shotsToKill: 4, popularity: 7 },
  { id: 'wpn_fal', name: 'FN FAL', category: 'ASSAULT_RIFLE', baseAccuracy: 0.32, baseHeadshotRate: 0.24, ttkMs: 360, magazineSize: 20, idealRangeM: 55, shotsToKill: 3, popularity: 5 },
  { id: 'wpn_g36c', name: 'G36C', category: 'ASSAULT_RIFLE', baseAccuracy: 0.26, baseHeadshotRate: 0.19, ttkMs: 315, magazineSize: 30, idealRangeM: 40, shotsToKill: 4, popularity: 6 },

  // --- SMG: alta cadencia, precisao baixa, dominam mapa pequeno ------------
  { id: 'wpn_mp5', name: 'MP5', category: 'SMG', baseAccuracy: 0.22, baseHeadshotRate: 0.15, ttkMs: 270, magazineSize: 30, idealRangeM: 24, shotsToKill: 5, popularity: 15 },
  { id: 'wpn_p90', name: 'P90', category: 'SMG', baseAccuracy: 0.19, baseHeadshotRate: 0.12, ttkMs: 290, magazineSize: 50, idealRangeM: 22, shotsToKill: 6, popularity: 11 },
  { id: 'wpn_uzi', name: 'Uzi', category: 'SMG', baseAccuracy: 0.18, baseHeadshotRate: 0.13, ttkMs: 285, magazineSize: 32, idealRangeM: 20, shotsToKill: 6, popularity: 6 },
  { id: 'wpn_mp7', name: 'MP7', category: 'SMG', baseAccuracy: 0.23, baseHeadshotRate: 0.16, ttkMs: 265, magazineSize: 40, idealRangeM: 26, shotsToKill: 5, popularity: 12 },
  { id: 'wpn_vector', name: 'Vector .45', category: 'SMG', baseAccuracy: 0.17, baseHeadshotRate: 0.11, ttkMs: 250, magazineSize: 25, idealRangeM: 18, shotsToKill: 6, popularity: 7 },
  { id: 'wpn_ppsh', name: 'PPSh-41', category: 'SMG', baseAccuracy: 0.16, baseHeadshotRate: 0.12, ttkMs: 275, magazineSize: 71, idealRangeM: 21, shotsToKill: 6, popularity: 5 },

  // --- LMG: supressao, muitos tiros, precisao mediana ---------------------
  { id: 'wpn_m249', name: 'M249 SAW', category: 'LMG', baseAccuracy: 0.2, baseHeadshotRate: 0.14, ttkMs: 330, magazineSize: 100, idealRangeM: 48, shotsToKill: 5, popularity: 5 },
  { id: 'wpn_pkm', name: 'PKM', category: 'LMG', baseAccuracy: 0.21, baseHeadshotRate: 0.16, ttkMs: 310, magazineSize: 100, idealRangeM: 54, shotsToKill: 4, popularity: 4 },
  { id: 'wpn_mg42', name: 'MG42', category: 'LMG', baseAccuracy: 0.17, baseHeadshotRate: 0.13, ttkMs: 260, magazineSize: 125, idealRangeM: 44, shotsToKill: 5, popularity: 4 },
  { id: 'wpn_rpd', name: 'RPD', category: 'LMG', baseAccuracy: 0.22, baseHeadshotRate: 0.15, ttkMs: 320, magazineSize: 75, idealRangeM: 50, shotsToKill: 4, popularity: 3 },

  // --- Sniper: poucos tiros, alta letalidade, precisao alta por design -----
  { id: 'wpn_barrett', name: 'Barrett M82', category: 'SNIPER', baseAccuracy: 0.41, baseHeadshotRate: 0.34, ttkMs: 180, magazineSize: 10, idealRangeM: 92, shotsToKill: 1, popularity: 6 },
  { id: 'wpn_awm', name: 'AWM', category: 'SNIPER', baseAccuracy: 0.45, baseHeadshotRate: 0.38, ttkMs: 170, magazineSize: 5, idealRangeM: 98, shotsToKill: 1, popularity: 7 },
  { id: 'wpn_svd', name: 'Dragunov SVD', category: 'SNIPER', baseAccuracy: 0.38, baseHeadshotRate: 0.31, ttkMs: 210, magazineSize: 10, idealRangeM: 86, shotsToKill: 2, popularity: 4 },

  // --- Rifles taticos ------------------------------------------------------
  { id: 'wpn_sks', name: 'SKS', category: 'MARKSMAN', baseAccuracy: 0.34, baseHeadshotRate: 0.27, ttkMs: 250, magazineSize: 20, idealRangeM: 68, shotsToKill: 2, popularity: 4 },
  { id: 'wpn_m14', name: 'M14 EBR', category: 'MARKSMAN', baseAccuracy: 0.36, baseHeadshotRate: 0.29, ttkMs: 240, magazineSize: 20, idealRangeM: 72, shotsToKill: 2, popularity: 5 },
  { id: 'wpn_kar98', name: 'Kar98k', category: 'MARKSMAN', baseAccuracy: 0.4, baseHeadshotRate: 0.33, ttkMs: 200, magazineSize: 5, idealRangeM: 80, shotsToKill: 1, popularity: 4 },

  // --- Escopetas: letais de perto, inuteis longe --------------------------
  { id: 'wpn_m1014', name: 'M1014', category: 'SHOTGUN', baseAccuracy: 0.31, baseHeadshotRate: 0.09, ttkMs: 220, magazineSize: 8, idealRangeM: 9, shotsToKill: 2, popularity: 3 },
  { id: 'wpn_model680', name: 'Model 680', category: 'SHOTGUN', baseAccuracy: 0.34, baseHeadshotRate: 0.08, ttkMs: 200, magazineSize: 6, idealRangeM: 8, shotsToKill: 1, popularity: 3 },
  { id: 'wpn_ksg', name: 'KSG-12', category: 'SHOTGUN', baseAccuracy: 0.29, baseHeadshotRate: 0.1, ttkMs: 230, magazineSize: 14, idealRangeM: 11, shotsToKill: 2, popularity: 2 },

  // --- Pistolas: quase sempre secundaria ----------------------------------
  { id: 'wpn_m1911', name: 'M1911', category: 'PISTOL', baseAccuracy: 0.3, baseHeadshotRate: 0.18, ttkMs: 340, magazineSize: 8, idealRangeM: 18, shotsToKill: 3, popularity: 4 },
  { id: 'wpn_glock18', name: 'Glock 18', category: 'PISTOL', baseAccuracy: 0.24, baseHeadshotRate: 0.14, ttkMs: 300, magazineSize: 18, idealRangeM: 15, shotsToKill: 4, popularity: 5 },
  { id: 'wpn_deagle', name: 'Desert Eagle', category: 'PISTOL', baseAccuracy: 0.33, baseHeadshotRate: 0.26, ttkMs: 260, magazineSize: 7, idealRangeM: 24, shotsToKill: 2, popularity: 3 },
];

export const WEAPONS_BY_ID = new Map(WEAPONS.map((weapon) => [weapon.id, weapon]));

export function weaponsByCategory(category: WeaponCategory): SeedWeapon[] {
  return WEAPONS.filter((weapon) => weapon.category === category);
}

/**
 * Popularidade agregada de cada categoria.
 *
 * Existe para corrigir um vies sutil: sortear a categoria de forma
 * aproximadamente uniforme e so depois aplicar `popularity` dentro dela faz a
 * popularidade nunca atravessar categorias. Como MARKSMAN tem 3 armas e
 * ASSAULT_RIFLE tem 6, cada rifle tatico ficava com o dobro da fatia
 * individual de cada fuzil -- e o meta da base saia com o SKS liderando as
 * kills e o M4A1 em decimo quarto, que qualquer pessoa que conhece o genero
 * identifica como dado falso na primeira olhada.
 *
 * Somando a popularidade das armas da categoria, a escolha passa a refletir o
 * peso real da classe no meta, e `popularity` continua desempatando dentro
 * dela.
 */
export const CATEGORY_POPULARITY: Record<WeaponCategory, number> = WEAPONS.reduce(
  (totals, weapon) => {
    totals[weapon.category] += weapon.popularity;
    return totals;
  },
  {
    ASSAULT_RIFLE: 0, SMG: 0, LMG: 0, SNIPER: 0, MARKSMAN: 0, SHOTGUN: 0, PISTOL: 0,
  } as Record<WeaponCategory, number>,
);

// ---------------------------------------------------------------------------
// Mapas
// ---------------------------------------------------------------------------

export interface SeedMap {
  id: string;
  name: string;
  size: MapSize;
}

export const MAPS: SeedMap[] = [
  { id: 'map_shipyard', name: 'Shipyard', size: 'SMALL' },
  { id: 'map_backlot', name: 'Backlot', size: 'MEDIUM' },
  { id: 'map_crossfire', name: 'Crossfire', size: 'LARGE' },
  { id: 'map_terminal', name: 'Terminal', size: 'MEDIUM' },
  { id: 'map_rust', name: 'Rust', size: 'SMALL' },
  { id: 'map_highrise', name: 'Highrise', size: 'LARGE' },
  { id: 'map_favela', name: 'Favela', size: 'MEDIUM' },
  { id: 'map_nuketown', name: 'Nuketown', size: 'SMALL' },
  { id: 'map_estate', name: 'Estate', size: 'LARGE' },
  { id: 'map_scrapyard', name: 'Scrapyard', size: 'MEDIUM' },
  { id: 'map_karachi', name: 'Karachi', size: 'MEDIUM' },
  { id: 'map_derail', name: 'Derail', size: 'LARGE' },
  { id: 'map_dome', name: 'Dome', size: 'SMALL' },
  { id: 'map_seatown', name: 'Seatown', size: 'MEDIUM' },
];

export const MAPS_BY_ID = new Map(MAPS.map((map) => [map.id, map]));

/**
 * Afinidade entre categoria de arma e tamanho de mapa.
 * Multiplica o desempenho: sniper em mapa pequeno rende menos, SMG em mapa
 * grande tambem. E o que faz "sua sniper vai mal em Nuketown" ser um fato
 * derivavel da base, e nao ruido.
 */
export const CATEGORY_MAP_AFFINITY: Record<WeaponCategory, Record<MapSize, number>> = {
  ASSAULT_RIFLE: { SMALL: 0.95, MEDIUM: 1.05, LARGE: 1.0 },
  SMG: { SMALL: 1.18, MEDIUM: 1.0, LARGE: 0.78 },
  LMG: { SMALL: 0.82, MEDIUM: 0.98, LARGE: 1.12 },
  SNIPER: { SMALL: 0.62, MEDIUM: 0.95, LARGE: 1.28 },
  MARKSMAN: { SMALL: 0.78, MEDIUM: 1.02, LARGE: 1.18 },
  SHOTGUN: { SMALL: 1.3, MEDIUM: 0.88, LARGE: 0.55 },
  PISTOL: { SMALL: 1.05, MEDIUM: 0.9, LARGE: 0.7 },
};

// ---------------------------------------------------------------------------
// Perks e equipamentos (compoem o loadout)
// ---------------------------------------------------------------------------

export const PERKS = [
  'Double Time',
  'Scavenger',
  'Ghost',
  'Quick Fix',
  'Overkill',
  'Battle Hardened',
  'Cold-Blooded',
  'Tracker',
  'Amped',
  'Hardline',
  'High Alert',
  'Restock',
] as const;

export const EQUIPMENT = [
  'Granada de Fragmentacao',
  'Semtex',
  'Granada de Fumaca',
  'Flashbang',
  'Stun',
  'Claymore',
  'Mina de Proximidade',
  'Granada de Atordoamento',
  'C4',
  'Drone Trophy',
] as const;

// ---------------------------------------------------------------------------
// Nomes de jogadores
// ---------------------------------------------------------------------------

export const GAMERTAG_PREFIXES = [
  'Ghost', 'Reaper', 'Viper', 'Nomad', 'Havoc', 'Talon', 'Recon', 'Sierra',
  'Falcon', 'Onyx', 'Rogue', 'Delta', 'Krypto', 'Wraith', 'Bravo', 'Cipher',
  'Nova', 'Titan', 'Echo', 'Zulu', 'Frost', 'Ember', 'Raven', 'Storm',
] as const;

export const GAMERTAG_SUFFIXES = [
  'BR', 'X', 'TTV', 'Prime', '77', 'Zero', 'HD', 'Ops', 'One', 'Mk2',
  'GG', 'Pro', '99', 'Ace', 'V2', 'Live',
] as const;

export const COUNTRIES = ['BR', 'BR', 'BR', 'US', 'PT', 'AR', 'MX', 'CA', 'ES', 'UK'] as const;
