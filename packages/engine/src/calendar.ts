import type {
  Club,
  Competition,
  CupStage,
  DivisionId,
  Fixture,
  StandingRow,
  WorldState,
} from '@footbras/shared';
import type { Rng } from './rng.js';
import { computeCompetitionGroupStandings } from './standings.js';

export const CUP_STAGE_ORDER: CupStage[] = [
  'GRUPOS',
  'FASE_1',
  'FASE_2',
  'OITAVAS',
  'QUARTAS',
  'SEMIFINAL',
  'FINAL',
];

export const CUP_STAGE_LABELS: Record<CupStage, string> = {
  GRUPOS: 'Fase de Grupos',
  FASE_1: '1ª Fase',
  FASE_2: '2ª Fase',
  OITAVAS: 'Oitavas de Final',
  QUARTAS: 'Quartas de Final',
  SEMIFINAL: 'Semifinal',
  FINAL: 'Final',
};

export const STATE_COMPETITIONS_META: Array<{
  id: string;
  name: string;
  stateCode: string;
}> = [
  { id: 'est-sp', name: 'Paulistão', stateCode: 'SP' },
  { id: 'est-rj', name: 'Campeonato Carioca', stateCode: 'RJ' },
  { id: 'est-mg', name: 'Campeonato Mineiro', stateCode: 'MG' },
  { id: 'est-rs', name: 'Campeonato Gaúcho', stateCode: 'RS' },
  { id: 'est-pr', name: 'Campeonato Paranaense', stateCode: 'PR' },
  { id: 'est-sc', name: 'Campeonato Catarinense', stateCode: 'SC' },
  { id: 'est-ne', name: 'Copa do Nordeste', stateCode: 'NE' },
  { id: 'est-cn', name: 'Copa Verde', stateCode: 'CN' },
];

const NORTHEAST_STATES = new Set(['BA', 'PE', 'CE', 'AL', 'SE', 'RN', 'PB', 'MA']);
const SINGLE_GROUP_STATES = new Set(['RJ', 'MG', 'RS', 'PR', 'SC']);

/**
 * Round-robin pairings for even or odd team counts (if odd, one team rests per round).
 */
export function generateSingleRoundRobin(
  teamIds: string[],
  rng: Rng,
): Array<Array<{ homeClubId: string; awayClubId: string }>> {
  const list: Array<string | null> = rng.shuffle(teamIds);
  if (list.length % 2 === 1) {
    list.push(null); // BYE
  }
  const n = list.length;
  const half = n / 2;
  const rounds: Array<Array<{ homeClubId: string; awayClubId: string }>> = [];
  const arr = [...list];

  for (let r = 0; r < n - 1; r++) {
    const matches: Array<{ homeClubId: string; awayClubId: string }> = [];
    for (let i = 0; i < half; i++) {
      const t1 = arr[i];
      const t2 = arr[n - 1 - i];
      if (t1 && t2) {
        const flip = (r + i) % 2 === 1;
        matches.push(
          flip ? { homeClubId: t2, awayClubId: t1 } : { homeClubId: t1, awayClubId: t2 },
        );
      }
    }
    rounds.push(matches);
    const last = arr.pop()!;
    arr.splice(1, 0, last);
  }
  return rounds;
}

export function generateDoubleRoundRobin(
  clubIds: string[],
  rng: Rng,
): Array<Array<{ homeClubId: string; awayClubId: string }>> {
  const firstHalf = generateSingleRoundRobin(clubIds, rng);
  const secondHalf = firstHalf.map((roundMatches) =>
    roundMatches.map((m) => ({
      homeClubId: m.awayClubId,
      awayClubId: m.homeClubId,
    })),
  );
  return [...firstHalf, ...secondHalf];
}

// ============================================================
// Timeline Allocation (75 Rounds total, 0 overlap per team!)
// ============================================================
// R1..R9   : Estaduais & Regionais (all 80 Brazilian clubs)
// R10..R75 : 66 rounds = 38 League + 10 Copa do Brasil + 13 Continental + 5 National Team
const CUP_TIMELINE_SLOTS: Array<{
  roundNumber: number;
  cupStage: CupStage;
  leg: 1 | 2;
  isTwoLegged: boolean;
}> = [
  { roundNumber: 12, cupStage: 'FASE_1', leg: 1, isTwoLegged: false },
  { roundNumber: 19, cupStage: 'FASE_2', leg: 1, isTwoLegged: false },
  { roundNumber: 26, cupStage: 'OITAVAS', leg: 1, isTwoLegged: true },
  { roundNumber: 29, cupStage: 'OITAVAS', leg: 2, isTwoLegged: true },
  { roundNumber: 37, cupStage: 'QUARTAS', leg: 1, isTwoLegged: true },
  { roundNumber: 41, cupStage: 'QUARTAS', leg: 2, isTwoLegged: true },
  { roundNumber: 56, cupStage: 'SEMIFINAL', leg: 1, isTwoLegged: true },
  { roundNumber: 58, cupStage: 'SEMIFINAL', leg: 2, isTwoLegged: true },
  { roundNumber: 70, cupStage: 'FINAL', leg: 1, isTwoLegged: true },
  { roundNumber: 74, cupStage: 'FINAL', leg: 2, isTwoLegged: true },
];

const CONTINENTAL_GROUP_ROUNDS = [13, 16, 21, 24, 31, 34];
const LIBERTA_R16_ROUNDS: [number, number] = [42, 45];
const CONTINENTAL_QF_ROUNDS: [number, number] = [50, 54];
const CONTINENTAL_SF_ROUNDS: [number, number] = [60, 64];
const CONTINENTAL_FINAL_ROUND = 72;

const NATIONAL_GROUP_ROUNDS = [18, 28, 39];
const NATIONAL_SF_ROUND = 52;
const NATIONAL_FINAL_ROUND = 62;

const RESERVED_ROUNDS = new Set<number>([
  ...CUP_TIMELINE_SLOTS.map((s) => s.roundNumber),
  ...CONTINENTAL_GROUP_ROUNDS,
  ...LIBERTA_R16_ROUNDS,
  ...CONTINENTAL_QF_ROUNDS,
  ...CONTINENTAL_SF_ROUNDS,
  CONTINENTAL_FINAL_ROUND,
  ...NATIONAL_GROUP_ROUNDS,
  NATIONAL_SF_ROUND,
  NATIONAL_FINAL_ROUND,
]);

// ============================================================
// Europe Mode Timeline (59 Rounds total, 0 overlap per team!)
// ============================================================
const EU_CUP_TIMELINE_SLOTS: Array<{
  roundNumber: number;
  cupStage: CupStage;
  leg: 1 | 2;
  isTwoLegged: boolean;
}> = [
  { roundNumber: 10, cupStage: 'OITAVAS', leg: 1, isTwoLegged: true },
  { roundNumber: 14, cupStage: 'OITAVAS', leg: 2, isTwoLegged: true },
  { roundNumber: 22, cupStage: 'QUARTAS', leg: 1, isTwoLegged: true },
  { roundNumber: 26, cupStage: 'QUARTAS', leg: 2, isTwoLegged: true },
  { roundNumber: 36, cupStage: 'SEMIFINAL', leg: 1, isTwoLegged: true },
  { roundNumber: 40, cupStage: 'SEMIFINAL', leg: 2, isTwoLegged: true },
  { roundNumber: 54, cupStage: 'FINAL', leg: 1, isTwoLegged: true },
  { roundNumber: 58, cupStage: 'FINAL', leg: 2, isTwoLegged: true },
];

