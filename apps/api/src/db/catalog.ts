import type { MapSize, WeaponCategory } from '@cod/shared';
import { isWeaponCategory } from '@cod/shared';
import { prisma } from './client.js';

/**
 * Cache do catalogo (armas e mapas).
 *
 * Armas e mapas sao dados de referencia: dezenas de linhas que mudam quando o
 * jogo recebe conteudo novo, nao a cada requisicao. Fazer join com essas
 * tabelas em toda agregacao e trabalho repetido para sempre obter a mesma
 * resposta. Carrega-se uma vez e resolve-se em memoria.
 *
 * Isto tambem e o que permite agrupar por categoria de arma sem join: o read
 * model guarda `weaponId`, e a categoria vem daqui.
 *
 * Em producao com varias instancias, este cache viveria no Redis com TTL, ou
 * seria invalidado por evento de atualizacao de catalogo. Em processo unico,
 * memoria basta.
 */

export interface WeaponRef {
  id: string;
  name: string;
  category: WeaponCategory;
  baseAccuracy: number;
  baseHeadshotRate: number;
  ttkMs: number;
  magazineSize: number;
  idealRangeM: number;
}

export interface MapRef {
  id: string;
  name: string;
  size: MapSize;
}

interface Catalog {
  weapons: Map<string, WeaponRef>;
  maps: Map<string, MapRef>;
}

let loaded: Catalog | null = null;
let loading: Promise<Catalog> | null = null;

export async function getCatalog(): Promise<Catalog> {
  if (loaded) return loaded;
  // Sem esta guarda, N requisicoes simultaneas no boot disparariam N cargas.
  loading ??= load();
  loaded = await loading;
  loading = null;
  return loaded;
}

async function load(): Promise<Catalog> {
  const [weapons, maps] = await Promise.all([
    prisma.weapon.findMany({ orderBy: { name: 'asc' } }),
    prisma.gameMap.findMany({ orderBy: { name: 'asc' } }),
  ]);

  return {
    weapons: new Map(
      weapons.map((weapon) => [
        weapon.id,
        {
          id: weapon.id,
          name: weapon.name,
          // O banco guarda String (SQLite nao tem enum). A conversao para o
          // tipo do dominio acontece aqui, uma unica vez, e falha alto se
          // alguem gravar lixo.
          category: isWeaponCategory(weapon.category)
            ? weapon.category
            : (() => {
                throw new Error(`Categoria invalida na arma ${weapon.id}: ${weapon.category}`);
              })(),
          baseAccuracy: weapon.baseAccuracy,
          baseHeadshotRate: weapon.baseHeadshotRate,
          ttkMs: weapon.ttkMs,
          magazineSize: weapon.magazineSize,
          idealRangeM: weapon.idealRangeM,
        } satisfies WeaponRef,
      ]),
    ),
    maps: new Map(
      maps.map((map) => [
        map.id,
        { id: map.id, name: map.name, size: map.size as MapSize } satisfies MapRef,
      ]),
    ),
  };
}

/** Invalida o cache. Chamado apos reseed em desenvolvimento. */
export function clearCatalogCache(): void {
  loaded = null;
  loading = null;
}

export async function getWeapon(id: string): Promise<WeaponRef | undefined> {
  return (await getCatalog()).weapons.get(id);
}

export async function listWeapons(): Promise<WeaponRef[]> {
  return [...(await getCatalog()).weapons.values()];
}

export async function listMaps(): Promise<MapRef[]> {
  return [...(await getCatalog()).maps.values()];
}
