import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import type {
  ClubPackData,
  Manager,
  PackForeignClubEntry,
} from '@footbras/shared';
import {
  advanceToNextSeason,
  applyLiveMoveToSlot,
  computeDivisionStandings,
  computeGoldenBallRanking,
  computeTopAssisters,
  counterHumanTransferOffer,
  createMatchLiveState,
  createRng,
  createWorldFromPack,
  finalizeRound,
  respondHumanTransferOffer,
  simulateFullRoundInstant,
  submitTransferOffer,
} from '../index.js';

function loadPack(): ClubPackData {
  const brPath = resolve(process.cwd(), 'data/default-pack/brazil-clubs.json');
  const foreignPath = resolve(process.cwd(), 'data/default-pack/foreign-leagues.json');
  const pack = JSON.parse(readFileSync(brPath, 'utf-8')) as ClubPackData;
  const fl = JSON.parse(readFileSync(foreignPath, 'utf-8')) as {
    foreignClubs: PackForeignClubEntry[];
  };
  pack.foreignClubs = fl.foreignClubs;
  return pack;
}

describe('Novas Funcionalidades (Prêmios, Contra-proposta/Troca, Treino/Funções e Europa + Champions)', () => {
  it('suporta contra-proposta e troca de jogadores entre amigos sem vazar reservedFunds', () => {
    const pack = loadPack();
    const world = createWorldFromPack(pack, 2026, 2026);
    const [clubA, clubB] = Object.values(world.clubs).filter((c) => !c.isForeign && c.division === 'A');
    expect(clubA).toBeDefined();
    expect(clubB).toBeDefined();

    clubA!.cash = 80_000_000;
    clubB!.cash = 80_000_000;

    const managers: Record<string, Manager> = {
      m1: {
        id: 'm1',
        name: 'A',
        pinHash: 'h',
        clubId: clubA!.id,
        nationalTeamId: null,
        isHost: true,
        connected: true,
        ready: false,
        aiTakeover: false,
        preferredSpeed: 2,
        prestige: 50,
        titlesWon: 0,
        careerHistory: [],
      },
      m2: {
        id: 'm2',
        name: 'B',
        pinHash: 'h',
        clubId: clubB!.id,
        nationalTeamId: null,
        isHost: false,
        connected: true,
        ready: false,
        aiTakeover: false,
        preferredSpeed: 2,
        prestige: 50,
        titlesWon: 0,
        careerHistory: [],
      },
    };

    const targetPlayer = Object.values(world.players).find((p) => p.clubId === clubB!.id)!;
    const swapPlayer = Object.values(world.players).find((p) => p.clubId === clubA!.id)!;

    // 1. Club A offers R$ 10M + swapPlayer for targetPlayer
    const offerRes = submitTransferOffer(world, managers, {
      fromClubId: clubA!.id,
      playerId: targetPlayer.id,
      amount: 10_000_000,
      offeredSalary: targetPlayer.salary + 5_000,
      swapPlayerIds: [swapPlayer.id],
    });
    expect(offerRes.ok).toBe(true);
    if (!offerRes.ok) return;
    expect(clubA!.reservedFunds).toBe(10_000_000);
    expect(offerRes.offer.awaitingClubId).toBe(clubB!.id);

    // 2. Club B counters with R$ 15M (Club A's reservedFunds should be released while awaiting Club A!)
    const counterRes = counterHumanTransferOffer(
      world,
      managers,
      offerRes.offer.id,
      clubB!.id,
      15_000_000,
    );
    expect(counterRes.ok).toBe(true);
    expect(clubA!.reservedFunds).toBe(0);
    expect(offerRes.offer.amount).toBe(15_000_000);
    expect(offerRes.offer.awaitingClubId).toBe(clubA!.id);
    expect(offerRes.offer.counterCount).toBe(1);

    // 3. Club A accepts the counter-offer!
    const acceptRes = respondHumanTransferOffer(
      world,
      managers,
      offerRes.offer.id,
      clubA!.id,
      true,
    );
    expect(acceptRes.ok).toBe(true);
    expect(world.players[targetPlayer.id]!.clubId).toBe(clubA!.id);
    expect(world.players[swapPlayer.id]!.clubId).toBe(clubB!.id);
    expect(clubA!.reservedFunds).toBe(0);
    expect(clubA!.cash).toBe(65_000_000);
    expect(clubB!.cash).toBe(95_000_000);
  });

  it('aplica foco de treino FISICO (+12 energia extra) e define capitão/pênaltis por padrão', () => {
    const pack = loadPack();
    const world = createWorldFromPack(pack, 2026, 2026);
    const club = Object.values(world.clubs).find((c) => !c.isForeign && c.division === 'A')!;
    expect(club.captainId).toBeTruthy();
    expect(club.penaltyTakerId).toBeTruthy();
    expect(club.trainingFocus).toBe('EQUILIBRADO');

    // Set FISICO and lower a bench player's energy to 40
    club.trainingFocus = 'FISICO';
    const benchPid = club.bench[0]!;
    world.players[benchPid]!.energy = 40;
    const rng = createRng(42);
    simulateFullRoundInstant(world, {}, rng);
    // Rested recovery is 38 + 12 (FISICO) = 50 -> 40 + 50 = 90 (or played 25+12=37 -> 77)
    expect(world.players[benchPid]!.energy).toBeGreaterThanOrEqual(75);
  });

  it('simula temporada completa no Modo Europa (Premier League + FA Cup + Champions + Europa League) e gera prêmios individuais', () => {
    const pack = loadPack();
    const world = createWorldFromPack(pack, 2026, 2026, {
      worldMode: 'EUROPE',
      primaryLeagueName: 'Premier League',
    });
    const managers: Record<string, Manager> = {};
    const rng = createRng(777);

    expect(world.worldMode).toBe('EUROPE');
    expect(world.primaryLeagueName).toBe('Premier League');
    expect(world.competitions['serie-a']?.name).toBe('Premier League');
    expect(world.competitions['copa-do-brasil']?.name).toBe('FA Cup');
    expect(world.competitions['champions-league']?.name).toBe('UEFA Champions League');
    expect(world.competitions['europa-league']?.name).toBe('UEFA Europa League');

    // Zero duplicate matches per club per round
    for (const [roundStr, fids] of Object.entries(world.roundFixtureIds)) {
      const seen = new Set<string>();
      for (const fid of fids) {
        const f = world.fixtures[fid]!;
        expect(seen.has(f.homeClubId), `Duplicado EU R${roundStr}`).toBe(false);
        expect(seen.has(f.awayClubId), `Duplicado EU R${roundStr}`).toBe(false);
        seen.add(f.homeClubId);
        seen.add(f.awayClubId);
      }
    }

    let safety = 0;
    while (!world.seasonEnded && safety < 80) {
      simulateFullRoundInstant(world, managers, rng);
      safety++;
    }

    expect(world.seasonEnded).toBe(true);
    const standPL = computeDivisionStandings(world, 'A');
    expect(standPL).toHaveLength(20);
    for (const row of standPL) {
      expect(row.played).toBe(38);
    }

    expect(world.competitions['copa-do-brasil']?.championClubId).toBeTruthy();
    expect(world.competitions['champions-league']?.championClubId).toBeTruthy();
    expect(world.competitions['europa-league']?.championClubId).toBeTruthy();

    // Verify rankings before season reset
    expect(computeTopAssisters(world, 5).length).toBeGreaterThan(0);
    expect(computeGoldenBallRanking(world, 5).length).toBeGreaterThan(0);

    // Advance season & verify SeasonAwardsRecord
    const record = advanceToNextSeason(world, managers, rng);
    expect(record.championsLeague).toBeTruthy();
    expect(record.europaLeague).toBeTruthy();
    expect(record.awards?.topScorer?.goals).toBeGreaterThan(0);
    expect(record.awards?.topAssister?.assists).toBeGreaterThan(0);
    expect(record.awards?.goldenBall?.score).toBeGreaterThan(0);
    expect(world.seasonYear).toBe(2027);
  });

  it('permite mover jogador para vaga vazia após expulsão e mantém suspensão para a próxima rodada', () => {
    const pack = loadPack();
    const world = createWorldFromPack(pack, 2026, 2026);
    const rng = createRng(123);

    const firstFixId = world.roundFixtureIds[1]![0]!;
    const fix = world.fixtures[firstFixId]!;
    const home = world.clubs[fix.homeClubId]!;
    const away = world.clubs[fix.awayClubId]!;

    const match = createMatchLiveState(fix, home, away, world.players, rng);
    const sentOffAta = match.home.onPitch[10]!;
    const midPlayer = match.home.onPitch[7]!;

    // Simulate attacker sent off -> slot 10 becomes ''
    match.home.onPitch[10] = '';
    match.home.sentOff.push(sentOffAta);
    world.players[sentOffAta]!.redCards = 1;
    world.players[sentOffAta]!.suspendedMatches = 1;

    // Move midfielder (slot 7) into empty attacker slot (10)
    const moveRes = applyLiveMoveToSlot(match, 'home', midPlayer, 10);
    expect(moveRes.ok).toBe(true);
    expect(match.home.onPitch[10]).toBe(midPlayer);
    expect(match.home.onPitch[7]).toBe('');

    // Finish match and finalize round -> sent-off player MUST stay suspended for next round!
    match.minute = 90;
    match.finished = true;
    finalizeRound(world, {}, { [fix.id]: match }, rng);

    expect(world.players[sentOffAta]!.suspendedMatches).toBe(1);
    expect(home.lineup.includes(sentOffAta)).toBe(false);
    expect(home.bench.includes(sentOffAta)).toBe(false);

    // Simulate next round -> after club plays without him, suspension clears to 0
    simulateFullRoundInstant(world, {}, rng);
    expect(world.players[sentOffAta]!.suspendedMatches).toBe(0);
  });
});
