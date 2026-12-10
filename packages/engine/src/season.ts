import type {
  DivisionId,
  Manager,
  MatchLiveState,
  Player,
  SeasonAwardsRecord,
  SeasonChampionRecord,
  WorldState,
} from '@footbras/shared';
import {
  advanceCupBracketIfStageCompleted,
  buildSeasonSchedule,
  STATE_COMPETITIONS_META,
} from './calendar.js';
import {
  evaluateRoundCareerEvents,
  resolvePendingJobOfferConflicts,
} from './career.js';
import {
  advanceStadiumUpgrades,
  applySponsorRoundPayouts,
  evolveYouthAcademiesEndOfSeason,
} from './club-management.js';
import { applyRoundFinances } from './finances.js';
import {
  autoCallUpNationalTeam,
  autoPickLineup,
  ensureValidLineup,
  ensureValidNationalLineup,
  getClubPlayers,
} from './lineup.js';
import { createMatchLiveState, stepMatchMinute } from './match-engine.js';
import type { Rng } from './rng.js';
import {
  computeDivisionStandings,
  computeGoldenBallRanking,
  computeTopAssisters,
  computeTopScorers,
} from './standings.js';
import {
  processExpiredLoans,
  resolvePendingAIOffers,
  runAITransfers,
} from './transfers.js';

export function startRoundLiveMatches(
  world: WorldState,
  rng: Rng,
): Record<string, MatchLiveState> {
  const fixtureIds = world.roundFixtureIds[world.currentRound] ?? [];
  const matches: Record<string, MatchLiveState> = {};

  for (const fid of fixtureIds) {
    const fixture = world.fixtures[fid];
    if (!fixture || fixture.played) continue;

    if (fixture.isNationalMatch) {
      const homeNt = world.nationalTeams[fixture.homeClubId];
      const awayNt = world.nationalTeams[fixture.awayClubId];
      if (!homeNt || !awayNt) continue;

      ensureValidNationalLineup(homeNt, world);
      ensureValidNationalLineup(awayNt, world);

      matches[fid] = createMatchLiveState(fixture, homeNt, awayNt, world.players, rng);
    } else {
      const home = world.clubs[fixture.homeClubId];
      const away = world.clubs[fixture.awayClubId];
      if (!home || !away) continue;

      ensureValidLineup(home, world, rng);
      ensureValidLineup(away, world, rng);

      matches[fid] = createMatchLiveState(fixture, home, away, world.players, rng);
    }
  }

  return matches;
}

export function simulateFullRoundInstant(
  world: WorldState,
  managers: Record<string, Manager>,
  rng: Rng,
): Record<string, MatchLiveState> {
  const matches = startRoundLiveMatches(world, rng);
  const humanClubIds = new Set(
    Object.values(managers)
      .filter((m) => !m.aiTakeover && m.clubId)
      .map((m) => m.clubId!),
  );
  const humanNtIds = new Set(
    Object.values(managers)
      .filter((m) => !m.aiTakeover && m.nationalTeamId)
      .map((m) => m.nationalTeamId!),
  );

  for (const match of Object.values(matches)) {
    const home = match.isNationalMatch
      ? world.nationalTeams[match.home.clubId]!
      : world.clubs[match.home.clubId]!;
    const away = match.isNationalMatch
      ? world.nationalTeams[match.away.clubId]!
      : world.clubs[match.away.clubId]!;
    const humanSet = match.isNationalMatch ? humanNtIds : humanClubIds;
    const aiSides = {
      home: !humanSet.has(home.id),
      away: !humanSet.has(away.id),
    };
    while (!match.finished) {
      stepMatchMinute(match, home, away, world.players, rng, aiSides);
    }
  }

  finalizeRound(world, managers, matches, rng);
  return matches;
}

