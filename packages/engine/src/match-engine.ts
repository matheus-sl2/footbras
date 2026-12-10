import type {
  ClubTactics,
  Fixture,
  MatchEvent,
  MatchLiveState,
  MatchTeamLiveState,
  PenaltyShootout,
  Player,
  Position,
  TrainingFocus,
} from '@footbras/shared';
import {
  arrangeLineupForFormation,
  FORMATION_LAYOUT,
  getPositionCompatibility,
} from './lineup.js';
import type { Rng } from './rng.js';

export interface TeamLike {
  id: string;
  name: string;
  shortName: string;
  reputation: number;
  stadiumCapacity: number;
  stadiumLevel?: number;
  ticketPrice: number;
  lineup: string[];
  bench: string[];
  tactics: ClubTactics;
  trainingFocus?: TrainingFocus;
  captainId?: string | null;
  penaltyTakerId?: string | null;
}

export interface SectorStrengths {
  gol: number;
  def: number;
  mid: number;
  atk: number;
  overall: number;
}

function effectivePlayerPower(player: Player): number {
  const energyFactor = 0.65 + 0.35 * (Math.max(15, player.energy) / 100);
  const moraleFactor = 0.92 + 0.16 * (player.morale / 100);
  const starBonus = player.traits.includes('ESTRELA') ? 1.06 : 1.0;
  return player.strength * energyFactor * moraleFactor * starBonus;
}

export function calculateTeamSectorStrengths(
  team: MatchTeamLiveState,
  players: Record<string, Player>,
  isHome: boolean,
  clubMeta?: Pick<TeamLike, 'trainingFocus' | 'captainId'>,
): SectorStrengths {
  const layout = FORMATION_LAYOUT[team.tactics.formation];
  const onPitchEntries = team.onPitch
    .map((id, idx) => ({
      player: players[id],
      slotPos: layout[idx]?.position ?? players[id]?.position ?? 'MEI',
    }))
    .filter((e): e is { player: Player; slotPos: Position } => Boolean(e.player));

  let golSum = 0;
  let golCount = 0;
  let defSum = 0;
  let defCount = 0;
  let midSum = 0;
  let midCount = 0;
  let atkSum = 0;
  let atkCount = 0;

  for (const { player: p, slotPos } of onPitchEntries) {
    const compat = getPositionCompatibility(p.position, slotPos).factor;
    const base = effectivePlayerPower(p) * compat;
    if (slotPos === 'GOL') {
      const traitBoost = p.traits.includes('DEFESA') ? 1.08 : 1.0;
      golSum += base * traitBoost;
      golCount++;
    } else if (slotPos === 'ZAG' || slotPos === 'LAT') {
      const traitBoost = p.traits.includes('DESARME') ? 1.06 : 1.0;
      defSum += base * traitBoost;
      defCount++;
    } else if (slotPos === 'MEI') {
      const traitBoost =
        p.traits.includes('ARMACAO') || p.traits.includes('PASSE') ? 1.06 : 1.0;
      midSum += base * traitBoost;
      midCount++;
    } else if (slotPos === 'ATA') {
      const traitBoost =
        p.traits.includes('FINALIZACAO') || p.traits.includes('VELOCIDADE')
          ? 1.07
          : 1.0;
      atkSum += base * traitBoost;
      atkCount++;
    }
  }

  let gol = golCount > 0 ? golSum / golCount : 32;
  let def = defCount > 0 ? defSum / defCount : 45;
  let mid = midCount > 0 ? midSum / midCount : 45;
  let atk = atkCount > 0 ? atkSum / atkCount : 45;

  const missingPlayers = Math.max(0, 11 - onPitchEntries.length);
  if (missingPlayers > 0) {
    // Progressive disadvantage: 1 sent off ≈ -10%, 2 ≈ -24%, 3 ≈ -42%, 4+ ≈ -55%
    const penalty = Math.max(
      0.45,
      1 - missingPlayers * 0.085 - missingPlayers * missingPlayers * 0.018,
    );
    def *= penalty;
    mid *= penalty;
    atk *= penalty;
  }

  if (team.tactics.style === 'OFENSIVO') {
    atk *= 1.11;
    mid *= 1.02;
    def *= 0.91;
  } else if (team.tactics.style === 'DEFENSIVO') {
    def *= 1.12;
    gol *= 1.04;
    atk *= 0.89;
  }

  if (team.tactics.marking === 'PESADA') {
    def *= 1.05;
    mid *= 1.03;
  } else if (team.tactics.marking === 'LEVE') {
    def *= 0.97;
  }

  if (isHome) {
    gol *= 1.03;
    def *= 1.04;
    mid *= 1.05;
    atk *= 1.06;
  }

  // Weekly training focus & captain leadership bonuses
  if (clubMeta?.trainingFocus === 'ATAQUE') {
    atk *= 1.03;
  } else if (clubMeta?.trainingFocus === 'DEFESA') {
    def *= 1.03;
    gol *= 1.02;
  }
  if (clubMeta?.captainId && team.onPitch.includes(clubMeta.captainId)) {
    const cap = players[clubMeta.captainId];
    const leadMult = cap?.traits.includes('ESTRELA') ? 1.025 : 1.018;
    gol *= leadMult;
    def *= leadMult;
    mid *= leadMult;
    atk *= leadMult;
  }

  const overall = gol * 0.15 + def * 0.28 + mid * 0.30 + atk * 0.27;
  return { gol, def, mid, atk, overall };
}