const EU_CONTINENTAL_GROUP_ROUNDS = [4, 7, 12, 16, 20, 24];
const EU_R16_ROUNDS: [number, number] = [30, 34];
const EU_QF_ROUNDS: [number, number] = [42, 46];
const EU_SF_ROUNDS: [number, number] = [50, 53];
const EU_FINAL_ROUND = 57;

const EU_RESERVED_ROUNDS = new Set<number>([
  ...EU_CUP_TIMELINE_SLOTS.map((s) => s.roundNumber),
  ...EU_CONTINENTAL_GROUP_ROUNDS,
  ...EU_R16_ROUNDS,
  ...EU_QF_ROUNDS,
  ...EU_SF_ROUNDS,
  EU_FINAL_ROUND,
]);

const EU_LEAGUE_NAMES = new Set([
  'Premier League',
  'LALIGA EA SPORTS',
  'Serie A Enilive',
  'Bundesliga',
  "Ligue 1 McDonald's",
  'Liga Portugal',
  'Eredivisie',
]);

const EU_CUP_NAME_BY_LEAGUE: Record<string, string> = {
  'Premier League': 'FA Cup',
  'LALIGA EA SPORTS': 'Copa del Rey',
  'Serie A Enilive': 'Coppa Italia',
  Bundesliga: 'DFB-Pokal',
  "Ligue 1 McDonald's": 'Coupe de France',
  'Liga Portugal': 'Taça de Portugal',
  Eredivisie: 'KNVB Beker',
};

function getCupTimelineSlots(world: WorldState) {
  return world.worldMode === 'EUROPE' ? EU_CUP_TIMELINE_SLOTS : CUP_TIMELINE_SLOTS;
}

function getContinentalTimeline(world: WorldState) {
  if (world.worldMode === 'EUROPE') {
    return {
      primaryId: 'champions-league' as const,
      secondaryId: 'europa-league' as const,
      groupRounds: EU_CONTINENTAL_GROUP_ROUNDS,
      r16Rounds: EU_R16_ROUNDS,
      qfRounds: EU_QF_ROUNDS,
      sfRounds: EU_SF_ROUNDS,
      finalRound: EU_FINAL_ROUND,
    };
  }
  return {
    primaryId: 'libertadores' as const,
    secondaryId: 'sul-americana' as const,
    groupRounds: CONTINENTAL_GROUP_ROUNDS,
    r16Rounds: LIBERTA_R16_ROUNDS,
    qfRounds: CONTINENTAL_QF_ROUNDS,
    sfRounds: CONTINENTAL_SF_ROUNDS,
    finalRound: CONTINENTAL_FINAL_ROUND,
  };
}

function addFixture(world: WorldState, fixture: Fixture): void {
  world.fixtures[fixture.id] = fixture;
  world.roundFixtureIds[fixture.roundNumber] ??= [];
  world.roundFixtureIds[fixture.roundNumber]!.push(fixture.id);
}

function seedKnockoutPair(
  world: WorldState,
  params: {
    competitionId: string;
    stage: CupStage;
    pairIndex: number;
    homeClubId: string;
    awayClubId: string;
    round1: number;
    round2?: number;
    isSingleLeg: boolean;
    isNationalMatch?: boolean;
  },
): void {
  const pairId = `${params.competitionId}-${world.seasonYear}-${params.stage}-${params.pairIndex}`;
  const compRoundBase = CUP_STAGE_ORDER.indexOf(params.stage) * 2 + 1;

  addFixture(world, {
    id: `${pairId}-leg1`,
    competitionId: params.competitionId,
    roundNumber: params.round1,
    competitionRound: compRoundBase,
    homeClubId: params.homeClubId,
    awayClubId: params.awayClubId,
    played: false,
    homeGoals: 0,
    awayGoals: 0,
    cupStage: params.stage,
    leg: 1,
    isSingleLeg: params.isSingleLeg,
    isNationalMatch: params.isNationalMatch,
    pairId,
  });

  if (!params.isSingleLeg && params.round2) {
    addFixture(world, {
      id: `${pairId}-leg2`,
      competitionId: params.competitionId,
      roundNumber: params.round2,
      competitionRound: compRoundBase + 1,
      homeClubId: params.awayClubId,
      awayClubId: params.homeClubId,
      played: false,
      homeGoals: 0,
      awayGoals: 0,
      cupStage: params.stage,
      leg: 2,
      isSingleLeg: false,
      isNationalMatch: params.isNationalMatch,
      pairId,
    });
  }
}

export function selectCopaDoBrasilParticipants(clubs: Record<string, Club>): string[] {
  const byDiv = (div: DivisionId) =>
    Object.values(clubs)
      .filter((c) => !c.isForeign && c.division === div)
      .sort((a, b) => b.reputation - a.reputation);

  const selected = [
    ...byDiv('A').slice(0, 20),
    ...byDiv('B').slice(0, 20),
    ...byDiv('C').slice(0, 16),
    ...byDiv('D').slice(0, 8),
  ].map((c) => c.id);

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
  const slots = getCupTimelineSlots(world);
  const slot1 = slots.find(
    (s) => s.cupStage === stage && s.leg === 1,
  );
  if (!slot1) return;
  const slot2 = slots.find(
    (s) => s.cupStage === stage && s.leg === 2,
  );

  const shuffled = rng.shuffle(participantClubIds);
  for (let i = 0; i + 1 < shuffled.length; i += 2) {
    seedKnockoutPair(world, {
      competitionId: 'copa-do-brasil',
      stage,
      pairIndex: i / 2 + 1,
      homeClubId: shuffled[i]!,
      awayClubId: shuffled[i + 1]!,
      round1: slot1.roundNumber,
      round2: slot2?.roundNumber,
      isSingleLeg: !slot1.isTwoLegged,
    });
  }

  world.cupNextStageSeeded[`cdb-${stage}`] = true;
}