export function finalizeRound(
  world: WorldState,
  managers: Record<string, Manager>,
  completedMatches: Record<string, MatchLiveState>,
  rng: Rng,
): void {
  const matchList = Object.values(completedMatches);

  for (const match of matchList) {
    const fixture = world.fixtures[match.fixtureId];
    if (!fixture) continue;

    fixture.played = true;
    fixture.homeGoals = match.homeGoals;
    fixture.awayGoals = match.awayGoals;
    fixture.penaltyShootout = match.penaltyShootout;
    fixture.winnerClubId = match.winnerClubId ?? null;

    if (!match.isNationalMatch) {
      const home = world.clubs[fixture.homeClubId];
      const away = world.clubs[fixture.awayClubId];
      if (home && away) {
        if (match.homeGoals > match.awayGoals) {
          home.boardConfidence = Math.min(100, home.boardConfidence + 2);
          away.boardConfidence = Math.max(10, away.boardConfidence - 2);
        } else if (match.awayGoals > match.homeGoals) {
          away.boardConfidence = Math.min(100, away.boardConfidence + 3);
          home.boardConfidence = Math.max(10, home.boardConfidence - 3);
        }
      }
    }
  }

  const playedPlayerIds = new Set<string>();
  const playedClubIds = new Set<string>();
  for (const match of matchList) {
    if (!match.isNationalMatch) {
      playedClubIds.add(match.home.clubId);
      playedClubIds.add(match.away.clubId);
    }
    for (const id of match.home.onPitch) if (id) playedPlayerIds.add(id);
    for (const id of match.home.usedBench) if (id) playedPlayerIds.add(id);
    for (const id of match.home.sentOff) if (id) playedPlayerIds.add(id);
    for (const id of match.home.injuredOut) if (id) playedPlayerIds.add(id);
    for (const id of match.away.onPitch) if (id) playedPlayerIds.add(id);
    for (const id of match.away.usedBench) if (id) playedPlayerIds.add(id);
    for (const id of match.away.sentOff) if (id) playedPlayerIds.add(id);
    for (const id of match.away.injuredOut) if (id) playedPlayerIds.add(id);
  }

  for (const player of Object.values(world.players)) {
    const playedThisRound = playedPlayerIds.has(player.id);
    // Only decrement suspensions/injuries for players who DID NOT play this round
    // (otherwise a red card / 3rd yellow / 1-match injury earned THIS round would be cleared immediately!)
    if (!playedThisRound) {
      if (player.suspendedMatches > 0 && player.clubId && playedClubIds.has(player.clubId)) {
        player.suspendedMatches = Math.max(0, player.suspendedMatches - 1);
      }
      if (player.injuredMatches > 0) {
        player.injuredMatches = Math.max(0, player.injuredMatches - 1);
      }
    }
    // Players who played recover less than players who rested on the bench/reserves
    const club = player.clubId ? world.clubs[player.clubId] : undefined;
    const fisicoBonus = club?.trainingFocus === 'FISICO' ? 12 : 0;
    const recovery = (playedThisRound ? 25 : 38) + fisicoBonus;
    player.energy = Math.min(100, Math.round((player.energy + recovery) * 10) / 10);

    // Weekly JOVENS training focus: gives U22 players a chance to develop mid-season
    if (club?.trainingFocus === 'JOVENS' && player.age <= 22 && player.strength < 90) {
      if (rng.chance(0.035)) {
        player.strength = Math.min(90, player.strength + 1);
        player.morale = Math.min(100, player.morale + 4);
      }
    }
  }

  applyRoundFinances(world, matchList);
  const clubMatches = matchList.filter((m) => !m.isNationalMatch);
  if (clubMatches.length > 0) {
    applySponsorRoundPayouts(world, clubMatches, rng);
    advanceStadiumUpgrades(world);
  }
  advanceCupBracketIfStageCompleted(world, world.currentRound, rng);

  // Resolve pending transfer offers (C1) and pending job offer conflicts (C6)
  resolvePendingAIOffers(world, rng);
  runAITransfers(world, managers, rng);
  resolvePendingJobOfferConflicts(world, managers, rng);

  let nextRound = world.currentRound + 1;
  while (
    nextRound <= world.totalRounds &&
    (world.roundFixtureIds[nextRound]?.length ?? 0) === 0
  ) {
    nextRound++;
  }

  if (nextRound > world.totalRounds) {
    world.seasonEnded = true;
    world.currentRound = world.totalRounds;
  } else {
    world.currentRound = nextRound;
  }

  // Return expired loans after round advances
  processExpiredLoans(world, managers);

  // Evaluate sackings, mid-season & end-of-season job offers, national team invites
  evaluateRoundCareerEvents(world, managers, rng);

  if (world.news.length > 100) {
    world.news = world.news.slice(0, 100);
  }

  const playedIds = new Set<string>();
  for (const m of matchList) {
    if (!m.isNationalMatch) {
      playedIds.add(m.home.clubId);
      playedIds.add(m.away.clubId);
    }
  }
  const humanClubIds = new Set(
    Object.values(managers)
      .filter((m) => !m.aiTakeover && m.clubId)
      .map((m) => m.clubId!),
  );
  for (const club of Object.values(world.clubs)) {
    // Do NOT auto-rewrite a human manager's lineup when someone is suspended/injured;
    // let the human manager choose who replaces them in the Squad screen!
    if (humanClubIds.has(club.id)) continue;
    if (club.isForeign && !playedIds.has(club.id)) continue;
    ensureValidLineup(club, world, rng);
  }
  for (const nt of Object.values(world.nationalTeams)) {
    ensureValidNationalLineup(nt, world);
  }
}

