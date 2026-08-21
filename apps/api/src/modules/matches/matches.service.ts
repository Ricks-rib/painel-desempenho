import {
  accuracy,
  headshotRate,
  killDeathRatio,
  scorePerMinute,
  type GameMode,
  type MapSize,
  type MatchDetailResponse,
  type MatchListItem,
  type MatchResult,
  type MatchWeaponBreakdown,
  type Paginated,
  type Platform,
  type ScoreboardRow,
  type Team,
} from '@cod/shared';
import { getCatalog } from '../../db/catalog.js';
import { AppError } from '../../http/errors.js';
import { findMatchDetail, listParticipations, type MatchListFilters } from './matches.repo.js';

export async function listMatches(filters: MatchListFilters): Promise<Paginated<MatchListItem>> {
  const [{ total, rows }, catalog] = await Promise.all([
    listParticipations(filters),
    getCatalog(),
  ]);

  const items: MatchListItem[] = rows.map((row) => {
    const map = catalog.maps.get(row.match.mapId);
    const topWeaponId = row.weaponUsages[0]?.weaponId;

    // O placar do time do jogador depende do lado em que ele estava. Sem esta
    // inversao, metade das partidas apareceria com o placar trocado -- erro
    // que nao quebra nada e passa despercebido ate alguem conferir.
    const isTeamA = row.team === 'A';

    return {
      matchId: row.match.id,
      mode: row.match.mode as GameMode,
      mapName: map?.name ?? 'Mapa desconhecido',
      mapSize: (map?.size ?? 'MEDIUM') as MapSize,
      startedAt: row.match.startedAt.toISOString(),
      durationSec: row.match.durationSec,
      result: row.result as MatchResult,
      teamScore: isTeamA ? row.match.scoreTeamA : row.match.scoreTeamB,
      enemyScore: isTeamA ? row.match.scoreTeamB : row.match.scoreTeamA,
      kills: row.kills,
      deaths: row.deaths,
      assists: row.assists,
      score: row.score,
      kd: killDeathRatio(row.kills, row.deaths),
      accuracy: accuracy(row.shotsHit, row.shotsFired),
      scorePerMinute: scorePerMinute(row.score, row.timePlayedSec),
      topWeaponName: topWeaponId ? (catalog.weapons.get(topWeaponId)?.name ?? null) : null,
    };
  });

  return {
    items,
    page: filters.page,
    pageSize: filters.pageSize,
    total,
    totalPages: Math.max(1, Math.ceil(total / filters.pageSize)),
  };
}

export async function getMatch(matchId: string, ownerId: string): Promise<MatchDetailResponse> {
  const [match, catalog] = await Promise.all([findMatchDetail(matchId), getCatalog()]);

  if (!match) throw AppError.notFound('Partida', matchId);

  const map = catalog.maps.get(match.mapId);

  const scoreboard: ScoreboardRow[] = match.participants.map((participant) => ({
    playerId: participant.playerId,
    gamertag: participant.player.gamertag,
    platform: participant.player.platform as Platform,
    team: participant.team as Team,
    isOwner: participant.player.isOwner,
    kills: participant.kills,
    deaths: participant.deaths,
    assists: participant.assists,
    score: participant.score,
    kd: killDeathRatio(participant.kills, participant.deaths),
    accuracy: accuracy(participant.shotsHit, participant.shotsFired),
    damageDealt: participant.damageDealt,
  }));

  const ownerParticipant = match.participants.find(
    (participant) => participant.playerId === ownerId,
  );

  const ownerWeapons: MatchWeaponBreakdown[] = (ownerParticipant?.weaponUsages ?? []).map(
    (usage) => {
      const weapon = catalog.weapons.get(usage.weaponId);
      return {
        weaponId: usage.weaponId,
        weaponName: weapon?.name ?? 'Arma desconhecida',
        category: weapon?.category ?? 'ASSAULT_RIFLE',
        kills: usage.kills,
        shotsFired: usage.shotsFired,
        shotsHit: usage.shotsHit,
        accuracy: accuracy(usage.shotsHit, usage.shotsFired),
        headshots: usage.headshots,
        headshotRate: headshotRate(usage.headshots, usage.shotsHit),
        timeUsedSec: usage.timeUsedSec,
      };
    },
  );

  return {
    matchId: match.id,
    mode: match.mode as GameMode,
    mapName: map?.name ?? 'Mapa desconhecido',
    mapSize: (map?.size ?? 'MEDIUM') as MapSize,
    startedAt: match.startedAt.toISOString(),
    syncedAt: match.syncedAt.toISOString(),
    durationSec: match.durationSec,
    scoreTeamA: match.scoreTeamA,
    scoreTeamB: match.scoreTeamB,
    scoreboard,
    ownerWeapons,
  };
}
