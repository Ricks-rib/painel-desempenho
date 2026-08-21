import type { GameMode, Platform, WeaponCategory } from '@cod/shared';
import { GAME_MODES, WEAPON_CATEGORIES } from '@cod/shared';
import {
  CATEGORY_POPULARITY,
  COUNTRIES,
  EQUIPMENT,
  GAMERTAG_PREFIXES,
  GAMERTAG_SUFFIXES,
  PERKS,
  WEAPONS,
  weaponsByCategory,
  type SeedWeapon,
} from './catalog.js';
import { clamp, type Rng } from './rng.js';

export interface SeedLoadout {
  id: string;
  name: string;
  primaryWeaponId: string;
  secondaryWeaponId: string;
  perks: string[];
  equipment: string[];
  /**
   * Multiplicador de desempenho proprio do loadout. Combinacao boa rende mais
   * que a soma das partes; combinacao ruim rende menos. E isso que o motor de
   * recomendacao detecta ao sugerir "considere trocar essa combinacao".
   */
  synergy: number;
}

export interface SeedPlayer {
  id: string;
  gamertag: string;
  platform: Platform;
  country: string;
  isOwner: boolean;
  createdAt: Date;

  /** Multiplicador geral de volume de kills. */
  skill: number;
  /** Multiplicador de precisao sobre a linha de base da arma. */
  aim: number;
  /** Sobe kills e mortes junto: jogador agressivo morre mais. */
  aggression: number;
  /** Contribuicao em modo objetivo (captura, plant, defesa de ponto). */
  objective: number;
  /** Desvio padrao da forma por partida. Alto = jogador irregular. */
  volatility: number;
  /** Peso relativo de aparecer numa partida. */
  activity: number;

  categoryAffinity: Record<WeaponCategory, number>;
  modeAffinity: Record<GameMode, number>;
  /**
   * Deriva de desempenho por dia, por modo. Modela jogador que esta piorando
   * ou melhorando num modo especifico ao longo do tempo -- o sinal que a
   * analise de tendencia procura.
   */
  modeDrift: Partial<Record<GameMode, number>>;

  loadouts: SeedLoadout[];
}

/**
 * O jogador dono da conta.
 *
 * Login real esta fora de escopo, mas o sistema inteiro e construido em cima
 * da nocao de "de quem e este dado" -- e o backend, nao o LLM, que resolve
 * isso mais tarde nas ferramentas do assistente.
 *
 * Os tres desvios abaixo sao PLANTADOS DE PROPOSITO. Sem eles, um motor de
 * recomendacao honesto nao teria nada verdadeiro para dizer, e a demo cairia
 * na tentacao de inventar conselho generico. Aqui as recomendacoes serao
 * consequencia de fatos que existem na base:
 *
 *   1. Precisao com SNIPER/MARKSMAN bem abaixo do proprio patamar do jogador.
 *   2. Queda sustentada de K/D em Search & Destroy ao longo do periodo.
 *   3. Um loadout ("Fantasma Silencioso") com sinergia ruim.
 */
export function buildOwner(rng: Rng, gamertag: string, days: number): SeedPlayer {
  const categoryAffinity = baseCategoryAffinity(rng, 1.0);
  // Sinal 1: mira ruim com armas de precisao, boa com o resto.
  categoryAffinity.SNIPER = 0.68;
  categoryAffinity.MARKSMAN = 0.74;
  categoryAffinity.ASSAULT_RIFLE = 1.14;
  categoryAffinity.SMG = 1.09;

  const modeAffinity = baseModeAffinity(rng);
  modeAffinity.SEARCH_AND_DESTROY = 1.02;
  modeAffinity.TEAM_DEATHMATCH = 1.12;
  modeAffinity.DOMINATION = 1.06;

  const owner: SeedPlayer = {
    id: 'ply_owner',
    gamertag,
    platform: 'PC',
    country: 'BR',
    isOwner: true,
    createdAt: daysAgo(days + 240),

    // Acima da media da base, mas nao dominante. O ponto do projeto e um
    // jogador competente com pontos cegos especificos -- e nao um jogador ruim
    // em tudo, que tornaria toda recomendacao obvia e o ranking inutil.
    skill: 1.44,
    aim: 1.12,
    aggression: 0.98,
    objective: 1.05,
    volatility: 0.16,
    activity: 1, // ignorado: o dono entra por cota fixa, nao por sorteio

    categoryAffinity,
    modeAffinity,
    // Sinal 2: -0,9% de desempenho por dia em S&D. Ao longo de 90 dias vira
    // uma queda visivel de K/D, mas so nesse modo -- e a analise de tendencia
    // precisa isolar o modo para enxergar.
    modeDrift: { SEARCH_AND_DESTROY: -0.009 },

    loadouts: [],
  };

  owner.loadouts = buildOwnerLoadouts(rng, owner.id);
  return owner;
}

