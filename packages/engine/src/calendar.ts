import type {
  Club,
  Competition,
  CupStage,
  DivisionId,
  Fixture,
  WorldState,
} from '@footbras/shared';
import type { Rng } from './rng.js';

export const CUP_STAGE_ORDER: CupStage[] = [
  'FASE_1',
  'FASE_2',
  'OITAVAS',
  'QUARTAS',
  'SEMIFINAL',
  'FINAL',
];

export const CUP_STAGE_LABELS: Record<CupStage, string> = {
  FASE_1: '1ª Fase',
  FASE_2: '2ª Fase',
  OITAVAS: 'Oitavas de Final',
  QUARTAS: 'Quartas de Final',
  SEMIFINAL: 'Semifinal',
  FINAL: 'Final',
};

/**
 * Generates double round-robin pairings using circle method.
 */
export function generateDoubleRoundRobin(
  clubIds: string[],
  rng: Rng,
): Array<Array<{ homeClubId: string; awayClubId: string }>> {
  const teams = rng.shuffle(clubIds);
  if (teams.length % 2 !== 0) {
    throw new Error('League must have an even number of teams');
  }
  const n = teams.length;
  const half = n / 2;
  const firstHalf: Array<Array<{ homeClubId: string; awayClubId: string }>> = [];
  const arr = [...teams];

  for (let round = 0; round < n - 1; round++) {
    const matches: Array<{ homeClubId: string; awayClubId: string }> = [];
    for (let i = 0; i < half; i++) {
      const t1 = arr[i]!;
      const t2 = arr[n - 1 - i]!;
      const flip = (round + i) % 2 === 1;
      matches.push(
        flip
          ? { homeClubId: t2, awayClubId: t1 }
          : { homeClubId: t1, awayClubId: t2 },
      );
    }
    firstHalf.push(matches);

    // Rotate everything except index 0
    const last = arr.pop()!;
    arr.splice(1, 0, last);
  }

  const secondHalf = firstHalf.map((roundMatches) =>
    roundMatches.map((m) => ({
      homeClubId: m.awayClubId,
      awayClubId: m.homeClubId,
    })),
  );

  return [...firstHalf, ...secondHalf];
}

// Timeline placement: cup rounds interleaved between league rounds
// Total = 38 league rounds + 10 cup matchdays (FASE_1=1, FASE_2=1, OITAVAS=2, QUARTAS=2, SEMIFINAL=2, FINAL=2) = 48 rounds
const CUP_TIMELINE_SLOTS: Array<{
  roundNumber: number;
  cupStage: CupStage;
  leg: 1 | 2;
  isTwoLegged: boolean;
}> = [
  { roundNumber: 4, cupStage: 'FASE_1', leg: 1, isTwoLegged: false },
  { roundNumber: 9, cupStage: 'FASE_2', leg: 1, isTwoLegged: false },
  { roundNumber: 14, cupStage: 'OITAVAS', leg: 1, isTwoLegged: true },
  { roundNumber: 17, cupStage: 'OITAVAS', leg: 2, isTwoLegged: true },
  { roundNumber: 22, cupStage: 'QUARTAS', leg: 1, isTwoLegged: true },
  { roundNumber: 25, cupStage: 'QUARTAS', leg: 2, isTwoLegged: true },
  { roundNumber: 32, cupStage: 'SEMIFINAL', leg: 1, isTwoLegged: true },
  { roundNumber: 35, cupStage: 'SEMIFINAL', leg: 2, isTwoLegged: true },
  { roundNumber: 42, cupStage: 'FINAL', leg: 1, isTwoLegged: true },
  { roundNumber: 46, cupStage: 'FINAL', leg: 2, isTwoLegged: true },
];

export function selectCopaDoBrasilParticipants(clubs: Record<string, Club>): string[] {
  const byDiv = (div: DivisionId) =>
    Object.values(clubs)
      .filter((c) => c.division === div)
      .sort((a, b) => b.reputation - a.reputation);

  const selected = [
    ...byDiv('A').slice(0, 20),
    ...byDiv('B').slice(0, 20),
    ...byDiv('C').slice(0, 16),
    ...byDiv('D').slice(0, 8),
  ].map((c) => c.id);

  // Ensure exact power-of-2 (64) or fallback to largest available power of 2
  let size = 64;
  while (selected.length < size && size > 4) {
    size = size / 2;
  }
  return selected.slice(0, size);
}