export function createMatchLiveState(
  fixture: Fixture,
  homeClub: TeamLike,
  awayClub: TeamLike,
  players: Record<string, Player>,
  rng: Rng,
): MatchLiveState {
  const lvl = Math.max(1, Math.min(5, homeClub.stadiumLevel ?? 1));
  const lvlOccupancyBonus = (lvl - 1) * 0.04;
  const idealPrice = 55 + (lvl - 1) * 11;
  const pricePenalty = Math.max(
    -0.28,
    Math.min(0.16, (idealPrice - homeClub.ticketPrice) * 0.0028),
  );
  const occupancyBase =
    0.36 +
    (homeClub.reputation / 100) * 0.40 +
    lvlOccupancyBonus +
    pricePenalty +
    rng.next() * 0.14;
  const occupancy = Math.min(0.98, Math.max(0.15, occupancyBase));
  const attendance = Math.round(homeClub.stadiumCapacity * occupancy);
  const ticketRevenue = fixture.isNationalMatch ? 0 : attendance * homeClub.ticketPrice;

  const createTeamLive = (club: TeamLike): MatchTeamLiveState => ({
    clubId: club.id,
    onPitch: [...club.lineup],
    bench: club.bench.filter((id) => Boolean(players[id])),
    usedBench: [],
    sentOff: [],
    injuredOut: [],
    yellowCarded: [],
    substitutionsMade: 0,
    tactics: { ...club.tactics },
  });

  return {
    fixtureId: fixture.id,
    competitionId: fixture.competitionId,
    cupStage: fixture.cupStage,
    leg: fixture.leg,
    isSingleLeg: fixture.isSingleLeg,
    isNationalMatch: fixture.isNationalMatch,
    firstLegHomeGoals: fixture.firstLegHomeGoals,
    firstLegAwayGoals: fixture.firstLegAwayGoals,
    minute: 0,
    homeGoals: 0,
    awayGoals: 0,
    home: createTeamLive(homeClub),
    away: createTeamLive(awayClub),
    events: [],
    finished: false,
    attendance,
    ticketRevenue,
  };
}