function buildOwnerLoadouts(rng: Rng, playerId: string): SeedLoadout[] {
  const pick = (id: string): SeedWeapon => {
    const weapon = WEAPONS.find((w) => w.id === id);
    if (!weapon) throw new Error(`Arma inexistente no catalogo: ${id}`);
    return weapon;
  };

  return [
    {
      id: `ldt_${playerId}_1`,
      name: 'Assalto Padrao',
      primaryWeaponId: pick('wpn_m4a1').id,
      secondaryWeaponId: pick('wpn_m1911').id,
      perks: ['Double Time', 'Ghost', 'Amped'],
      equipment: ['Semtex', 'Flashbang'],
      synergy: 1.12,
    },
    {
      id: `ldt_${playerId}_2`,
      name: 'Invasao Rapida',
      primaryWeaponId: pick('wpn_mp7').id,
      secondaryWeaponId: pick('wpn_glock18').id,
      perks: ['Double Time', 'Quick Fix', 'High Alert'],
      equipment: ['Granada de Fumaca', 'Stun'],
      synergy: 1.08,
    },
    {
      // Sinal 3: sinergia ruim. Sniper pesada + perk de mobilidade + o jogador
      // ja tem afinidade baixa com sniper. Combinacao coerentemente ruim.
      id: `ldt_${playerId}_3`,
      name: 'Fantasma Silencioso',
      primaryWeaponId: pick('wpn_barrett').id,
      secondaryWeaponId: pick('wpn_deagle').id,
      perks: ['Cold-Blooded', 'Scavenger', 'Restock'],
      equipment: ['Claymore', 'Granada de Fumaca'],
      synergy: 0.79,
    },
    {
      id: `ldt_${playerId}_4`,
      name: 'Suporte de Ponto',
      primaryWeaponId: pick('wpn_pkm').id,
      secondaryWeaponId: pick('wpn_m1911').id,
      perks: ['Scavenger', 'Battle Hardened', 'Restock'],
      equipment: ['Mina de Proximidade', 'Flashbang'],
      synergy: 1.03,
    },
  ];
}

/** Gera os demais jogadores da base. */
export function buildPlayers(rng: Rng, count: number, days: number): SeedPlayer[] {
  const players: SeedPlayer[] = [];
  const usedTags = new Set<string>();

  for (let i = 0; i < count; i += 1) {
    const gamertag = uniqueGamertag(rng, usedTags);
    const id = `ply_${String(i + 1).padStart(3, '0')}`;

    /**
     * Habilidade em sino centrado em 1: a maioria mediana, poucos muito bons e
     * poucos muito ruins. Uma base onde todo mundo e bom nao tem ranking util.
     */
    const skill = rng.normalClamped(1.0, 0.2, 0.55, 1.55);

    const player: SeedPlayer = {
      id,
      gamertag,
      platform: rng.weighted<Platform>(['PC', 'PLAYSTATION', 'XBOX'], [50, 32, 18]),
      country: rng.pick(COUNTRIES),
      isOwner: false,
      createdAt: daysAgo(days + rng.int(30, 600)),

      skill,
      // Mira correlaciona com habilidade, mas nao e a mesma coisa: existe
      // jogador que mira bem e se posiciona mal.
      aim: clamp(rng.normal(skill, 0.13), 0.68, 1.4),
      aggression: rng.normalClamped(1.0, 0.14, 0.72, 1.32),
      objective: rng.normalClamped(1.0, 0.16, 0.65, 1.35),
      volatility: rng.float(0.09, 0.26),
      activity: rng.float(0.35, 1.6),

      categoryAffinity: baseCategoryAffinity(rng, skill),
      modeAffinity: baseModeAffinity(rng),
      modeDrift: {},

      loadouts: [],
    };

    // Uma fracao da base esta em evolucao ou em queda -- ranking com todo
    // mundo estavel nao exercita a coluna de tendencia.
    if (rng.chance(0.3)) {
      const mode = rng.pick(GAME_MODES);
      player.modeDrift[mode] = rng.float(-0.006, 0.006);
    }

    player.loadouts = buildLoadouts(rng, player);
    players.push(player);
  }

  return players;
}

