import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import type { ClubPackData, Manager } from '@footbras/shared';
import {
  createRng,
  createWorldFromPack,
  getAvailableCash,
  resolvePendingAIOffers,
  respondHumanTransferOffer,
  submitTransferOffer,
} from '../index.js';

function loadPack(): ClubPackData {
  const path = resolve(process.cwd(), 'data/default-pack/brazil-clubs.json');
  return JSON.parse(readFileSync(path, 'utf-8')) as ClubPackData;
}

function makeManager(id: string, clubId: string, ready = false): Manager {
  return {
    id,
    name: id,
    pinHash: 'hash',
    clubId,
    nationalTeamId: null,
    isHost: id === 'm1',
    connected: true,
    ready,
    aiTakeover: false,
    preferredSpeed: 2,
    prestige: 50,
    titlesWon: 0,
    careerHistory: [],
  };
}

describe('Resolução de Conflitos de Mercado (C1, C2, C7)', () => {
  it('C1: bloqueia gasto duplo com reservedFunds e dá vitória ao maior valor na virada', () => {
    const world = createWorldFromPack(loadPack(), 101);
    const managers: Record<string, Manager> = {
      m1: makeManager('m1', 'flamengo'),
      m2: makeManager('m2', 'palmeiras'),
    };

    const target = Object.values(world.players).find(
      (p) => p.clubId === 'coritiba',
    )!;
    target.listedForSale = true;
    const minPrice = Math.round(target.marketValue * 0.9);

    const flaCashBefore = world.clubs['flamengo']!.cash;

    const r1 = submitTransferOffer(world, managers, {
      fromClubId: 'flamengo',
      playerId: target.id,
      amount: minPrice + 500_000,
      offeredSalary: target.salary + 5_000,
    });
    const r2 = submitTransferOffer(world, managers, {
      fromClubId: 'palmeiras',
      playerId: target.id,
      amount: minPrice + 3_000_000,
      offeredSalary: target.salary + 5_000,
    });

    expect(r1.ok).toBe(true);
    expect(r2.ok).toBe(true);
    expect(getAvailableCash(world.clubs['flamengo']!)).toBe(
      flaCashBefore - (minPrice + 500_000),
    );

    // Try spending already-reserved cash on an excessive offer
    const impossible = submitTransferOffer(world, managers, {
      fromClubId: 'flamengo',
      playerId: Object.values(world.players).find((p) => p.clubId === 'goias')!.id,
      amount: flaCashBefore,
      offeredSalary: 50_000,
    });
    expect(impossible.ok).toBe(false);

    resolvePendingAIOffers(world, createRng(7));

    // Palmeiras bid much higher -> wins
    expect(target.clubId).toBe('palmeiras');
    // Flamengo reservedFunds refunded
    expect(world.clubs['flamengo']!.reservedFunds).toBe(0);
    expect(world.clubs['flamengo']!.cash).toBe(flaCashBefore);
    if (r1.ok && r2.ok) {
      expect(world.offers[r1.offer.id]?.status).toBe('REJECTED');
      expect(world.offers[r2.offer.id]?.status).toBe('ACCEPTED');
    }
    expect(world.news[0]?.title).toContain('Disputa de mercado');
  });

  it('C1: em empate técnico (<= 5%), maior salário vence', () => {
    const world = createWorldFromPack(loadPack(), 202);
    const managers: Record<string, Manager> = {
      m1: makeManager('m1', 'sao-paulo'),
      m2: makeManager('m2', 'internacional'),
    };
    const target = Object.values(world.players).find((p) => p.clubId === 'criciuma')!;
    target.listedForSale = true;
    const base = Math.max(1_000_000, target.marketValue);

    const r1 = submitTransferOffer(world, managers, {
      fromClubId: 'sao-paulo',
      playerId: target.id,
      amount: base + 100_000,
      offeredSalary: target.salary + 2_000,
    });
    const r2 = submitTransferOffer(world, managers, {
      fromClubId: 'internacional',
      playerId: target.id,
      amount: base, // within 5%
      offeredSalary: target.salary + 40_000, // much higher salary
    });
    expect(r1.ok && r2.ok).toBe(true);

    resolvePendingAIOffers(world, createRng(8));
    expect(target.clubId).toBe('internacional');
  });

  it('C2 + C7: proposta humana desmarca Pronto e aceitação cancela ofertas concorrentes com estorno', () => {
    const world = createWorldFromPack(loadPack(), 303);
    const managers: Record<string, Manager> = {
      m1: makeManager('m1', 'flamengo', true), // seller is READY
      m2: makeManager('m2', 'palmeiras', false),
      m3: makeManager('m3', 'botafogo', false),
    };

    const flaStarterId = world.clubs['flamengo']!.lineup.find(
      (id) => world.players[id]?.position === 'ATA',
    )!;
    const target = world.players[flaStarterId]!;

    const offerPal = submitTransferOffer(world, managers, {
      fromClubId: 'palmeiras',
      playerId: target.id,
      amount: 5_000_000,
      offeredSalary: target.salary + 10_000,
    });
    expect(offerPal.ok).toBe(true);
    if (offerPal.ok) {
      // C7: Flamengo was unready automatically
      expect(offerPal.unreadyManagerIds).toContain('m1');
      expect(managers['m1']!.ready).toBe(false);
    }

    const offerBot = submitTransferOffer(world, managers, {
      fromClubId: 'botafogo',
      playerId: target.id,
      amount: 6_000_000,
      offeredSalary: target.salary + 10_000,
    });
    expect(offerBot.ok).toBe(true);
    expect(world.clubs['botafogo']!.reservedFunds).toBe(6_000_000);

    // Flamengo accepts Palmeiras offer -> Botafogo offer must cancel and refund!
    managers['m1']!.ready = true;
    if (offerPal.ok && offerBot.ok) {
      const resp = respondHumanTransferOffer(
        world,
        managers,
        offerPal.offer.id,
        'flamengo',
        true,
      );
      expect(resp.ok).toBe(true);
      if (resp.ok) {
        expect(resp.cancelledCompetingOffers).toHaveLength(1);
        expect(resp.unreadyManagerIds).toContain('m1'); // starter sold
      }
      expect(target.clubId).toBe('palmeiras');
      expect(world.offers[offerBot.offer.id]?.status).toBe('CANCELLED');
      expect(world.clubs['botafogo']!.reservedFunds).toBe(0);
      expect(managers['m1']!.ready).toBe(false);
    }
  });
});
