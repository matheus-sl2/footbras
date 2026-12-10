import type {
  DivisionId,
  MatchLiveState,
  Player,
  StandingRow,
  WorldState,
} from '@footbras/shared';

export function computeCompetitionGroupStandings(
  world: WorldState,
  competitionId: string,
  groupName?: string,
  liveMatches?: Record<string, MatchLiveState>,
): StandingRow[] {
  const competition = world.competitions[competitionId];
  const clubIds =
    groupName && competition?.groups?.[groupName]
      ? competition.groups[groupName]!
      : competition?.clubIds ?? [];

  const rows = new Map<string, StandingRow>();
  for (const id of clubIds) {
    const team = world.clubs[id] ?? world.nationalTeams?.[id];
    if (!team) continue;
    rows.set(id, {
      clubId: id,
      clubName: team.name,
      shortName: team.shortName,
      primaryColor: team.primaryColor,
      played: 0,
      won: 0,
      drawn: 0,
      lost: 0,
      goalsFor: 0,
      goalsAgainst: 0,
      goalDifference: 0,
      points: 0,
    });
  }

  const applyScore = (homeId: string, awayId: string, hg: number, ag: number) => {
    const home = rows.get(homeId);
    const away = rows.get(awayId);
    if (!home || !away) return;

    home.played++;
    away.played++;
    home.goalsFor += hg;
    home.goalsAgainst += ag;
    away.goalsFor += ag;
    away.goalsAgainst += hg;

    if (hg > ag) {
      home.won++;
      home.points += 3;
      away.lost++;
    } else if (ag > hg) {
      away.won++;
      away.points += 3;
      home.lost++;
    } else {
      home.drawn++;
      away.drawn++;
      home.points += 1;
      away.points += 1;
    }
  };

  for (const fixture of Object.values(world.fixtures)) {
    if (fixture.competitionId !== competitionId) continue;
    if (groupName && fixture.groupName !== groupName) continue;
    // Exclude knockout stages when computing group standings
    if (
      competition?.type !== 'LEAGUE' &&
      fixture.cupStage &&
      fixture.cupStage !== 'GRUPOS'
    ) {
      continue;
    }

    if (fixture.played) {
      applyScore(
        fixture.homeClubId,
        fixture.awayClubId,
        fixture.homeGoals,
        fixture.awayGoals,
      );
    } else if (liveMatches && liveMatches[fixture.id]) {
      const live = liveMatches[fixture.id]!;
      applyScore(
        fixture.homeClubId,
        fixture.awayClubId,
        live.homeGoals,
        live.awayGoals,
      );
    }
  }

  return Array.from(rows.values())
    .map((r) => ({
      ...r,
      goalDifference: r.goalsFor - r.goalsAgainst,
    }))
    .sort((a, b) => {
      if (b.points !== a.points) return b.points - a.points;
      if (b.won !== a.won) return b.won - a.won;
      if (b.goalDifference !== a.goalDifference) {
        return b.goalDifference - a.goalDifference;
      }
      if (b.goalsFor !== a.goalsFor) return b.goalsFor - a.goalsFor;
      return a.clubName.localeCompare(b.clubName, 'pt-BR');
    });
}

export function computeDivisionStandings(
  world: WorldState,
  division: DivisionId,
  liveMatches?: Record<string, MatchLiveState>,
): StandingRow[] {
  const compId = `serie-${division.toLowerCase()}`;
  return computeCompetitionGroupStandings(world, compId, undefined, liveMatches);
}

export interface TopScorerRow {
  playerId: string;
  playerName: string;
  position: Player['position'];
  clubId: string | null;
  clubName: string;
  clubShortName: string;
  goals: number;
  assists: number;
  strength: number;
}

function toClubIdSet(filter?: Set<string> | string[] | null): Set<string> | null {
  if (!filter) return null;
  if (filter instanceof Set) return filter.size > 0 ? filter : null;
  return filter.length > 0 ? new Set(filter) : null;
}