function pickWeightedScorer(
  onPitch: string[],
  players: Record<string, Player>,
  rng: Rng,
): Player | null {
  const candidates = onPitch
    .map((id) => players[id])
    .filter((p): p is Player => Boolean(p) && p.position !== 'GOL');
  if (candidates.length === 0) return null;

  const weights = candidates.map((p) => {
    let w = p.position === 'ATA' ? 6 : p.position === 'MEI' ? 3 : 1;
    if (p.traits.includes('FINALIZACAO')) w *= 1.5;
    if (p.traits.includes('CABECEIO')) w *= 1.25;
    if (p.traits.includes('ESTRELA')) w *= 1.3;
    return w;
  });

  const total = weights.reduce((a, b) => a + b, 0);
  let roll = rng.next() * total;
  for (let i = 0; i < candidates.length; i++) {
    roll -= weights[i]!;
    if (roll <= 0) return candidates[i]!;
  }
  return candidates[candidates.length - 1]!;
}

function pickAssister(
  onPitch: string[],
  scorerId: string,
  players: Record<string, Player>,
  rng: Rng,
): Player | null {
  const candidates = onPitch
    .map((id) => players[id])
    .filter((p): p is Player => Boolean(p) && p.id !== scorerId && p.position !== 'GOL');
  if (candidates.length === 0 || rng.chance(0.25)) return null;

  const weights = candidates.map((p) => {
    let w = p.position === 'MEI' ? 5 : p.position === 'LAT' ? 3 : p.position === 'ATA' ? 2.5 : 0.8;
    if (p.traits.includes('ARMACAO') || p.traits.includes('PASSE')) w *= 1.45;
    return w;
  });

  const total = weights.reduce((a, b) => a + b, 0);
  let roll = rng.next() * total;
  for (let i = 0; i < candidates.length; i++) {
    roll -= weights[i]!;
    if (roll <= 0) return candidates[i]!;
  }
  return null;
}

function pickCardCandidate(
  onPitch: string[],
  players: Record<string, Player>,
  rng: Rng,
): Player | null {
  const candidates = onPitch
    .map((id) => players[id])
    .filter((p): p is Player => Boolean(p));
  if (candidates.length === 0) return null;

  const weights = candidates.map((p) =>
    p.position === 'ZAG' || p.position === 'LAT'
      ? 3.2
      : p.position === 'MEI'
        ? 2.0
        : p.position === 'ATA'
          ? 1.1
          : 0.3,
  );
  const total = weights.reduce((a, b) => a + b, 0);
  let roll = rng.next() * total;
  for (let i = 0; i < candidates.length; i++) {
    roll -= weights[i]!;
    if (roll <= 0) return candidates[i]!;
  }
  return candidates[0]!;
}

export function runAISubstitutionIfNeeded(
  match: MatchLiveState,
  side: 'home' | 'away',
  club: TeamLike,
  players: Record<string, Player>,
): MatchEvent | null {
  const team = side === 'home' ? match.home : match.away;
  if (team.substitutionsMade >= 5 || team.bench.length === 0) return null;

  const tiredOut = team.onPitch
    .map((id) => players[id])
    .filter((p): p is Player => Boolean(p) && p.position !== 'GOL')
    .sort((a, b) => a.energy - b.energy)[0];

  if (!tiredOut || tiredOut.energy > 65) return null;

  const replacement = team.bench
    .map((id) => players[id])
    .filter((p): p is Player => Boolean(p) && p.position !== 'GOL')
    .sort((a, b) => {
      const samePosA = a.position === tiredOut.position ? 12 : 0;
      const samePosB = b.position === tiredOut.position ? 12 : 0;
      return b.strength + samePosB - (a.strength + samePosA);
    })[0];

  if (!replacement) return null;

  const res = applyLiveSubstitution(
    match,
    side,
    tiredOut.id,
    replacement.id,
    club.name,
    players,
  );
  return res.ok ? res.event : null;
}