export function seedCupStageFixtures(
  world: WorldState,
  stage: CupStage,
  participantClubIds: string[],
  rng: Rng,
): void {
  const slot1 = CUP_TIMELINE_SLOTS.find(
    (s) => s.cupStage === stage && s.leg === 1,
  );
  if (!slot1) return;
  const slot2 = CUP_TIMELINE_SLOTS.find(
    (s) => s.cupStage === stage && s.leg === 2,
  );

  const shuffled = rng.shuffle(participantClubIds);
  const compRoundBase = CUP_STAGE_ORDER.indexOf(stage) * 2 + 1;

  for (let i = 0; i + 1 < shuffled.length; i += 2) {
    const homeId = shuffled[i]!;
    const awayId = shuffled[i + 1]!;
    const pairId = `cdb-${world.seasonYear}-${stage}-${i / 2 + 1}`;

    const f1: Fixture = {
      id: `${pairId}-leg1`,
      competitionId: 'copa-do-brasil',
      roundNumber: slot1.roundNumber,
      competitionRound: compRoundBase,
      homeClubId: homeId,
      awayClubId: awayId,
      played: false,
      homeGoals: 0,
      awayGoals: 0,
      cupStage: stage,
      leg: 1,
      pairId,
    };
    world.fixtures[f1.id] = f1;
    world.roundFixtureIds[f1.roundNumber] ??= [];
    world.roundFixtureIds[f1.roundNumber]!.push(f1.id);

    if (slot1.isTwoLegged && slot2) {
      const f2: Fixture = {
        id: `${pairId}-leg2`,
        competitionId: 'copa-do-brasil',
        roundNumber: slot2.roundNumber,
        competitionRound: compRoundBase + 1,
        homeClubId: awayId,
        awayClubId: homeId,
        played: false,
        homeGoals: 0,
        awayGoals: 0,
        cupStage: stage,
        leg: 2,
        pairId,
      };
      world.fixtures[f2.id] = f2;
      world.roundFixtureIds[f2.roundNumber] ??= [];
      world.roundFixtureIds[f2.roundNumber]!.push(f2.id);
    }
  }

  world.cupNextStageSeeded[stage] = true;
}

export function buildSeasonSchedule(world: WorldState, rng: Rng): void {
  world.competitions = {};
  world.fixtures = {};
  world.roundFixtureIds = {};
  world.cupNextStageSeeded = {};
  world.currentRound = 1;
  world.seasonEnded = false;

  const cupRoundsMap = new Map(CUP_TIMELINE_SLOTS.map((s) => [s.roundNumber, s]));
  const divisions: DivisionId[] = ['A', 'B', 'C', 'D'];
  const divisionSchedules: Partial<
    Record<DivisionId, Array<Array<{ homeClubId: string; awayClubId: string }>>>
  > = {};

  let maxLeagueRounds = 0;
  for (const div of divisions) {
    const clubIds = Object.values(world.clubs)
      .filter((c) => c.division === div)
      .map((c) => c.id);
    const compId = `serie-${div.toLowerCase()}`;
    const comp: Competition = {
      id: compId,
      name: `Brasileirão Série ${div}`,
      type: 'LEAGUE',
      division: div,
      clubIds,
    };
    world.competitions[compId] = comp;
    const rounds = generateDoubleRoundRobin(clubIds, rng);
    divisionSchedules[div] = rounds;
    maxLeagueRounds = Math.max(maxLeagueRounds, rounds.length);
  }

  // Assign each league round to the next non-cup timeline roundNumber
  let timelineRound = 1;
  for (let lr = 0; lr < maxLeagueRounds; lr++) {
    while (cupRoundsMap.has(timelineRound)) {
      timelineRound++;
    }
    world.roundFixtureIds[timelineRound] ??= [];

    for (const div of divisions) {
      const roundMatches = divisionSchedules[div]?.[lr];
      if (!roundMatches) continue;
      const compId = `serie-${div.toLowerCase()}`;
      roundMatches.forEach((m, idx) => {
        const id = `${compId}-${world.seasonYear}-r${lr + 1}-m${idx + 1}`;
        const fixture: Fixture = {
          id,
          competitionId: compId,
          roundNumber: timelineRound,
          competitionRound: lr + 1,
          homeClubId: m.homeClubId,
          awayClubId: m.awayClubId,
          played: false,
          homeGoals: 0,
          awayGoals: 0,
        };
        world.fixtures[id] = fixture;
        world.roundFixtureIds[timelineRound]!.push(id);
      });
    }
    timelineRound++;
  }

  const cupParticipants = selectCopaDoBrasilParticipants(world.clubs);
  world.competitions['copa-do-brasil'] = {
    id: 'copa-do-brasil',
    name: 'Copa do Brasil',
    type: 'CUP',
    clubIds: cupParticipants,
  };

  // Start at FASE_1 if 64 clubs, else FASE_2 if 32, etc.
  const initialStage: CupStage =
    cupParticipants.length >= 64
      ? 'FASE_1'
      : cupParticipants.length >= 32
        ? 'FASE_2'
        : cupParticipants.length >= 16
          ? 'OITAVAS'
          : 'QUARTAS';

  seedCupStageFixtures(world, initialStage, cupParticipants, rng);

  const allRounds = Object.keys(world.roundFixtureIds)
    .map(Number)
    .filter((r) => (world.roundFixtureIds[r]?.length ?? 0) > 0);
  const maxSlotRound = Math.max(
    ...allRounds,
    ...CUP_TIMELINE_SLOTS.map((s) => s.roundNumber),
  );
  world.totalRounds = maxSlotRound;
}