function buildStateChampionships(world: WorldState, rng: Rng): void {
  const brClubs = Object.values(world.clubs).filter((c) => !c.isForeign);

  const bucketByComp: Record<string, Club[]> = {
    'est-sp': [],
    'est-rj': [],
    'est-mg': [],
    'est-rs': [],
    'est-pr': [],
    'est-sc': [],
    'est-ne': [],
    'est-cn': [],
  };

  for (const club of brClubs) {
    if (SINGLE_GROUP_STATES.has(club.state)) {
      bucketByComp[`est-${club.state.toLowerCase()}`]!.push(club);
    } else if (club.state === 'SP') {
      bucketByComp['est-sp']!.push(club);
    } else if (NORTHEAST_STATES.has(club.state)) {
      bucketByComp['est-ne']!.push(club);
    } else {
      bucketByComp['est-cn']!.push(club);
    }
  }

  for (const meta of STATE_COMPETITIONS_META) {
    const clubs = bucketByComp[meta.id] ?? [];
    if (clubs.length < 4) continue;

    const sorted = [...clubs].sort((a, b) => b.reputation - a.reputation);
    const groups: Record<string, string[]> = {};

    if (meta.id === 'est-sp' || meta.id === 'est-cn') {
      groups['A'] = [];
      groups['B'] = [];
      sorted.forEach((c, idx) => {
        groups[idx % 2 === 0 ? 'A' : 'B']!.push(c.id);
      });
    } else if (meta.id === 'est-ne') {
      groups['A'] = [];
      groups['B'] = [];
      groups['C'] = [];
      const keys = ['A', 'B', 'C'] as const;
      sorted.forEach((c, idx) => {
        groups[keys[idx % 3]!]!.push(c.id);
      });
    } else {
      groups['A'] = sorted.map((c) => c.id);
    }

    world.competitions[meta.id] = {
      id: meta.id,
      name: meta.name,
      type: 'STATE',
      stateCode: meta.stateCode,
      clubIds: sorted.map((c) => c.id),
      groups,
      championClubId: null,
    };

    for (const [gName, gClubIds] of Object.entries(groups)) {
      const rounds = generateSingleRoundRobin(gClubIds, rng);
      rounds.forEach((matches, rIdx) => {
        const roundNumber = rIdx + 1;
        matches.forEach((m, mIdx) => {
          addFixture(world, {
            id: `${meta.id}-${world.seasonYear}-g${gName}-r${roundNumber}-m${mIdx + 1}`,
            competitionId: meta.id,
            roundNumber,
            competitionRound: roundNumber,
            homeClubId: m.homeClubId,
            awayClubId: m.awayClubId,
            played: false,
            homeGoals: 0,
            awayGoals: 0,
            cupStage: 'GRUPOS',
            groupName: gName,
          });
        });
      });
    }
  }
}

const SOUTH_AMERICAN_COUNTRIES = new Set([
  'AR',
  'UY',
  'CO',
  'CL',
  'PY',
  'EC',
  'PE',
  'BO',
  'VE',
]);

function buildContinentalCompetitions(world: WorldState, rng: Rng): void {
  const brSerieA = Object.values(world.clubs)
    .filter((c) => !c.isForeign && c.division === 'A')
    .sort((a, b) => b.reputation - a.reputation);
  const foreign = Object.values(world.clubs)
    .filter((c) => Boolean(c.isForeign) && SOUTH_AMERICAN_COUNTRIES.has(c.country))
    .sort((a, b) => b.reputation - a.reputation);

  if (foreign.length < 16) return;

  // Pick 8 BR clubs for Libertadores & next 8 for Sul-Americana
  const defaultLibertaBr = brSerieA.slice(0, 8).map((c) => c.id);
  const libertaBrIds =
    world.nextSeasonLibertadoresIds && world.nextSeasonLibertadoresIds.length === 8
      ? world.nextSeasonLibertadoresIds
      : defaultLibertaBr;

  const libertaBrSet = new Set(libertaBrIds);
  const defaultSulaBr = Object.values(world.clubs)
    .filter((c) => !c.isForeign && !libertaBrSet.has(c.id))
    .sort((a, b) => b.reputation - a.reputation)
    .slice(0, 8)
    .map((c) => c.id);
  const sulaBrIds =
    world.nextSeasonSulAmericanaIds && world.nextSeasonSulAmericanaIds.length === 8
      ? world.nextSeasonSulAmericanaIds.filter((id) => !libertaBrSet.has(id))
      : defaultSulaBr;

  // Libertadores: 8 BR + 24 Foreign = 32 clubs in 8 groups of 4
  const libertaForeign = foreign.slice(0, 24).map((c) => c.id);
  const libertaClubs = rng.shuffle([...libertaBrIds, ...libertaForeign]).slice(0, 32);
  if (libertaClubs.length === 32) {
    const groups: Record<string, string[]> = {};
    const letters = ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H'];
    for (let i = 0; i < 8; i++) {
      const gKey = letters[i]!;
      const gMembers = libertaClubs.slice(i * 4, i * 4 + 4);
      groups[gKey] = gMembers;
      const rounds = generateDoubleRoundRobin(gMembers, rng);
      rounds.forEach((matches, rIdx) => {
        const roundNumber = CONTINENTAL_GROUP_ROUNDS[rIdx]!;
        matches.forEach((m, mIdx) => {
          addFixture(world, {
            id: `lib-${world.seasonYear}-g${gKey}-r${rIdx + 1}-m${mIdx + 1}`,
            competitionId: 'libertadores',
            roundNumber,
            competitionRound: rIdx + 1,
            homeClubId: m.homeClubId,
            awayClubId: m.awayClubId,
            played: false,
            homeGoals: 0,
            awayGoals: 0,
            cupStage: 'GRUPOS',
            groupName: gKey,
          });
        });
      });
    }

    world.competitions['libertadores'] = {
      id: 'libertadores',
      name: 'Copa Libertadores',
      type: 'CONTINENTAL',
      clubIds: libertaClubs,
      groups,
      championClubId: null,
    };
  }

  // Sul-Americana: 8 BR + remaining 8 Foreign = 16 clubs in 4 groups of 4
  const sulaForeign = foreign.slice(24, 32).map((c) => c.id);
  const sulaClubs = rng.shuffle([...sulaBrIds, ...sulaForeign]).slice(0, 16);
  if (sulaClubs.length === 16) {
    const groups: Record<string, string[]> = {};
    const letters = ['A', 'B', 'C', 'D'];
    for (let i = 0; i < 4; i++) {
      const gKey = letters[i]!;
      const gMembers = sulaClubs.slice(i * 4, i * 4 + 4);
      groups[gKey] = gMembers;
      const rounds = generateDoubleRoundRobin(gMembers, rng);
      rounds.forEach((matches, rIdx) => {
        const roundNumber = CONTINENTAL_GROUP_ROUNDS[rIdx]!;
        matches.forEach((m, mIdx) => {
          addFixture(world, {
            id: `sula-${world.seasonYear}-g${gKey}-r${rIdx + 1}-m${mIdx + 1}`,
            competitionId: 'sul-americana',
            roundNumber,
            competitionRound: rIdx + 1,
            homeClubId: m.homeClubId,
            awayClubId: m.awayClubId,
            played: false,
            homeGoals: 0,
            awayGoals: 0,
            cupStage: 'GRUPOS',
            groupName: gKey,
          });
        });
      });
    }

    world.competitions['sul-americana'] = {
      id: 'sul-americana',
      name: 'Copa Sul-Americana',
      type: 'CONTINENTAL',
      clubIds: sulaClubs,
      groups,
      championClubId: null,
    };
  }
}