function buildLoadouts(rng: Rng, player: SeedPlayer): SeedLoadout[] {
  const count = rng.int(2, 4);
  const loadouts: SeedLoadout[] = [];

  /**
   * Peso de escolha de uma classe: popularidade da classe no meta x afinidade
   * do jogador com ela. Os dois fatores importam -- so o meta produziria todos
   * os jogadores iguais, e so a afinidade produziria um meta plano em que
   * escopeta e fuzil aparecem na mesma proporcao.
   *
   * Pistola como arma primaria e penalizada a parte: e uma escolha rara no
   * jogo, independentemente de quem seja bom com ela.
   */
  const categoryWeight = (category: WeaponCategory, exponent: number): number =>
    CATEGORY_POPULARITY[category] *
    player.categoryAffinity[category] ** exponent *
    (category === 'PISTOL' ? 0.05 : 1);

  // Cada jogador tem uma classe preferida; e o que produz variacao individual
  // dentro de um meta coerente.
  const favorite = rng.weighted<WeaponCategory>(
    [...WEAPON_CATEGORIES],
    WEAPON_CATEGORIES.map((category) => categoryWeight(category, 3)),
  );

  for (let i = 0; i < count; i += 1) {
    const category =
      i === 0
        ? favorite
        : rng.weighted<WeaponCategory>(
            [...WEAPON_CATEGORIES],
            WEAPON_CATEGORIES.map((c) => categoryWeight(c, 2)),
          );

    const pool = weaponsByCategory(category);
    const primary = rng.weighted(pool, pool.map((weapon) => weapon.popularity));

    // A secundaria e sempre uma pistola -- exceto quando a propria primaria e
    // pistola, caso em que precisa ser outra. Levar a mesma arma nos dois
    // slots nao existe no jogo, e no banco violaria a unicidade de
    // (participante, arma) em match_weapon_usages.
    const pistols = weaponsByCategory('PISTOL').filter((weapon) => weapon.id !== primary.id);
    const secondary = rng.weighted(pistols, pistols.map((weapon) => weapon.popularity));

    loadouts.push({
      id: `ldt_${player.id}_${i + 1}`,
      name: loadoutName(rng, category, i),
      primaryWeaponId: primary.id,
      secondaryWeaponId: secondary.id,
      perks: rng.sample([...PERKS], 3),
      equipment: rng.sample([...EQUIPMENT], 2),
      synergy: rng.normalClamped(1.0, 0.11, 0.75, 1.2),
    });
  }

  return loadouts;
}

const LOADOUT_NAMES: Record<WeaponCategory, string[]> = {
  ASSAULT_RIFLE: ['Assalto Padrao', 'Linha de Frente', 'Patrulha'],
  SMG: ['Invasao Rapida', 'Corredor', 'Blitz'],
  LMG: ['Suporte de Ponto', 'Supressao', 'Muralha'],
  SNIPER: ['Torre de Vigia', 'Fantasma Silencioso', 'Longa Distancia'],
  MARKSMAN: ['Tiro Certeiro', 'Meia Distancia', 'Batedor'],
  SHOTGUN: ['Limpeza de Sala', 'Curto Alcance', 'Arrombador'],
  PISTOL: ['Leve', 'Ultimo Recurso', 'Sidearm'],
};

function loadoutName(rng: Rng, category: WeaponCategory, index: number): string {
  const options = LOADOUT_NAMES[category];
  return `${options[index % options.length] ?? 'Classe'} ${index + 1}`;
}

function baseCategoryAffinity(rng: Rng, skill: number): Record<WeaponCategory, number> {
  const affinity = {} as Record<WeaponCategory, number>;
  for (const category of WEAPON_CATEGORIES) {
    affinity[category] = clamp(rng.normal(skill * 0.96, 0.17), 0.55, 1.45);
  }
  return affinity;
}

function baseModeAffinity(rng: Rng): Record<GameMode, number> {
  const affinity = {} as Record<GameMode, number>;
  for (const mode of GAME_MODES) {
    affinity[mode] = rng.normalClamped(1.0, 0.12, 0.7, 1.3);
  }
  return affinity;
}

function uniqueGamertag(rng: Rng, used: Set<string>): string {
  for (let attempt = 0; attempt < 200; attempt += 1) {
    const prefix = rng.pick(GAMERTAG_PREFIXES);
    const suffix = rng.chance(0.65) ? `_${rng.pick(GAMERTAG_SUFFIXES)}` : '';
    const tag = `${prefix}${suffix}`;
    if (!used.has(tag)) {
      used.add(tag);
      return tag;
    }
  }
  // Fallback deterministico caso o espaco de nomes sature.
  let index = used.size;
  let tag = `Operador_${index}`;
  while (used.has(tag)) {
    index += 1;
    tag = `Operador_${index}`;
  }
  used.add(tag);
  return tag;
}

function daysAgo(days: number): Date {
  return new Date(Date.now() - days * 24 * 60 * 60 * 1000);
}