export function advanceCupBracketIfStageCompleted(
  world: WorldState,
  completedRoundNumber: number,
  rng: Rng,
): void {
  const slot = CUP_TIMELINE_SLOTS.find(
    (s) => s.roundNumber === completedRoundNumber,
  );
  if (!slot) return;

  // For two-legged ties, only advance after leg 2
  if (slot.isTwoLegged && slot.leg === 1) {
    // Copy first-leg scores to leg 2 fixtures so the live UI & penalty logic know the aggregate!
    const stageFixtures = Object.values(world.fixtures).filter(
      (f) => f.competitionId === 'copa-do-brasil' && f.cupStage === slot.cupStage,
    );
    const leg1ByPair = new Map<string, Fixture>();
    for (const f of stageFixtures) {
      if (f.leg === 1 && f.pairId) {
        leg1ByPair.set(f.pairId, f);
      }
    }
    for (const f of stageFixtures) {
      if (f.leg === 2 && f.pairId) {
        const leg1 = leg1ByPair.get(f.pairId);
        if (leg1) {
          f.firstLegHomeGoals = leg1.homeGoals;
          f.firstLegAwayGoals = leg1.awayGoals;
        }
      }
    }
    return;
  }

  // Gather winners of the finished stage
  const finishedStageFixtures = Object.values(world.fixtures).filter(
    (f) =>
      f.competitionId === 'copa-do-brasil' &&
      f.cupStage === slot.cupStage &&
      f.played &&
      (!slot.isTwoLegged || f.leg === 2),
  );

  const winners = finishedStageFixtures
    .map((f) => f.winnerClubId)
    .filter((id): id is string => Boolean(id));

  const currentIdx = CUP_STAGE_ORDER.indexOf(slot.cupStage);
  const nextStage = CUP_STAGE_ORDER[currentIdx + 1];
  if (!nextStage || winners.length < 2) {
    if (slot.cupStage === 'FINAL' && winners[0]) {
      const champ = world.clubs[winners[0]];
      if (champ) {
        world.news.unshift({
          id: `news-cdb-champ-${world.seasonYear}`,
          round: completedRoundNumber,
          seasonYear: world.seasonYear,
          category: 'SEASON',
          title: `${champ.name} é campeão da Copa do Brasil ${world.seasonYear}!`,
          body: `Campanha histórica do ${champ.name} conquista o título nacional da Copa do Brasil.`,
          relatedClubIds: [champ.id],
        });
      }
    }
    return;
  }

  if (!world.cupNextStageSeeded[nextStage]) {
    seedCupStageFixtures(world, nextStage, winners, rng);
    world.news.unshift({
      id: `news-cdb-draw-${world.seasonYear}-${nextStage}`,
      round: completedRoundNumber,
      seasonYear: world.seasonYear,
      category: 'SEASON',
      title: `Copa do Brasil: ${CUP_STAGE_LABELS[nextStage]} definida`,
      body: `${winners.length} clubes avançaram para a fase ${CUP_STAGE_LABELS[nextStage]}.`,
    });
  }
}