export function advanceToNextSeason(
  world: WorldState,
  managers: Record<string, Manager>,
  rng: Rng,
): SeasonChampionRecord {
  const isEurope = world.worldMode === 'EUROPE';
  const standA = computeDivisionStandings(world, 'A');
  const standB = isEurope ? [] : computeDivisionStandings(world, 'B');
  const standC = isEurope ? [] : computeDivisionStandings(world, 'C');
  const standD = isEurope ? [] : computeDivisionStandings(world, 'D');

  const cupFinal = Object.values(world.fixtures).find(
    (f) =>
      f.competitionId === 'copa-do-brasil' &&
      f.cupStage === 'FINAL' &&
      f.winnerClubId,
  );
  const libChampId = world.competitions['libertadores']?.championClubId ?? '';
  const sulaChampId = world.competitions['sul-americana']?.championClubId ?? '';
  const clChampId = world.competitions['champions-league']?.championClubId ?? '';
  const elChampId = world.competitions['europa-league']?.championClubId ?? '';
  const caChampId = world.competitions['copa-america']?.championClubId ?? '';

  const champA = standA[0]?.clubId ?? '';
  const champB = standB[0]?.clubId ?? '';
  const champC = standC[0]?.clubId ?? '';
  const champD = standD[0]?.clubId ?? '';
  const champCup = cupFinal?.winnerClubId ?? '';

  const stateChampions: Record<string, string> = {};
  const stateChampIds = new Set<string>();
  if (!isEurope) {
    for (const meta of STATE_COMPETITIONS_META) {
      const cid = world.competitions[meta.id]?.championClubId;
      if (cid && world.clubs[cid]) {
        stateChampions[meta.name] = world.clubs[cid]!.name;
        stateChampIds.add(cid);
      }
    }
  }

  // Compute Individual Season Awards BEFORE resetting player season stats
  const topScorerRow = computeTopScorers(world, 1)[0];
  const topAssisterRow = computeTopAssisters(world, 1)[0];
  const goldenBallRow = computeGoldenBallRanking(world, 1)[0];
  const bestManagerClubId = clChampId || libChampId || champA;
  const bestHumanManager = Object.values(managers).find(
    (m) => m.clubId && (m.clubId === bestManagerClubId || m.clubId === champA || m.clubId === champCup),
  );
  const awards: SeasonAwardsRecord = {
    topScorer: topScorerRow
      ? {
          playerName: topScorerRow.playerName,
          clubName: topScorerRow.clubName,
          goals: topScorerRow.goals,
        }
      : undefined,
    topAssister: topAssisterRow
      ? {
          playerName: topAssisterRow.playerName,
          clubName: topAssisterRow.clubName,
          assists: topAssisterRow.assists,
        }
      : undefined,
    goldenBall: goldenBallRow
      ? {
          playerName: goldenBallRow.playerName,
          clubName: goldenBallRow.clubName,
          score: goldenBallRow.score,
          position: goldenBallRow.position,
        }
      : undefined,
    bestManager: bestHumanManager
      ? {
          name: bestHumanManager.name,
          clubName: (bestHumanManager.clubId && world.clubs[bestHumanManager.clubId]?.name) || 'N/D',
        }
      : champA && world.clubs[champA]
        ? {
            name: `Técnico (${world.clubs[champA]!.shortName})`,
            clubName: world.clubs[champA]!.name,
          }
        : undefined,
  };

  const record: SeasonChampionRecord = {
    seasonYear: world.seasonYear,
    serieA: world.clubs[champA]?.name ?? 'N/D',
    serieB: isEurope ? '—' : (world.clubs[champB]?.name ?? 'N/D'),
    serieC: isEurope ? '—' : (world.clubs[champC]?.name ?? 'N/D'),
    serieD: isEurope ? '—' : (world.clubs[champD]?.name ?? 'N/D'),
    copaDoBrasil: world.clubs[champCup]?.name ?? 'N/D',
    libertadores: libChampId ? world.clubs[libChampId]?.name : undefined,
    sulAmericana: sulaChampId ? world.clubs[sulaChampId]?.name : undefined,
    championsLeague: clChampId ? world.clubs[clChampId]?.name : undefined,
    europaLeague: elChampId ? world.clubs[elChampId]?.name : undefined,
    copaAmerica: caChampId ? world.nationalTeams[caChampId]?.name : undefined,
    stateChampions,
    awards,
  };
  world.championsHistory.unshift(record);

  // Update manager titles & prestige
  for (const manager of Object.values(managers)) {
    let won = 0;
    if (manager.clubId) {
      if (
        manager.clubId === champA ||
        manager.clubId === champB ||
        manager.clubId === champC ||
        manager.clubId === champD ||
        manager.clubId === champCup ||
        manager.clubId === libChampId ||
        manager.clubId === sulaChampId ||
        manager.clubId === clChampId ||
        manager.clubId === elChampId
      ) {
        won++;
        manager.prestige += 15;
      }
      if (stateChampIds.has(manager.clubId)) {
        won++;
        manager.prestige += 6;
      }
    }
    if (manager.nationalTeamId && manager.nationalTeamId === caChampId) {
      won++;
      manager.prestige += 18;
    }
    manager.titlesWon += won;
  }

  // End-of-season prize money
  const prizeBase: Record<DivisionId, number> = {
    A: isEurope ? 42_000_000 : 18_000_000,
    B: 6_000_000,
    C: 2_500_000,
    D: 1_200_000,
  };
  const standingsByDiv: Record<DivisionId, typeof standA> = {
    A: standA,
    B: standB,
    C: standC,
    D: standD,
  };

  for (const div of (isEurope ? (['A'] as const) : (['A', 'B', 'C', 'D'] as const))) {
    const table = standingsByDiv[div];
    table.forEach((row, idx) => {
      const club = world.clubs[row.clubId];
      if (!club) return;
      const factor = Math.max(0.2, 1 - idx * 0.045);
      club.cash += Math.round(prizeBase[div] * factor);
    });
  }

  if (libChampId && world.clubs[libChampId]) {
    world.clubs[libChampId]!.cash += 25_000_000;
  }
  if (sulaChampId && world.clubs[sulaChampId]) {
    world.clubs[sulaChampId]!.cash += 10_000_000;
  }
  if (clChampId && world.clubs[clChampId]) {
    world.clubs[clChampId]!.cash += 60_000_000;
  }
  if (elChampId && world.clubs[elChampId]) {
    world.clubs[elChampId]!.cash += 25_000_000;
  }

  // Compute next-season continental qualifiers
  if (isEurope) {
    const clQualifiers: string[] = [];
    const pushUniqueCl = (id: string) => {
      const c = world.clubs[id];
      if (c && !c.isForeign && !clQualifiers.includes(id) && clQualifiers.length < 4) {
        clQualifiers.push(id);
      }
    };
    if (clChampId) pushUniqueCl(clChampId);
    if (elChampId) pushUniqueCl(elChampId);
    for (const row of standA) {
      pushUniqueCl(row.clubId);
    }
    world.nextSeasonLibertadoresIds = clQualifiers;
    const clSet = new Set(clQualifiers);
    world.nextSeasonSulAmericanaIds = standA
      .map((r) => r.clubId)
      .filter((id) => !clSet.has(id))
      .slice(0, 4);
  } else {
    const libertaQualifiers: string[] = [];
    const pushUniqueLiberta = (id: string) => {
      const c = world.clubs[id];
      if (c && !c.isForeign && !libertaQualifiers.includes(id) && libertaQualifiers.length < 8) {
        libertaQualifiers.push(id);
      }
    };
    if (libChampId) pushUniqueLiberta(libChampId);
    if (sulaChampId) pushUniqueLiberta(sulaChampId);
    if (champCup) pushUniqueLiberta(champCup);
    for (const row of standA) {
      pushUniqueLiberta(row.clubId);
    }
    world.nextSeasonLibertadoresIds = libertaQualifiers;

    const libSet = new Set(libertaQualifiers);
    world.nextSeasonSulAmericanaIds = standA
      .map((r) => r.clubId)
      .filter((id) => !libSet.has(id))
      .slice(0, 8);

    // Promotion & Relegation (top 4 up, bottom 4 down)
    const swapPromotionRelegation = (
      upperTable: typeof standA,
      upperDiv: DivisionId,
      lowerTable: typeof standA,
      lowerDiv: DivisionId,
    ) => {
      const relegated = upperTable.slice(-4);
      const promoted = lowerTable.slice(0, 4);

      for (const r of relegated) {
        const club = world.clubs[r.clubId];
        if (club) {
          club.division = lowerDiv;
          club.leagueName = `Brasileirão Série ${lowerDiv}`;
          club.reputation = Math.max(35, club.reputation - 2);
        }
      }
      for (const p of promoted) {
        const club = world.clubs[p.clubId];
        if (club) {
          club.division = upperDiv;
          club.leagueName = `Brasileirão Série ${upperDiv}`;
          club.reputation = Math.min(98, club.reputation + 2);
        }
      }
    };

    swapPromotionRelegation(standA, 'A', standB, 'B');
    swapPromotionRelegation(standB, 'B', standC, 'C');
    swapPromotionRelegation(standC, 'C', standD, 'D');
  }

  // Cancel any leftover pending offers and refund reservedFunds (only if currently reserved)
  for (const offer of Object.values(world.offers)) {
    if (offer.status === 'PENDING') {
      const buyer = world.clubs[offer.fromClubId];
      if (buyer && offer.awaitingClubId !== offer.fromClubId) {
        buyer.reservedFunds = Math.max(0, buyer.reservedFunds - offer.amount);
      }
      offer.status = 'CANCELLED';
      offer.resolutionNote = 'Expirada na virada da temporada.';
    }
  }

  // Age players, evolve youth, retire veterans >= 38, reset season stats
  const retiredIds: string[] = [];
  for (const player of Object.values(world.players)) {
    player.age += 1;
    player.goalsSeason = 0;
    player.assistsSeason = 0;
    player.yellowCards = 0;
    player.redCards = 0;
    player.suspendedMatches = 0;
    player.injuredMatches = 0;
    player.energy = 100;

    if (player.age >= 38) {
      retiredIds.push(player.id);
      continue;
    }

    if (player.age <= 23) {
      player.strength = Math.min(96, player.strength + rng.int(0, 2));
    } else if (player.age >= 32) {
      player.strength = Math.max(40, player.strength - rng.int(1, 2));
    }
  }

  for (const rid of retiredIds) {
    const old = world.players[rid];
    const clubId = old?.clubId ?? null;
    delete world.players[rid];

    if (clubId && world.clubs[clubId]) {
      const club = world.clubs[clubId]!;
      const youth: Player = {
        id: `base-${world.seasonYear + 1}-${club.id}-${rng.int(1000, 9999)}`,
        name: `${old?.name.split(' ')[0] ?? 'Lucas'} Júnior`,
        clubId: club.id,
        nationality: club.country ?? 'BR',
        position: old?.position ?? 'MEI',
        age: rng.int(17, 19),
        strength: Math.max(45, Math.min(72, club.reputation - rng.int(14, 24))),
        traits: ['VELOCIDADE'],
        energy: 100,
        morale: 80,
        salary: 6000,
        marketValue: 450_000,
        yellowCards: 0,
        redCards: 0,
        suspendedMatches: 0,
        injuredMatches: 0,
        listedForSale: false,
        goalsSeason: 0,
        assistsSeason: 0,
        isYouthAcademy: true,
      };
      world.players[youth.id] = youth;
    }
  }

  world.seasonYear += 1;
  processExpiredLoans(world, managers);
  evolveYouthAcademiesEndOfSeason(world, rng);
  buildSeasonSchedule(world, rng);

  for (const club of Object.values(world.clubs)) {
    if (getClubPlayers(club.id, world.players).length < 15) {
      ensureValidLineup(club, world, rng);
    } else {
      const picked = autoPickLineup(club, world.players);
      club.lineup = picked.lineup;
      club.bench = picked.bench;
    }
    club.boardConfidence = 75;
  }

  // Re-call-up AI national teams for the new season
  for (const nt of Object.values(world.nationalTeams)) {
    if (!nt.managerId) {
      autoCallUpNationalTeam(nt, world.players);
    } else {
      ensureValidNationalLineup(nt, world);
    }
  }

  const leagueTitle = isEurope ? (world.primaryLeagueName ?? 'Liga') : 'Série A';
  const continentalSummary = isEurope
    ? record.championsLeague
      ? ` Champions League: ${record.championsLeague}.`
      : ''
    : record.libertadores
      ? ` Libertadores: ${record.libertadores}.`
      : '';
  const awardsSummary = record.awards?.goldenBall
    ? ` Bola de Ouro: ${record.awards.goldenBall.playerName} (${record.awards.goldenBall.clubName}).`
    : '';

  world.news.unshift({
    id: `news-new-season-${world.seasonYear}`,
    round: 1,
    seasonYear: world.seasonYear,
    category: 'SEASON',
    title: `Início da Temporada ${world.seasonYear}!`,
    body: `Campeão anterior (${leagueTitle}): ${record.serieA}. Copa: ${record.copaDoBrasil}.${continentalSummary}${awardsSummary} Novos confrontos definidos!`,
  });

  return record;
}
