import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import type { ClubPackData, Manager } from '@footbras/shared';
import {
  advanceStadiumUpgrades,
  applyRoundFinances,
  applySponsorRoundPayouts,
  cancelActiveSponsor,
  createRng,
  createWorldFromPack,
  evolveYouthAcademiesEndOfSeason,
  processExpiredLoans,
  promoteYouthProspect,
  releaseYouthProspect,
  resolvePendingAIOffers,
  respondHumanTransferOffer,
  returnLoanPlayerEarly,
  scoutYouthProspects,
  signSponsorOffer,
  simulateFullRoundInstant,
  startStadiumUpgrade,
  submitTransferOffer,
  upgradeYouthAcademy,
} from '../index.js';

function loadPack(): ClubPackData {
  const path = resolve(process.cwd(), 'data/default-pack/brazil-clubs.json');
  return JSON.parse(readFileSync(path, 'utf-8')) as ClubPackData;
}

function makeManager(id: string, clubId: string, isHost = false): Manager {
  return {
    id,
    name: id,
    pinHash: 'x',
    clubId,
    nationalTeamId: null,
    isHost,
    connected: true,
    ready: true,
    aiTakeover: false,
    preferredSpeed: 'INSTANT',
    prestige: 50,
    titlesWon: 0,
    careerHistory: [],
  };
}