export function applyLiveSubstitution(
  match: MatchLiveState,
  side: 'home' | 'away',
  outPlayerId: string,
  inPlayerId: string,
  clubName: string,
  players: Record<string, Player>,
): { ok: true; event: MatchEvent } | { ok: false; reason: string } {
  if (match.finished || match.minute >= 90) {
    return { ok: false, reason: 'A partida já foi encerrada.' };
  }
  const team = side === 'home' ? match.home : match.away;
  if (team.substitutionsMade >= 5) {
    return { ok: false, reason: 'Limite de 5 substituições já atingido.' };
  }
  const outIdx = team.onPitch.indexOf(outPlayerId);
  if (outIdx === -1) {
    return { ok: false, reason: 'O jogador selecionado para sair não está em campo.' };
  }
  if (team.sentOff.includes(outPlayerId)) {
    return { ok: false, reason: 'Jogador expulso não pode ser substituído.' };
  }
  const benchIdx = team.bench.indexOf(inPlayerId);
  if (benchIdx === -1) {
    return { ok: false, reason: 'O substituto selecionado não está disponível no banco.' };
  }

  const outP = players[outPlayerId];
  const inP = players[inPlayerId];
  if (!outP || !inP) {
    return { ok: false, reason: 'Jogador inválido.' };
  }

  team.onPitch.splice(outIdx, 1, inPlayerId);
  team.bench.splice(benchIdx, 1);
  team.usedBench.push(inPlayerId);
  team.substitutionsMade++;

  const event: MatchEvent = {
    minute: match.minute,
    type: 'SUBSTITUTION',
    side,
    clubId: team.clubId,
    playerId: inPlayerId,
    secondaryPlayerId: outPlayerId,
    text: `🔁 (${clubName}) Sai ${outP.name}, entra ${inP.name}.`,
  };
  match.events.push(event);
  return { ok: true, event };
}

export function applyLiveTactics(
  match: MatchLiveState,
  side: 'home' | 'away',
  tactics: ClubTactics,
  clubName?: string,
  players?: Record<string, Player>,
): { ok: true } | { ok: false; reason: string } {
  if (match.finished || match.minute >= 90) {
    return { ok: false, reason: 'Partida já encerrada.' };
  }
  const team = side === 'home' ? match.home : match.away;
  const prev = team.tactics;
  const formationChanged = prev.formation !== tactics.formation;
  const anyChanged =
    formationChanged ||
    prev.style !== tactics.style ||
    prev.marking !== tactics.marking;

  team.tactics = { ...tactics };

  if (formationChanged && players) {
    const activeIds = team.onPitch.filter((id) => Boolean(id) && Boolean(players[id]));
    const arranged = arrangeLineupForFormation(
      activeIds,
      tactics.formation,
      players,
    );
    while (arranged.length < 11) {
      arranged.push('');
    }
    team.onPitch = arranged;
  }

  if (anyChanged && clubName) {
    const styleLabel =
      tactics.style === 'OFENSIVO'
        ? 'Ofensivo'
        : tactics.style === 'DEFENSIVO'
          ? 'Defensivo'
          : 'Equilibrado';
    match.events.push({
      minute: match.minute,
      type: 'SUBSTITUTION',
      side,
      clubId: team.clubId,
      text: `📋 (${clubName}) Ajuste tático: ${tactics.formation} • ${styleLabel}.`,
    });
  }

  return { ok: true };
}

export function applyLiveSwapPositions(
  match: MatchLiveState,
  side: 'home' | 'away',
  playerAId: string,
  playerBId: string,
): { ok: true } | { ok: false; reason: string } {
  if (match.finished || match.minute >= 90) {
    return { ok: false, reason: 'Partida já encerrada.' };
  }
  if (playerAId === playerBId) return { ok: true };
  const team = side === 'home' ? match.home : match.away;
  const idxA = team.onPitch.indexOf(playerAId);
  const idxB = team.onPitch.indexOf(playerBId);
  if (idxA === -1 || idxB === -1) {
    return { ok: false, reason: 'Ambos os jogadores precisam estar em campo.' };
  }
  team.onPitch[idxA] = playerBId;
  team.onPitch[idxB] = playerAId;
  return { ok: true };
}