function buildNationalTournament(world: WorldState, rng: Rng): void {
  const teamIds = Object.keys(world.nationalTeams);
  if (teamIds.length < 8) return;

  const sorted = rng.shuffle(teamIds).slice(0, 8);
  const groups: Record<string, string[]> = {
    A: sorted.slice(0, 4),
    B: sorted.slice(4, 8),
  };

  world.competitions['copa-america'] = {
    id: 'copa-america',
    name: 'Copa América (Seleções)',
    type: 'NATIONAL',
    clubIds: sorted,
    groups,
    championClubId: null,
  };

  for (const gKey of ['A', 'B'] as const) {
    const rounds = generateSingleRoundRobin(groups[gKey]!, rng);
    rounds.forEach((matches, rIdx) => {
      const roundNumber = NATIONAL_GROUP_ROUNDS[rIdx]!;
      matches.forEach((m, mIdx) => {
        addFixture(world, {
          id: `ca-${world.seasonYear}-g${gKey}-r${rIdx + 1}-m${mIdx + 1}`,
          competitionId: 'copa-america',
          roundNumber,
          competitionRound: rIdx + 1,
          homeClubId: m.homeClubId,
          awayClubId: m.awayClubId,
          played: false,
          homeGoals: 0,
          awayGoals: 0,
          cupStage: 'GRUPOS',
          groupName: gKey,
          isNationalMatch: true,
        });
      });
    });
  }
}

function buildEuropeContinentalCompetitions(world: WorldState, rng: Rng): void {
  const domesticTop = Object.values(world.clubs)
    .filter((c) => !c.isForeign && c.division === 'A')
    .sort((a, b) => b.reputation - a.reputation)
    .map((c) => c.id);

  const otherEuClubs = Object.values(world.clubs)
    .filter((c) => c.isForeign && EU_LEAGUE_NAMES.has(c.leagueName ?? ''))
    .sort((a, b) => b.reputation - a.reputation)
    .map((c) => c.id);

  const clDomestic =
    world.nextSeasonLibertadoresIds && world.nextSeasonLibertadoresIds.length > 0
      ? world.nextSeasonLibertadoresIds.filter((id) => Boolean(world.clubs[id])).slice(0, 5)
      : domesticTop.slice(0, 4);

  const clDomesticSet = new Set(clDomestic);
  const clForeign = otherEuClubs.filter((id) => !clDomesticSet.has(id)).slice(0, 32 - clDomestic.length);
  const clPool = [...clDomestic, ...clForeign].slice(0, 32);

  if (clPool.length >= 16) {
    const numGroups = Math.min(8, Math.floor(clPool.length / 4));
    const usable = rng.shuffle(clPool.slice(0, numGroups * 4));
    const groups: Record<string, string[]> = {};
    const groupLetters = ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H'];

    for (let g = 0; g < numGroups; g++) {
      const gKey = groupLetters[g]!;
      groups[gKey] = usable.slice(g * 4, g * 4 + 4);
      const rounds = generateDoubleRoundRobin(groups[gKey]!, rng);
      rounds.forEach((matches, rIdx) => {
        const roundNumber = EU_CONTINENTAL_GROUP_ROUNDS[rIdx]!;
        matches.forEach((m, mIdx) => {
          addFixture(world, {
            id: `ucl-${world.seasonYear}-g${gKey}-r${rIdx + 1}-m${mIdx + 1}`,
            competitionId: 'champions-league',
            roundNumber,
            competitionRound: rIdx + 1,
            homeClubId: m.homeClubId,
            awayClubId: m.awayClubId,
            played: false,
            homeGoals: 0,
            awayGoals: 0,
            cupStage: 'GRUPOS',
            groupName: gKey,
          });
        });
      });
    }

    world.competitions['champions-league'] = {
      id: 'champions-league',
      name: 'UEFA Champions League',
      type: 'CONTINENTAL',
      clubIds: usable,
      groups,
      championClubId: null,
    };
  }

  const clSet = new Set(clPool);
  const elDomestic =
    world.nextSeasonSulAmericanaIds && world.nextSeasonSulAmericanaIds.length > 0
      ? world.nextSeasonSulAmericanaIds.filter((id) => Boolean(world.clubs[id]) && !clSet.has(id)).slice(0, 4)
      : domesticTop.filter((id) => !clSet.has(id)).slice(0, 4);
  const elDomesticSet = new Set(elDomestic);
  const elForeign = otherEuClubs
    .filter((id) => !clSet.has(id) && !elDomesticSet.has(id))
    .slice(0, 16 - elDomestic.length);
  const elPool = [...elDomestic, ...elForeign].slice(0, 16);

  if (elPool.length >= 8) {
    const numGroups = Math.min(4, Math.floor(elPool.length / 4));
    const usable = rng.shuffle(elPool.slice(0, numGroups * 4));
    const groups: Record<string, string[]> = {};
    const groupLetters = ['A', 'B', 'C', 'D'];

    for (let g = 0; g < numGroups; g++) {
      const gKey = groupLetters[g]!;
      groups[gKey] = usable.slice(g * 4, g * 4 + 4);
      const rounds = generateDoubleRoundRobin(groups[gKey]!, rng);
      rounds.forEach((matches, rIdx) => {
        const roundNumber = EU_CONTINENTAL_GROUP_ROUNDS[rIdx]!;
        matches.forEach((m, mIdx) => {
          addFixture(world, {
            id: `uel-${world.seasonYear}-g${gKey}-r${rIdx + 1}-m${mIdx + 1}`,
            competitionId: 'europa-league',
            roundNumber,
            competitionRound: rIdx + 1,
            homeClubId: m.homeClubId,
            awayClubId: m.awayClubId,
            played: false,
            homeGoals: 0,
            awayGoals: 0,
            cupStage: 'GRUPOS',
            groupName: gKey,
          });
        });
      });
    }

    world.competitions['europa-league'] = {
      id: 'europa-league',
      name: 'UEFA Europa League',
      type: 'CONTINENTAL',
      clubIds: usable,
      groups,
      championClubId: null,
    };
  }
}