describe('Marco 3: Estádio, Patrocinadores, Base e Empréstimos', () => {
  it('inicia e conclui obras de ampliação e reforma de estádio', () => {
    const world = createWorldFromPack(loadPack(), 303, 2026);
    const fla = world.clubs['flamengo']!;
    fla.cash = 80_000_000;
    const capBefore = fla.stadiumCapacity;

    const startRes = startStadiumUpgrade(world, fla.id, 'CAPACITY', 5_000);
    expect(startRes.ok).toBe(true);
    expect(fla.stadiumUpgrade).not.toBeNull();
    expect(fla.cash).toBeLessThan(80_000_000);

    // Blocks concurrent upgrade
    const dup = startStadiumUpgrade(world, fla.id, 'LEVEL');
    expect(dup.ok).toBe(false);

    // Advance rounds until completion
    for (let i = 0; i < 3; i++) {
      advanceStadiumUpgrades(world);
    }
    expect(fla.stadiumUpgrade).toBeNull();
    expect(fla.stadiumCapacity).toBe(capBefore + 5_000);

    // Level upgrade
    const lvlBefore = fla.stadiumLevel ?? 1;
    const lvlRes = startStadiumUpgrade(world, fla.id, 'LEVEL');
    expect(lvlRes.ok).toBe(true);
    const totalRounds = fla.stadiumUpgrade!.roundsRemaining;
    for (let i = 0; i < totalRounds; i++) {
      advanceStadiumUpgrades(world);
    }
    expect(fla.stadiumUpgrade).toBeNull();
    expect(fla.stadiumLevel).toBe(lvlBefore + 1);
  });

  it('assina patrocínio, credita luvas, paga rodada+vitória e permite rescisão', () => {
    const world = createWorldFromPack(loadPack(), 404, 2026);
    const rng = createRng(404);
    const pal = world.clubs['palmeiras']!;
    expect((pal.availableSponsors ?? []).length).toBeGreaterThanOrEqual(3);

    const offer = pal.availableSponsors![0]!;
    const cashBefore = pal.cash;
    const signed = signSponsorOffer(world, pal.id, offer.id);
    expect(signed.ok).toBe(true);
    expect(pal.cash).toBe(cashBefore + offer.signingBonus);
    expect(pal.sponsor?.name).toBe(offer.name);

    // Simulate round payout with win bonus
    const cashPreRound = pal.cash;
    applySponsorRoundPayouts(
      world,
      [
        {
          fixtureId: 'fx-test',
          competitionId: 'serie-a',
          minute: 90,
          homeGoals: 2,
          awayGoals: 0,
          home: {
            clubId: pal.id,
            onPitch: [],
            bench: [],
            usedBench: [],
            sentOff: [],
            injuredOut: [],
            yellowCarded: [],
            substitutionsMade: 0,
            tactics: pal.tactics,
          },
          away: {
            clubId: 'flamengo',
            onPitch: [],
            bench: [],
            usedBench: [],
            sentOff: [],
            injuredOut: [],
            yellowCarded: [],
            substitutionsMade: 0,
            tactics: pal.tactics,
          },
          events: [],
          finished: true,
          attendance: 30000,
          ticketRevenue: 1500000,
        },
      ],
      rng,
    );
    expect(pal.cash).toBe(cashPreRound + offer.perRoundRevenue + offer.winBonus);
    expect(pal.lastSponsorRevenue).toBe(offer.perRoundRevenue + offer.winBonus);

    // Cancel sponsor with penalty -> new offers appear
    const cancelled = cancelActiveSponsor(world, pal.id, rng);
    expect(cancelled.ok).toBe(true);
    expect(pal.sponsor).toBeNull();
    expect((pal.availableSponsors ?? []).length).toBeGreaterThanOrEqual(3);
  });

  it('gerencia categorias de base: evoluir CT, peneira com cooldown, promover e dispensar', () => {
    const world = createWorldFromPack(loadPack(), 505, 2026);
    const rng = createRng(505);
    const spfc = world.clubs['sao-paulo'] ?? world.clubs['flamengo']!;
    spfc.cash = 50_000_000;

    const initialYouthCount = (spfc.youthSquad ?? []).length;
    expect(initialYouthCount).toBe(4);

    // Upgrade youth academy
    const up = upgradeYouthAcademy(world, spfc.id, rng);
    expect(up.ok).toBe(true);
    expect(spfc.youthAcademyLevel).toBeGreaterThanOrEqual(2);

    // Scout youth prospects
    const scout1 = scoutYouthProspects(world, spfc.id, rng);
    expect(scout1.ok).toBe(true);
    // Cooldown prevents immediate second scout
    const scout2 = scoutYouthProspects(world, spfc.id, rng);
    expect(scout2.ok).toBe(false);

    // Promote first prospect
    const firstProspect = spfc.youthSquad![0]!;
    const promoted = promoteYouthProspect(world, spfc.id, firstProspect.id);
    expect(promoted.ok).toBe(true);
    expect(world.players[firstProspect.id]?.clubId).toBe(spfc.id);
    expect(world.players[firstProspect.id]?.isYouthAcademy).toBe(true);

    // Release another prospect
    const secondProspect = spfc.youthSquad![0]!;
    const countBeforeRelease = spfc.youthSquad!.length;
    const rel = releaseYouthProspect(world, spfc.id, secondProspect.id);
    expect(rel.ok).toBe(true);
    expect(spfc.youthSquad!.length).toBe(countBeforeRelease - 1);

    // End of season evolution
    evolveYouthAcademiesEndOfSeason(world, rng);
    expect((spfc.youthSquad ?? []).length).toBeGreaterThan(0);
  });

  it('suporta empréstimos com divisão salarial, C1/C2, devolução antecipada e retorno automático', () => {
    const world = createWorldFromPack(loadPack(), 606, 2026);
    const rng = createRng(606);
    const fla = world.clubs['flamengo']!;
    const pal = world.clubs['palmeiras']!;
    const bot = world.clubs['botafogo']!;
    fla.cash = 60_000_000;
    pal.cash = 60_000_000;

    const managers: Record<string, Manager> = {
      m1: makeManager('m1', fla.id, true),
      m2: makeManager('m2', pal.id, false),
    };

    // AI player from Botafogo: C1 competition between two loan offers
    const botPlayer = Object.values(world.players).find(
      (p) => p.clubId === bot.id,
    )!;
    const loanFeeMin = Math.max(100_000, Math.round(botPlayer.marketValue * 0.2));

    const o1 = submitTransferOffer(world, managers, {
      fromClubId: fla.id,
      playerId: botPlayer.id,
      amount: loanFeeMin,
      offeredSalary: botPlayer.salary,
      offerType: 'LOAN',
      loanRounds: 10,
      wageSharePct: 75,
    });
    const o2 = submitTransferOffer(world, managers, {
      fromClubId: pal.id,
      playerId: botPlayer.id,
      amount: loanFeeMin, // same fee, higher wage share -> pal wins!
      offeredSalary: botPlayer.salary,
      offerType: 'LOAN',
      loanRounds: 10,
      wageSharePct: 100,
    });
    expect(o1.ok).toBe(true);
    expect(o2.ok).toBe(true);

    resolvePendingAIOffers(world, rng);
    expect(botPlayer.clubId).toBe(pal.id);
    expect(botPlayer.loan?.parentClubId).toBe(bot.id);
    expect(botPlayer.loan?.wageSharePct).toBe(100);
    expect(fla.reservedFunds).toBe(0);

    // Cannot submit new offer for already loaned player
    const blocked = submitTransferOffer(world, managers, {
      fromClubId: fla.id,
      playerId: botPlayer.id,
      amount: 10_000_000,
      offeredSalary: botPlayer.salary,
      offerType: 'BUY',
    });
    expect(blocked.ok).toBe(false);

    // Advance past returnRound -> auto returns to Botafogo
    world.currentRound = botPlayer.loan!.returnRound;
    processExpiredLoans(world, managers);
    expect(botPlayer.clubId).toBe(bot.id);
    expect(botPlayer.loan).toBeNull();

    // Direct human-to-human loan with 50% wage split + early return
    const flaPlayer = Object.values(world.players).find(
      (p) => p.clubId === fla.id && !fla.lineup.includes(p.id),
    )!;
    const hLoan = submitTransferOffer(world, managers, {
      fromClubId: pal.id,
      playerId: flaPlayer.id,
      amount: 500_000,
      offeredSalary: flaPlayer.salary,
      offerType: 'LOAN',
      loanRounds: 15,
      wageSharePct: 50,
    });
    expect(hLoan.ok).toBe(true);
    if (!hLoan.ok) return;

    const accepted = respondHumanTransferOffer(
      world,
      managers,
      hLoan.offer.id,
      fla.id,
      true,
    );
    expect(accepted.ok).toBe(true);
    expect(flaPlayer.clubId).toBe(pal.id);
    expect(flaPlayer.loan?.parentClubId).toBe(fla.id);
    expect(flaPlayer.loan?.wageSharePct).toBe(50);

    // Check round finances splits salary without error
    applyRoundFinances(world, [
      {
        fixtureId: 'fx-fin',
        competitionId: 'serie-a',
        minute: 90,
        homeGoals: 1,
        awayGoals: 1,
        home: { clubId: fla.id, onPitch: [], bench: [], usedBench: [], sentOff: [], injuredOut: [], yellowCarded: [], substitutionsMade: 0, tactics: fla.tactics },
        away: { clubId: pal.id, onPitch: [], bench: [], usedBench: [], sentOff: [], injuredOut: [], yellowCarded: [], substitutionsMade: 0, tactics: pal.tactics },
        events: [],
        finished: true,
        attendance: 20000,
        ticketRevenue: 1_000_000,
      },
    ]);
    expect(fla.lastWagesPaid).toBeGreaterThan(0);
    expect(pal.lastWagesPaid).toBeGreaterThan(0);

    // Early return to Flamengo
    const ret = returnLoanPlayerEarly(world, managers, flaPlayer.id, pal.id);
    expect(ret.ok).toBe(true);
    expect(flaPlayer.clubId).toBe(fla.id);
    expect(flaPlayer.loan).toBeNull();

    // Full round simulation still runs cleanly with all Marco 3 hooks
    const matches = simulateFullRoundInstant(world, managers, rng);
    expect(Object.keys(matches).length).toBeGreaterThan(0);
  });
});