export function applyLiveMoveToSlot(
  match: MatchLiveState,
  side: 'home' | 'away',
  playerId: string,
  targetSlotIndex: number,
): { ok: true } | { ok: false; reason: string } {
  if (match.finished || match.minute >= 90) {
    return { ok: false, reason: 'Partida já encerrada.' };
  }
  if (targetSlotIndex < 0 || targetSlotIndex >= 11) {
    return { ok: false, reason: 'Posição inválida no campo.' };
  }
  const team = side === 'home' ? match.home : match.away;
  while (team.onPitch.length < 11) {
    team.onPitch.push('');
  }
  const srcIdx = team.onPitch.indexOf(playerId);
  if (srcIdx === -1) {
    return { ok: false, reason: 'Apenas jogadores em campo podem mudar de posição.' };
  }
  if (srcIdx === targetSlotIndex) return { ok: true };
  const targetVal = team.onPitch[targetSlotIndex] ?? '';
  team.onPitch[targetSlotIndex] = playerId;
  team.onPitch[srcIdx] = targetVal;
  return { ok: true };
}

function resolvePenaltyShootout(
  match: MatchLiveState,
  homeClub: TeamLike,
  awayClub: TeamLike,
  players: Record<string, Player>,
  rng: Rng,
): PenaltyShootout {
  const sortTakers = (onPitch: string[], designatedId?: string | null): Player[] => {
    const list = onPitch
      .map((id) => players[id])
      .filter((p): p is Player => Boolean(p))
      .sort((a, b) => b.strength - a.strength);
    if (designatedId) {
      const idx = list.findIndex((p) => p.id === designatedId);
      if (idx > 0) {
        const [designated] = list.splice(idx, 1);
        list.unshift(designated!);
      }
    }
    return list;
  };
  const homeTakers = sortTakers(match.home.onPitch, homeClub.penaltyTakerId);
  const awayTakers = sortTakers(match.away.onPitch, awayClub.penaltyTakerId);

  const homeGk = homeTakers.find((p) => p.position === 'GOL')?.strength ?? 60;
  const awayGk = awayTakers.find((p) => p.position === 'GOL')?.strength ?? 60;

  let homeScore = 0;
  let awayScore = 0;
  const kicks: PenaltyShootout['kicks'] = [];

  const takeKick = (side: 'home' | 'away', takerIdx: number): boolean => {
    const takers = side === 'home' ? homeTakers : awayTakers;
    const club = side === 'home' ? homeClub : awayClub;
    const gk = side === 'home' ? awayGk : homeGk;
    const taker = takers[takerIdx % takers.length];
    const name = taker?.name ?? 'Cobrador';
    const designatedBonus =
      taker && club.penaltyTakerId && taker.id === club.penaltyTakerId ? 0.06 : 0;
    const prob = Math.min(
      0.92,
      Math.max(0.58, 0.74 + ((taker?.strength ?? 65) - gk) * 0.004 + designatedBonus),
    );
    const scored = rng.chance(prob);
    kicks.push({ side, playerName: name, scored });
    if (scored) {
      if (side === 'home') homeScore++;
      else awayScore++;
    }
    return scored;
  };

  for (let i = 0; i < 5; i++) {
    takeKick('home', i);
    const remainingHome = 5 - (i + 1);
    const remainingAway = 5 - i;
    if (homeScore > awayScore + remainingAway || awayScore > homeScore + remainingHome) {
      break;
    }
    takeKick('away', i);
    const remAfter = 5 - (i + 1);
    if (homeScore > awayScore + remAfter || awayScore > homeScore + remAfter) {
      break;
    }
  }

  let round = 5;
  while (homeScore === awayScore && round < 20) {
    takeKick('home', round);
    takeKick('away', round);
    round++;
  }
  if (homeScore === awayScore) {
    if (rng.chance(0.5)) homeScore++;
    else awayScore++;
  }

  const winnerClubId = homeScore > awayScore ? homeClub.id : awayClub.id;
  return { homeScore, awayScore, winnerClubId, kicks };
}