function buildEuropeSeasonSchedule(world: WorldState, rng: Rng): void {
  const leagueName = world.primaryLeagueName ?? 'Premier League';
  const domesticClubs = Object.values(world.clubs)
    .filter((c) => !c.isForeign && c.division === 'A')
    .sort((a, b) => b.reputation - a.reputation);
  const clubIds = domesticClubs.map((c) => c.id);

  // 1. Primary European Domestic League
  world.competitions['serie-a'] = {
    id: 'serie-a',
    name: leagueName,
    type: 'LEAGUE',
    division: 'A',
    clubIds,
    championClubId: null,
  };

  const leagueRounds = generateDoubleRoundRobin(clubIds, rng);
  let timelineRound = 1;
  for (let lr = 0; lr < leagueRounds.length; lr++) {
    while (EU_RESERVED_ROUNDS.has(timelineRound)) {
      timelineRound++;
    }
    world.roundFixtureIds[timelineRound] ??= [];
    world.roundLabels[timelineRound] = `${leagueName} — Rodada ${lr + 1}/${leagueRounds.length}`;
    leagueRounds[lr]!.forEach((m, idx) => {
      addFixture(world, {
        id: `serie-a-${world.seasonYear}-r${lr + 1}-m${idx + 1}`,
        competitionId: 'serie-a',
        roundNumber: timelineRound,
        competitionRound: lr + 1,
        homeClubId: m.homeClubId,
        awayClubId: m.awayClubId,
        played: false,
        homeGoals: 0,
        awayGoals: 0,
      });
    });
    timelineRound++;
  }

  // 2. Domestic Cup (16 clubs -> OITAVAS -> QUARTAS -> SEMIFINAL -> FINAL)
  const cupName = EU_CUP_NAME_BY_LEAGUE[leagueName] ?? 'Copa Nacional';
  const cupParticipants = clubIds.slice(0, 16);
  world.competitions['copa-do-brasil'] = {
    id: 'copa-do-brasil',
    name: cupName,
    type: 'CUP',
    clubIds: cupParticipants,
    championClubId: null,
  };
  const initialStage: CupStage = cupParticipants.length >= 16 ? 'OITAVAS' : 'QUARTAS';
  seedCupStageFixtures(world, initialStage, cupParticipants, rng);
  for (const slot of EU_CUP_TIMELINE_SLOTS) {
    world.roundLabels[slot.roundNumber] =
      `${cupName} — ${CUP_STAGE_LABELS[slot.cupStage]}${slot.isTwoLegged ? ` (Jogo ${slot.leg})` : ''}`;
  }

  // 3. UEFA Champions League & UEFA Europa League
  buildEuropeContinentalCompetitions(world, rng);
  EU_CONTINENTAL_GROUP_ROUNDS.forEach((r, idx) => {
    world.roundLabels[r] = `Champions & Europa League — Grupos (${idx + 1}/6)`;
  });
  world.roundLabels[EU_R16_ROUNDS[0]] = 'Champions League — Oitavas (Ida)';
  world.roundLabels[EU_R16_ROUNDS[1]] = 'Champions League — Oitavas (Volta)';
  world.roundLabels[EU_QF_ROUNDS[0]] = 'UEFA — Quartas de Final (Ida)';
  world.roundLabels[EU_QF_ROUNDS[1]] = 'UEFA — Quartas de Final (Volta)';
  world.roundLabels[EU_SF_ROUNDS[0]] = 'UEFA — Semifinal (Ida)';
  world.roundLabels[EU_SF_ROUNDS[1]] = 'UEFA — Semifinal (Volta)';
  world.roundLabels[EU_FINAL_ROUND] = 'Finais da Champions & Europa League';

  const allRounds = Object.keys(world.roundFixtureIds)
    .map(Number)
    .filter((r) => (world.roundFixtureIds[r]?.length ?? 0) > 0);
  world.totalRounds = Math.max(...allRounds, 58);
}

export function buildSeasonSchedule(world: WorldState, rng: Rng): void {
  world.competitions = {};
  world.fixtures = {};
  world.roundFixtureIds = {};
  world.roundLabels = {};
  world.cupNextStageSeeded = {};
  world.currentRound = 1;
  world.seasonEnded = false;

  if (world.worldMode === 'EUROPE') {
    buildEuropeSeasonSchedule(world, rng);
    return;
  }

  // 1. Estaduais & Regionais (R1..R9)
  buildStateChampionships(world, rng);
  for (let r = 1; r <= 7; r++) {
    world.roundLabels[r] = `Estaduais — Rodada ${r}`;
  }
  world.roundLabels[8] = 'Estaduais — Semifinais / Finais';
  world.roundLabels[9] = 'Estaduais — Finais';

  // 2. Brasileirão Séries A, B, C, D (38 rounds placed in R10..R75 non-reserved slots)
  const divisions: DivisionId[] = ['A', 'B', 'C', 'D'];
  const divisionSchedules: Partial<
    Record<DivisionId, Array<Array<{ homeClubId: string; awayClubId: string }>>>
  > = {};

  let maxLeagueRounds = 0;
  for (const div of divisions) {
    const clubIds = Object.values(world.clubs)
      .filter((c) => !c.isForeign && c.division === div)
      .map((c) => c.id);
    const compId = `serie-${div.toLowerCase()}`;
    const comp: Competition = {
      id: compId,
      name: `Brasileirão Série ${div}`,
      type: 'LEAGUE',
      division: div,
      clubIds,
      championClubId: null,
    };
    world.competitions[compId] = comp;
    const rounds = generateDoubleRoundRobin(clubIds, rng);
    divisionSchedules[div] = rounds;
    maxLeagueRounds = Math.max(maxLeagueRounds, rounds.length);
  }

  let timelineRound = 10;
  for (let lr = 0; lr < maxLeagueRounds; lr++) {
    while (RESERVED_ROUNDS.has(timelineRound)) {
      timelineRound++;
    }
    world.roundFixtureIds[timelineRound] ??= [];
    world.roundLabels[timelineRound] = `Brasileirão — Rodada ${lr + 1}/38`;

    for (const div of divisions) {
      const roundMatches = divisionSchedules[div]?.[lr];
      if (!roundMatches) continue;
      const compId = `serie-${div.toLowerCase()}`;
      roundMatches.forEach((m, idx) => {
        addFixture(world, {
          id: `${compId}-${world.seasonYear}-r${lr + 1}-m${idx + 1}`,
          competitionId: compId,
          roundNumber: timelineRound,
          competitionRound: lr + 1,
          homeClubId: m.homeClubId,
          awayClubId: m.awayClubId,
          played: false,
          homeGoals: 0,
          awayGoals: 0,
        });
      });
    }
    timelineRound++;
  }

  // 3. Copa do Brasil
  const cupParticipants = selectCopaDoBrasilParticipants(world.clubs);
  world.competitions['copa-do-brasil'] = {
    id: 'copa-do-brasil',
    name: 'Copa do Brasil',
    type: 'CUP',
    clubIds: cupParticipants,
    championClubId: null,
  };
  const initialStage: CupStage =
    cupParticipants.length >= 64
      ? 'FASE_1'
      : cupParticipants.length >= 32
        ? 'FASE_2'
        : cupParticipants.length >= 16
          ? 'OITAVAS'
          : 'QUARTAS';
  seedCupStageFixtures(world, initialStage, cupParticipants, rng);
  for (const slot of CUP_TIMELINE_SLOTS) {
    world.roundLabels[slot.roundNumber] =
      `Copa do Brasil — ${CUP_STAGE_LABELS[slot.cupStage]}${slot.isTwoLegged ? ` (Jogo ${slot.leg})` : ''}`;
  }

  // 4. Libertadores & Sul-Americana
  buildContinentalCompetitions(world, rng);
  CONTINENTAL_GROUP_ROUNDS.forEach((r, idx) => {
    world.roundLabels[r] = `Libertadores & Sul-Americana — Grupos (${idx + 1}/6)`;
  });
  world.roundLabels[LIBERTA_R16_ROUNDS[0]] = 'Libertadores — Oitavas (Ida)';
  world.roundLabels[LIBERTA_R16_ROUNDS[1]] = 'Libertadores — Oitavas (Volta)';
  world.roundLabels[CONTINENTAL_QF_ROUNDS[0]] = 'Continentais — Quartas (Ida)';
  world.roundLabels[CONTINENTAL_QF_ROUNDS[1]] = 'Continentais — Quartas (Volta)';
  world.roundLabels[CONTINENTAL_SF_ROUNDS[0]] = 'Continentais — Semifinal (Ida)';
  world.roundLabels[CONTINENTAL_SF_ROUNDS[1]] = 'Continentais — Semifinal (Volta)';
  world.roundLabels[CONTINENTAL_FINAL_ROUND] = 'Finais da Libertadores & Sul-Americana';

  // 5. Copa América (Seleções)
  buildNationalTournament(world, rng);
  NATIONAL_GROUP_ROUNDS.forEach((r, idx) => {
    world.roundLabels[r] = `Data FIFA: Copa América — Grupos (${idx + 1}/3)`;
  });
  world.roundLabels[NATIONAL_SF_ROUND] = 'Data FIFA: Copa América — Semifinal';
  world.roundLabels[NATIONAL_FINAL_ROUND] = 'Data FIFA: Final da Copa América';

  const allRounds = Object.keys(world.roundFixtureIds)
    .map(Number)
    .filter((r) => (world.roundFixtureIds[r]?.length ?? 0) > 0);
  world.totalRounds = Math.max(...allRounds, 75);
}