export function computeTopScorers(
  world: WorldState,
  limit = 15,
  clubIdsFilter?: Set<string> | string[] | null,
): TopScorerRow[] {
  const allowedClubs = toClubIdSet(clubIdsFilter);
  return Object.values(world.players)
    .filter(
      (p: Player) =>
        p.goalsSeason > 0 &&
        (!allowedClubs || (p.clubId !== null && allowedClubs.has(p.clubId))),
    )
    .sort((a, b) => {
      if (b.goalsSeason !== a.goalsSeason) return b.goalsSeason - a.goalsSeason;
      if (b.assistsSeason !== a.assistsSeason) return b.assistsSeason - a.assistsSeason;
      return b.strength - a.strength;
    })
    .slice(0, limit)
    .map((p) => {
      const club = p.clubId ? world.clubs[p.clubId] : undefined;
      return {
        playerId: p.id,
        playerName: p.name,
        position: p.position,
        clubId: p.clubId,
        clubName: club?.name ?? 'Sem clube',
        clubShortName: club?.shortName ?? '---',
        goals: p.goalsSeason,
        assists: p.assistsSeason,
        strength: p.strength,
      };
    });
}

export function computeTopAssisters(
  world: WorldState,
  limit = 15,
  clubIdsFilter?: Set<string> | string[] | null,
): TopScorerRow[] {
  const allowedClubs = toClubIdSet(clubIdsFilter);
  return Object.values(world.players)
    .filter(
      (p: Player) =>
        p.assistsSeason > 0 &&
        (!allowedClubs || (p.clubId !== null && allowedClubs.has(p.clubId))),
    )
    .sort((a, b) => {
      if (b.assistsSeason !== a.assistsSeason) return b.assistsSeason - a.assistsSeason;
      if (b.goalsSeason !== a.goalsSeason) return b.goalsSeason - a.goalsSeason;
      return b.strength - a.strength;
    })
    .slice(0, limit)
    .map((p) => {
      const club = p.clubId ? world.clubs[p.clubId] : undefined;
      return {
        playerId: p.id,
        playerName: p.name,
        position: p.position,
        clubId: p.clubId,
        clubName: club?.name ?? 'Sem clube',
        clubShortName: club?.shortName ?? '---',
        goals: p.goalsSeason,
        assists: p.assistsSeason,
        strength: p.strength,
      };
    });
}

export interface GoldenBallRow extends TopScorerRow {
  score: number;
}

export function computeGoldenBallRanking(
  world: WorldState,
  limit = 15,
  clubIdsFilter?: Set<string> | string[] | null,
): GoldenBallRow[] {
  const allowedClubs = toClubIdSet(clubIdsFilter);
  return Object.values(world.players)
    .filter(
      (p: Player) =>
        p.clubId !== null &&
        (p.goalsSeason > 0 || p.assistsSeason > 0) &&
        (!allowedClubs || allowedClubs.has(p.clubId)),
    )
    .map((p) => {
      const club = p.clubId ? world.clubs[p.clubId] : undefined;
      const divBonus = club?.division === 'A' ? 8 : club?.division === 'B' ? 3 : 0;
      const posFactor = p.position === 'ZAG' || p.position === 'LAT' ? 1.25 : 1.0;
      const score = Math.round(
        p.strength * 0.6 +
          (p.goalsSeason * 3.4 + p.assistsSeason * 2.5) * posFactor +
          divBonus,
      );
      return {
        playerId: p.id,
        playerName: p.name,
        position: p.position,
        clubId: p.clubId,
        clubName: club?.name ?? 'Sem clube',
        clubShortName: club?.shortName ?? '---',
        goals: p.goalsSeason,
        assists: p.assistsSeason,
        strength: p.strength,
        score,
      };
    })
    .sort((a, b) => {
      if (b.score !== a.score) return b.score - a.score;
      if (b.goals !== a.goals) return b.goals - a.goals;
      return b.strength - a.strength;
    })
    .slice(0, limit);
}