function determineCupWinnerIfKnockoutEnded(
  match: MatchLiveState,
  homeClub: TeamLike,
  awayClub: TeamLike,
  players: Record<string, Player>,
  rng: Rng,
): void {
  if (!match.cupStage || match.cupStage === 'GRUPOS') return;

  const isSingleMatch =
    Boolean(match.isSingleLeg) ||
    !match.leg ||
    match.cupStage === 'FASE_1' ||
    match.cupStage === 'FASE_2';

  if (isSingleMatch) {
    if (match.homeGoals > match.awayGoals) {
      match.winnerClubId = homeClub.id;
    } else if (match.awayGoals > match.homeGoals) {
      match.winnerClubId = awayClub.id;
    } else {
      const shootout = resolvePenaltyShootout(match, homeClub, awayClub, players, rng);
      match.penaltyShootout = shootout;
      match.winnerClubId = shootout.winnerClubId;
      const winName =
        shootout.winnerClubId === homeClub.id ? homeClub.name : awayClub.name;
      match.events.push({
        minute: 90,
        type: 'PENALTIES',
        clubId: shootout.winnerClubId,
        text: `🥅 Pênaltis! ${homeClub.shortName} ${shootout.homeScore} x ${shootout.awayScore} ${awayClub.shortName} — ${winName} classificado!`,
      });
    }
    return;
  }

  if (match.leg === 1) {
    match.winnerClubId = null;
    return;
  }

  const homeAggregate = match.homeGoals + (match.firstLegAwayGoals ?? 0);
  const awayAggregate = match.awayGoals + (match.firstLegHomeGoals ?? 0);

  if (homeAggregate > awayAggregate) {
    match.winnerClubId = homeClub.id;
  } else if (awayAggregate > homeAggregate) {
    match.winnerClubId = awayClub.id;
  } else {
    const shootout = resolvePenaltyShootout(match, homeClub, awayClub, players, rng);
    match.penaltyShootout = shootout;
    match.winnerClubId = shootout.winnerClubId;
    const winName =
      shootout.winnerClubId === homeClub.id ? homeClub.name : awayClub.name;
    match.events.push({
      minute: 90,
      type: 'PENALTIES',
      clubId: shootout.winnerClubId,
      text: `🥅 Agregado empatado (${homeAggregate}x${awayAggregate})! Pênaltis: ${homeClub.shortName} ${shootout.homeScore} x ${shootout.awayScore} ${awayClub.shortName} — ${winName} avança!`,
    });
  }
}