function copyFirstLegScores(world: WorldState, competitionId: string, stage: CupStage): void {
  const stageFixtures = Object.values(world.fixtures).filter(
    (f) => f.competitionId === competitionId && f.cupStage === stage,
  );
  const leg1ByPair = new Map<string, Fixture>();
  for (const f of stageFixtures) {
    if (f.leg === 1 && f.pairId) leg1ByPair.set(f.pairId, f);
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
}

function advanceStateBrackets(
  world: WorldState,
  completedRoundNumber: number,
  rng: Rng,
): void {
  if (completedRoundNumber < 5 || completedRoundNumber > 9) return;

  for (const meta of STATE_COMPETITIONS_META) {
    const comp = world.competitions[meta.id];
    if (!comp || !comp.groups) continue;

    // 6-team two-legged states (MG, RS, PR, SC) + Copa Verde (12 teams in 2 groups of 6)
    const isFiveRoundGroup =
      meta.id === 'est-mg' ||
      meta.id === 'est-rs' ||
      meta.id === 'est-pr' ||
      meta.id === 'est-sc' ||
      meta.id === 'est-cn';

    if (isFiveRoundGroup) {
      if (completedRoundNumber === 5 && !world.cupNextStageSeeded[`${meta.id}-SF`]) {
        world.cupNextStageSeeded[`${meta.id}-SF`] = true;
        if (meta.id === 'est-cn') {
          const stA = computeCompetitionGroupStandings(world, meta.id, 'A');
          const stB = computeCompetitionGroupStandings(world, meta.id, 'B');
          if (stA.length >= 2 && stB.length >= 2) {
            seedKnockoutPair(world, {
              competitionId: meta.id,
              stage: 'SEMIFINAL',
              pairIndex: 1,
              homeClubId: stB[1]!.clubId,
              awayClubId: stA[0]!.clubId,
              round1: 6,
              round2: 7,
              isSingleLeg: false,
            });
            seedKnockoutPair(world, {
              competitionId: meta.id,
              stage: 'SEMIFINAL',
              pairIndex: 2,
              homeClubId: stA[1]!.clubId,
              awayClubId: stB[0]!.clubId,
              round1: 6,
              round2: 7,
              isSingleLeg: false,
            });
          }
        } else {
          const st = computeCompetitionGroupStandings(world, meta.id, 'A');
          if (st.length >= 4) {
            seedKnockoutPair(world, {
              competitionId: meta.id,
              stage: 'SEMIFINAL',
              pairIndex: 1,
              homeClubId: st[3]!.clubId,
              awayClubId: st[0]!.clubId,
              round1: 6,
              round2: 7,
              isSingleLeg: false,
            });
            seedKnockoutPair(world, {
              competitionId: meta.id,
              stage: 'SEMIFINAL',
              pairIndex: 2,
              homeClubId: st[2]!.clubId,
              awayClubId: st[1]!.clubId,
              round1: 6,
              round2: 7,
              isSingleLeg: false,
            });
          }
        }
      } else if (completedRoundNumber === 6) {
        copyFirstLegScores(world, meta.id, 'SEMIFINAL');
      } else if (completedRoundNumber === 7 && !world.cupNextStageSeeded[`${meta.id}-FINAL`]) {
        world.cupNextStageSeeded[`${meta.id}-FINAL`] = true;
        const winners = Object.values(world.fixtures)
          .filter((f) => f.competitionId === meta.id && f.cupStage === 'SEMIFINAL' && f.leg === 2 && f.played)
          .map((f) => f.winnerClubId)
          .filter((id): id is string => Boolean(id));
        if (winners.length >= 2) {
          seedKnockoutPair(world, {
            competitionId: meta.id,
            stage: 'FINAL',
            pairIndex: 1,
            homeClubId: winners[0]!,
            awayClubId: winners[1]!,
            round1: 8,
            round2: 9,
            isSingleLeg: false,
          });
        }
      } else if (completedRoundNumber === 8) {
        copyFirstLegScores(world, meta.id, 'FINAL');
      } else if (completedRoundNumber === 9) {
        const finalFix = Object.values(world.fixtures).find(
          (f) => f.competitionId === meta.id && f.cupStage === 'FINAL' && f.leg === 2 && f.played,
        );
        if (finalFix?.winnerClubId) {
          comp.championClubId = finalFix.winnerClubId;
          const champ = world.clubs[finalFix.winnerClubId];
          if (champ) {
            world.news.unshift({
              id: `news-champ-${meta.id}-${world.seasonYear}`,
              round: completedRoundNumber,
              seasonYear: world.seasonYear,
              category: 'SEASON',
              title: `${champ.name} é campeão do ${meta.name}!`,
              body: `Com campanha sólida, ${champ.name} levantou a taça estadual/regional de ${world.seasonYear}.`,
              relatedClubIds: [champ.id],
            });
          }
        }
      }
      continue;
    }

    // 7-round single-leg states (SP, RJ, NE)
    if (completedRoundNumber === 7 && !world.cupNextStageSeeded[`${meta.id}-SF`]) {
      world.cupNextStageSeeded[`${meta.id}-SF`] = true;
      let sfPairs: Array<[string, string]> = [];
      if (meta.id === 'est-sp') {
        const stA = computeCompetitionGroupStandings(world, meta.id, 'A');
        const stB = computeCompetitionGroupStandings(world, meta.id, 'B');
        if (stA.length >= 2 && stB.length >= 2) {
          sfPairs = [
            [stA[0]!.clubId, stB[1]!.clubId],
            [stB[0]!.clubId, stA[1]!.clubId],
          ];
        }
      } else if (meta.id === 'est-rj') {
        const st = computeCompetitionGroupStandings(world, meta.id, 'A');
        if (st.length >= 4) {
          sfPairs = [
            [st[0]!.clubId, st[3]!.clubId],
            [st[1]!.clubId, st[2]!.clubId],
          ];
        }
      } else if (meta.id === 'est-ne') {
        const stA = computeCompetitionGroupStandings(world, meta.id, 'A');
        const stB = computeCompetitionGroupStandings(world, meta.id, 'B');
        const stC = computeCompetitionGroupStandings(world, meta.id, 'C');
        const seconds = [stA[1], stB[1], stC[1]].filter((x): x is StandingRow => Boolean(x));
        seconds.sort((a, b) => b.points - a.points || b.goalDifference - a.goalDifference);
        if (stA[0] && stB[0] && stC[0] && seconds[0]) {
          sfPairs = [
            [stA[0].clubId, seconds[0].clubId],
            [stB[0].clubId, stC[0].clubId],
          ];
        }
      }
      sfPairs.forEach(([h, a], idx) => {
        seedKnockoutPair(world, {
          competitionId: meta.id,
          stage: 'SEMIFINAL',
          pairIndex: idx + 1,
          homeClubId: h,
          awayClubId: a,
          round1: 8,
          isSingleLeg: true,
        });
      });
    } else if (completedRoundNumber === 8 && !world.cupNextStageSeeded[`${meta.id}-FINAL`]) {
      world.cupNextStageSeeded[`${meta.id}-FINAL`] = true;
      const winners = Object.values(world.fixtures)
        .filter((f) => f.competitionId === meta.id && f.cupStage === 'SEMIFINAL' && f.played)
        .map((f) => f.winnerClubId)
        .filter((id): id is string => Boolean(id));
      if (winners.length >= 2) {
        seedKnockoutPair(world, {
          competitionId: meta.id,
          stage: 'FINAL',
          pairIndex: 1,
          homeClubId: winners[0]!,
          awayClubId: winners[1]!,
          round1: 9,
          isSingleLeg: true,
        });
      }
    } else if (completedRoundNumber === 9) {
      const finalFix = Object.values(world.fixtures).find(
        (f) => f.competitionId === meta.id && f.cupStage === 'FINAL' && f.played,
      );
      if (finalFix?.winnerClubId) {
        comp.championClubId = finalFix.winnerClubId;
        const champ = world.clubs[finalFix.winnerClubId];
        if (champ) {
          world.news.unshift({
            id: `news-champ-${meta.id}-${world.seasonYear}`,
            round: completedRoundNumber,
            seasonYear: world.seasonYear,
            category: 'SEASON',
            title: `${champ.name} é campeão do ${meta.name}!`,
            body: `Festa estadual/regional! ${champ.name} venceu a decisão de ${world.seasonYear}.`,
            relatedClubIds: [champ.id],
          });
        }
      }
    }
  }
  void rng;
}

function advanceContinentalBrackets(
  world: WorldState,
  completedRoundNumber: number,
  rng: Rng,
): void {
  const tl = getContinentalTimeline(world);
  const { primaryId, secondaryId, groupRounds, r16Rounds, qfRounds, sfRounds, finalRound } = tl;

  // End of Group Stage -> seed Primary Oitavas & Secondary Quartas
  if (completedRoundNumber === groupRounds[5]) {
    const primary = world.competitions[primaryId];
    if (primary?.groups && !world.cupNextStageSeeded[`${primaryId}-OITAVAS`]) {
      world.cupNextStageSeeded[`${primaryId}-OITAVAS`] = true;
      const firsts: string[] = [];
      const seconds: string[] = [];
      for (const gKey of Object.keys(primary.groups)) {
        const st = computeCompetitionGroupStandings(world, primaryId, gKey);
        if (st[0]) firsts.push(st[0].clubId);
        if (st[1]) seconds.push(st[1].clubId);
      }
      const shuffledSeconds = rng.shuffle(seconds);
      for (let i = 0; i < firsts.length && i < shuffledSeconds.length; i++) {
        seedKnockoutPair(world, {
          competitionId: primaryId,
          stage: 'OITAVAS',
          pairIndex: i + 1,
          homeClubId: shuffledSeconds[i]!,
          awayClubId: firsts[i]!,
          round1: r16Rounds[0],
          round2: r16Rounds[1],
          isSingleLeg: false,
        });
      }
    }

    const secondary = world.competitions[secondaryId];
    if (secondary?.groups && !world.cupNextStageSeeded[`${secondaryId}-QUARTAS`]) {
      world.cupNextStageSeeded[`${secondaryId}-QUARTAS`] = true;
      const qualifiers: string[] = [];
      for (const gKey of Object.keys(secondary.groups)) {
        const st = computeCompetitionGroupStandings(world, secondaryId, gKey);
        if (st[0]) qualifiers.push(st[0].clubId);
        if (st[1]) qualifiers.push(st[1].clubId);
      }
      for (let i = 0; i + 1 < qualifiers.length; i += 2) {
        seedKnockoutPair(world, {
          competitionId: secondaryId,
          stage: 'QUARTAS',
          pairIndex: i / 2 + 1,
          homeClubId: qualifiers[i + 1]!,
          awayClubId: qualifiers[i]!,
          round1: qfRounds[0],
          round2: qfRounds[1],
          isSingleLeg: false,
        });
      }
    }
  }

  // Primary Oitavas (Libertadores / Champions League)
  if (completedRoundNumber === r16Rounds[0]) {
    copyFirstLegScores(world, primaryId, 'OITAVAS');
  }
  if (completedRoundNumber === r16Rounds[1] && !world.cupNextStageSeeded[`${primaryId}-QUARTAS`]) {
    world.cupNextStageSeeded[`${primaryId}-QUARTAS`] = true;
    const winners = Object.values(world.fixtures)
      .filter((f) => f.competitionId === primaryId && f.cupStage === 'OITAVAS' && f.leg === 2 && f.played)
      .map((f) => f.winnerClubId)
      .filter((id): id is string => Boolean(id));
    for (let i = 0; i + 1 < winners.length; i += 2) {
      seedKnockoutPair(world, {
        competitionId: primaryId,
        stage: 'QUARTAS',
        pairIndex: i / 2 + 1,
        homeClubId: winners[i]!,
        awayClubId: winners[i + 1]!,
        round1: qfRounds[0],
        round2: qfRounds[1],
        isSingleLeg: false,
      });
    }
  }

  // Quartas
  if (completedRoundNumber === qfRounds[0]) {
    copyFirstLegScores(world, primaryId, 'QUARTAS');
    copyFirstLegScores(world, secondaryId, 'QUARTAS');
  }
  if (completedRoundNumber === qfRounds[1]) {
    for (const compId of [primaryId, secondaryId] as const) {
      if (world.cupNextStageSeeded[`${compId}-SEMIFINAL`]) continue;
      world.cupNextStageSeeded[`${compId}-SEMIFINAL`] = true;
      const winners = Object.values(world.fixtures)
        .filter((f) => f.competitionId === compId && f.cupStage === 'QUARTAS' && f.leg === 2 && f.played)
        .map((f) => f.winnerClubId)
        .filter((id): id is string => Boolean(id));
      for (let i = 0; i + 1 < winners.length; i += 2) {
        seedKnockoutPair(world, {
          competitionId: compId,
          stage: 'SEMIFINAL',
          pairIndex: i / 2 + 1,
          homeClubId: winners[i]!,
          awayClubId: winners[i + 1]!,
          round1: sfRounds[0],
          round2: sfRounds[1],
          isSingleLeg: false,
        });
      }
    }
  }

  // Semifinais
  if (completedRoundNumber === sfRounds[0]) {
    copyFirstLegScores(world, primaryId, 'SEMIFINAL');
    copyFirstLegScores(world, secondaryId, 'SEMIFINAL');
  }
  if (completedRoundNumber === sfRounds[1]) {
    for (const compId of [primaryId, secondaryId] as const) {
      if (world.cupNextStageSeeded[`${compId}-FINAL`]) continue;
      world.cupNextStageSeeded[`${compId}-FINAL`] = true;
      const winners = Object.values(world.fixtures)
        .filter((f) => f.competitionId === compId && f.cupStage === 'SEMIFINAL' && f.leg === 2 && f.played)
        .map((f) => f.winnerClubId)
        .filter((id): id is string => Boolean(id));
      if (winners.length >= 2) {
        seedKnockoutPair(world, {
          competitionId: compId,
          stage: 'FINAL',
          pairIndex: 1,
          homeClubId: winners[0]!,
          awayClubId: winners[1]!,
          round1: finalRound,
          isSingleLeg: true,
        });
      }
    }
  }

  // Finais (jogo único!)
  if (completedRoundNumber === finalRound) {
    for (const compId of [primaryId, secondaryId] as const) {
      const comp = world.competitions[compId];
      const finalFix = Object.values(world.fixtures).find(
        (f) => f.competitionId === compId && f.cupStage === 'FINAL' && f.played,
      );
      if (comp && finalFix?.winnerClubId) {
        comp.championClubId = finalFix.winnerClubId;
        const champ = world.clubs[finalFix.winnerClubId];
        if (champ) {
          world.news.unshift({
            id: `news-champ-${compId}-${world.seasonYear}`,
            round: completedRoundNumber,
            seasonYear: world.seasonYear,
            category: 'SEASON',
            title: `${champ.name} conquista a ${comp.name}!`,
            body: `Glória continental! ${champ.name} venceu a grande final da ${comp.name} ${world.seasonYear}.`,
            relatedClubIds: [champ.id],
          });
        }
      }
    }
  }
}

function advanceNationalBrackets(
  world: WorldState,
  completedRoundNumber: number,
): void {
  const comp = world.competitions['copa-america'];
  if (!comp) return;

  if (completedRoundNumber === NATIONAL_GROUP_ROUNDS[2] && !world.cupNextStageSeeded['ca-SF']) {
    world.cupNextStageSeeded['ca-SF'] = true;
    const stA = computeCompetitionGroupStandings(world, 'copa-america', 'A');
    const stB = computeCompetitionGroupStandings(world, 'copa-america', 'B');
    if (stA.length >= 2 && stB.length >= 2) {
      seedKnockoutPair(world, {
        competitionId: 'copa-america',
        stage: 'SEMIFINAL',
        pairIndex: 1,
        homeClubId: stA[0]!.clubId,
        awayClubId: stB[1]!.clubId,
        round1: NATIONAL_SF_ROUND,
        isSingleLeg: true,
        isNationalMatch: true,
      });
      seedKnockoutPair(world, {
        competitionId: 'copa-america',
        stage: 'SEMIFINAL',
        pairIndex: 2,
        homeClubId: stB[0]!.clubId,
        awayClubId: stA[1]!.clubId,
        round1: NATIONAL_SF_ROUND,
        isSingleLeg: true,
        isNationalMatch: true,
      });
    }
  } else if (completedRoundNumber === NATIONAL_SF_ROUND && !world.cupNextStageSeeded['ca-FINAL']) {
    world.cupNextStageSeeded['ca-FINAL'] = true;
    const winners = Object.values(world.fixtures)
      .filter((f) => f.competitionId === 'copa-america' && f.cupStage === 'SEMIFINAL' && f.played)
      .map((f) => f.winnerClubId)
      .filter((id): id is string => Boolean(id));
    if (winners.length >= 2) {
      seedKnockoutPair(world, {
        competitionId: 'copa-america',
        stage: 'FINAL',
        pairIndex: 1,
        homeClubId: winners[0]!,
        awayClubId: winners[1]!,
        round1: NATIONAL_FINAL_ROUND,
        isSingleLeg: true,
        isNationalMatch: true,
      });
    }
  } else if (completedRoundNumber === NATIONAL_FINAL_ROUND) {
    const finalFix = Object.values(world.fixtures).find(
      (f) => f.competitionId === 'copa-america' && f.cupStage === 'FINAL' && f.played,
    );
    if (finalFix?.winnerClubId) {
      comp.championClubId = finalFix.winnerClubId;
      const champ = world.nationalTeams[finalFix.winnerClubId];
      if (champ) {
        world.news.unshift({
          id: `news-champ-ca-${world.seasonYear}`,
          round: completedRoundNumber,
          seasonYear: world.seasonYear,
          category: 'SEASON',
          title: `${champ.name} vence a Copa América ${world.seasonYear}!`,
          body: `Título continental de seleções! A ${champ.name} levantou o troféu.`,
        });
      }
    }
  }
}

export function advanceCupBracketIfStageCompleted(
  world: WorldState,
  completedRoundNumber: number,
  rng: Rng,
): void {
  advanceStateBrackets(world, completedRoundNumber, rng);
  advanceContinentalBrackets(world, completedRoundNumber, rng);
  advanceNationalBrackets(world, completedRoundNumber);

  const cupSlots = getCupTimelineSlots(world);
  const slot = cupSlots.find(
    (s) => s.roundNumber === completedRoundNumber,
  );
  if (!slot) return;

  if (slot.isTwoLegged && slot.leg === 1) {
    copyFirstLegScores(world, 'copa-do-brasil', slot.cupStage);
    return;
  }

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
  const cupName = world.competitions['copa-do-brasil']?.name ?? 'Copa do Brasil';
  if (!nextStage || winners.length < 2) {
    if (slot.cupStage === 'FINAL' && winners[0]) {
      const comp = world.competitions['copa-do-brasil'];
      if (comp) comp.championClubId = winners[0];
      const champ = world.clubs[winners[0]];
      if (champ) {
        world.news.unshift({
          id: `news-cdb-champ-${world.seasonYear}`,
          round: completedRoundNumber,
          seasonYear: world.seasonYear,
          category: 'SEASON',
          title: `${champ.name} é campeão da ${cupName} ${world.seasonYear}!`,
          body: `Campanha histórica do ${champ.name} conquista o título nacional da ${cupName}.`,
          relatedClubIds: [champ.id],
        });
      }
    }
    return;
  }

  if (!world.cupNextStageSeeded[`cdb-${nextStage}`]) {
    seedCupStageFixtures(world, nextStage, winners, rng);
    world.news.unshift({
      id: `news-cdb-draw-${world.seasonYear}-${nextStage}`,
      round: completedRoundNumber,
      seasonYear: world.seasonYear,
      category: 'SEASON',
      title: `${cupName}: ${CUP_STAGE_LABELS[nextStage]} definida`,
      body: `${winners.length} clubes avançaram para a fase ${CUP_STAGE_LABELS[nextStage]}.`,
    });
  }
}