export function stepMatchMinute(
  match: MatchLiveState,
  homeClub: TeamLike,
  awayClub: TeamLike,
  players: Record<string, Player>,
  rng: Rng,
  aiManagedSides: { home: boolean; away: boolean },
): void {
  if (match.finished) return;

  match.minute += 1;
  const minute = match.minute;

  const drainSide = (team: MatchTeamLiveState) => {
    const baseMarkingDrain =
      team.tactics.marking === 'PESADA'
        ? 0.56
        : team.tactics.marking === 'NORMAL'
          ? 0.44
          : 0.34;
    const styleAdjust =
      team.tactics.style === 'OFENSIVO'
        ? 0.05
        : team.tactics.style === 'DEFENSIVO'
          ? -0.03
          : 0;
    const activeOnPitchCount = team.onPitch.filter((id) => Boolean(id) && Boolean(players[id])).length;
    const missingForDrain = Math.max(0, 11 - activeOnPitchCount);
    const shortHandedDrainMult = 1 + missingForDrain * 0.12;
    const outfieldDrain = (baseMarkingDrain + styleAdjust) * shortHandedDrainMult;
    const gkDrain =
      team.tactics.marking === 'PESADA'
        ? 0.22
        : team.tactics.marking === 'NORMAL'
          ? 0.17
          : 0.13;

    for (const id of team.onPitch) {
      const p = players[id];
      if (!p) continue;
      const ageExtra = p.position === 'GOL' ? 0 : p.age >= 32 ? 0.06 : 0;
      const drain = p.position === 'GOL' ? gkDrain : outfieldDrain + ageExtra;
      p.energy = Math.max(15, p.energy - drain);
    }
  };
  drainSide(match.home);
  drainSide(match.away);

  if (minute >= 58 && minute <= 82 && minute % 6 === 0) {
    if (aiManagedSides.home) {
      runAISubstitutionIfNeeded(match, 'home', homeClub, players);
    }
    if (aiManagedSides.away) {
      runAISubstitutionIfNeeded(match, 'away', awayClub, players);
    }
  }

  const homeStr = calculateTeamSectorStrengths(match.home, players, true, homeClub);
  const awayStr = calculateTeamSectorStrengths(match.away, players, false, awayClub);

  const homeChanceProb = Math.min(
    0.16,
    Math.max(0.035, 0.085 + (homeStr.mid - awayStr.mid) * 0.0022),
  );
  const awayChanceProb = Math.min(
    0.15,
    Math.max(0.03, 0.075 + (awayStr.mid - homeStr.mid) * 0.0022),
  );

  const tryAttack = (
    side: 'home' | 'away',
    attackerClub: TeamLike,
    attTeam: MatchTeamLiveState,
    attStr: SectorStrengths,
    defStr: SectorStrengths,
    prob: number,
  ) => {
    if (!rng.chance(prob)) return;

    const conversionProb = Math.min(
      0.34,
      Math.max(
        0.07,
        0.145 + (attStr.atk - (defStr.def * 0.72 + defStr.gol * 0.28)) * 0.0048,
      ),
    );

    const scorer = pickWeightedScorer(attTeam.onPitch, players, rng);
    if (!scorer) return;

    if (rng.chance(conversionProb)) {
      if (side === 'home') match.homeGoals++;
      else match.awayGoals++;

      scorer.goalsSeason++;
      const assist = pickAssister(attTeam.onPitch, scorer.id, players, rng);
      if (assist) assist.assistsSeason++;

      const assistText = assist ? ` (assistência de ${assist.name})` : '';
      match.events.push({
        minute,
        type: 'GOAL',
        side,
        clubId: attackerClub.id,
        playerId: scorer.id,
        assistPlayerId: assist?.id,
        text: `⚽ GOL DO ${attackerClub.name.toUpperCase()}! ${scorer.name} balança as redes${assistText}!`,
      });
    } else if (rng.chance(0.32)) {
      match.events.push({
        minute,
        type: 'SAVE',
        side,
        clubId: attackerClub.id,
        playerId: scorer.id,
        text: `🧤 Grande defesa! ${scorer.name} (${attackerClub.shortName}) finalizou com perigo.`,
      });
    }
  };

  tryAttack('home', homeClub, match.home, homeStr, awayStr, homeChanceProb);
  tryAttack('away', awayClub, match.away, awayStr, homeStr, awayChanceProb);

  const tryCard = (side: 'home' | 'away', club: TeamLike, team: MatchTeamLiveState) => {
    const cardProb =
      team.tactics.marking === 'PESADA'
        ? 0.022
        : team.tactics.marking === 'NORMAL'
          ? 0.014
          : 0.008;
    if (!rng.chance(cardProb)) return;

    const offender = pickCardCandidate(team.onPitch, players, rng);
    if (!offender) return;

    // Direct red card is rare (~2.2% of card events)
    if (rng.chance(0.022)) {
      const offIdx = team.onPitch.indexOf(offender.id);
      if (offIdx !== -1) team.onPitch[offIdx] = '';
      team.sentOff.push(offender.id);
      offender.redCards++;
      offender.suspendedMatches = Math.max(offender.suspendedMatches, 1);
      match.events.push({
        minute,
        type: 'RED_CARD',
        side,
        clubId: club.id,
        playerId: offender.id,
        text: `🟥 Cartão vermelho direto! ${offender.name} (${club.shortName}) está expulso e suspenso do próximo jogo!`,
      });
      return;
    }

    if (team.yellowCarded.includes(offender.id)) {
      // Booked players play more cautiously — only 45% of repeat foul events result in a 2nd yellow
      if (!rng.chance(0.45)) return;
      const offIdx = team.onPitch.indexOf(offender.id);
      if (offIdx !== -1) team.onPitch[offIdx] = '';
      team.sentOff.push(offender.id);
      offender.redCards++;
      offender.suspendedMatches = Math.max(offender.suspendedMatches, 1);
      match.events.push({
        minute,
        type: 'RED_CARD',
        side,
        clubId: club.id,
        playerId: offender.id,
        text: `🟨🟥 Segundo amarelo! ${offender.name} (${club.shortName}) foi expulso e está suspenso do próximo jogo!`,
      });
    } else {
      team.yellowCarded.push(offender.id);
      offender.yellowCards++;
      const suspendedByThirdYellow = offender.yellowCards % 3 === 0;
      if (suspendedByThirdYellow) {
        offender.suspendedMatches = Math.max(offender.suspendedMatches, 1);
      }
      match.events.push({
        minute,
        type: 'YELLOW_CARD',
        side,
        clubId: club.id,
        playerId: offender.id,
        text: suspendedByThirdYellow
          ? `🟨 Cartão amarelo para ${offender.name} (${club.shortName}) — 3º amarelo, suspenso no próximo jogo!`
          : `🟨 Cartão amarelo para ${offender.name} (${club.shortName}).`,
      });
    }
  };

  tryCard('home', homeClub, match.home);
  tryCard('away', awayClub, match.away);

  if (rng.chance(0.003)) {
    const side: 'home' | 'away' = rng.chance(0.5) ? 'home' : 'away';
    const club = side === 'home' ? homeClub : awayClub;
    const team = side === 'home' ? match.home : match.away;
    const injured = pickCardCandidate(team.onPitch, players, rng);
    if (injured && injured.position !== 'GOL') {
      injured.injuredMatches = rng.int(1, 3);
      team.injuredOut.push(injured.id);
      const isAiSide = side === 'home' ? aiManagedSides.home : aiManagedSides.away;
      if (isAiSide && team.substitutionsMade < 5 && team.bench.length > 0) {
        const sub = team.bench
          .map((id) => players[id])
          .find((p): p is Player => Boolean(p) && p.position !== 'GOL');
        if (sub) {
          applyLiveSubstitution(match, side, injured.id, sub.id, club.name, players);
        }
      } else if (!isAiSide && team.substitutionsMade < 5 && team.bench.length > 0) {
        // Human manager: keep injured player highlighted on pitch so the paused manager picks the sub
        injured.energy = 15;
      } else {
        const injIdx = team.onPitch.indexOf(injured.id);
        if (injIdx !== -1) team.onPitch[injIdx] = '';
      }
      match.events.push({
        minute,
        type: 'INJURY',
        side,
        clubId: club.id,
        playerId: injured.id,
        text: `🚑 Lesão! ${injured.name} (${club.shortName}) se machucou em campo!`,
      });
    }
  }

  if (minute === 45) {
    match.events.push({
      minute: 45,
      type: 'HALFTIME',
      text: `⏱️ Fim do 1º tempo: ${homeClub.shortName} ${match.homeGoals} x ${match.awayGoals} ${awayClub.shortName}.`,
    });
  }

  if (minute >= 90) {
    match.finished = true;
    match.events.push({
      minute: 90,
      type: 'FULLTIME',
      text: `🏁 Fim de jogo! ${homeClub.name} ${match.homeGoals} x ${match.awayGoals} ${awayClub.name}.`,
    });
    determineCupWinnerIfKnockoutEnded(match, homeClub, awayClub, players, rng);
  }
}
