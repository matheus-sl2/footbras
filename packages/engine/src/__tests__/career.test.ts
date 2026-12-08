import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import type { ClubPackData, Manager, PackForeignClubEntry } from '@footbras/shared';
import {
  autoCallUpNationalTeam,
  createRng,
  createWorldFromPack,
  evaluateRoundCareerEvents,
  resignNationalTeam,
  resolvePendingJobOfferConflicts,
  respondJobOffer,
} from '../index.js';

function loadPack(): ClubPackData {
  const brPath = resolve(process.cwd(), 'data/default-pack/brazil-clubs.json');
  const saPath = resolve(process.cwd(), 'data/default-pack/south-america-clubs.json');
  const pack = JSON.parse(readFileSync(brPath, 'utf-8')) as ClubPackData;
  const sa = JSON.parse(readFileSync(saPath, 'utf-8')) as {
    foreignClubs: PackForeignClubEntry[];
  };
  pack.foreignClubs = sa.foreignClubs;
  return pack;
}

function makeManager(
  id: string,
  clubId: string | null,
  prestige: number,
): Manager {
  return {
    id,
    name: id,
    pinHash: 'hash',
    clubId,
    nationalTeamId: null,
    isHost: id === 'm1',
    connected: true,
    ready: false,
    aiTakeover: false,
    preferredSpeed: 2,
    prestige,
    titlesWon: 0,
    careerHistory: [],
  };
}

describe('Carreira, Demissão, Seleção e Conflito C6', () => {
  it('demite técnico com confiança <= 20 a partir da rodada 14 e gera 3 propostas imediatas', () => {
    const world = createWorldFromPack(loadPack(), 777);
    const managers: Record<string, Manager> = {
      m1: makeManager('m1', 'flamengo', 60),
    };

    world.currentRound = 15;
    world.clubs['flamengo']!.boardConfidence = 18;

    evaluateRoundCareerEvents(world, managers, createRng(777));

    expect(managers['m1']!.clubId).toBeNull();
    const offers = Object.values(world.jobOffers).filter(
      (o) => o.managerId === 'm1' && o.reason === 'DEMISSAO',
    );
    expect(offers).toHaveLength(3);

    // Accept one offer immediately (no rival)
    const resp = respondJobOffer(world, managers, 'm1', offers[0]!.id, true);
    expect(resp.ok).toBe(true);
    if (resp.ok) {
      expect(resp.status).toBe('ACCEPTED');
    }
    expect(managers['m1']!.clubId).toBe(offers[0]!.targetId);
  });

  it('C6: quando dois técnicos aceitam proposta do mesmo clube/seleção, vence maior prestígio na virada', () => {
    const world = createWorldFromPack(loadPack(), 888);
    const managers: Record<string, Manager> = {
      m1: makeManager('m1', 'vasco', 55),
      m2: makeManager('m2', 'santos', 82),
    };

    world.jobOffers['jo-1'] = {
      id: 'jo-1',
      managerId: 'm1',
      targetType: 'NATIONAL_TEAM',
      targetId: 'sel-br',
      targetName: 'Seleção Brasileira',
      reason: 'CONVITE_SELECAO',
      status: 'PENDING',
      createdRound: 38,
      expiresRound: 43,
      message: 'Convite Brasil',
    };
    world.jobOffers['jo-2'] = {
      id: 'jo-2',
      managerId: 'm2',
      targetType: 'NATIONAL_TEAM',
      targetId: 'sel-br',
      targetName: 'Seleção Brasileira',
      reason: 'CONVITE_SELECAO',
      status: 'PENDING',
      createdRound: 38,
      expiresRound: 43,
      message: 'Convite Brasil',
    };

    const r1 = respondJobOffer(world, managers, 'm1', 'jo-1', true);
    const r2 = respondJobOffer(world, managers, 'm2', 'jo-2', true);
    expect(r1.ok && r1.status === 'ACCEPTED_PENDING').toBe(true);
    expect(r2.ok && r2.status === 'ACCEPTED_PENDING').toBe(true);

    resolvePendingJobOfferConflicts(world, managers, createRng(1));

    expect(managers['m2']!.nationalTeamId).toBe('sel-br');
    expect(managers['m1']!.nationalTeamId).toBeNull();
    expect(world.jobOffers['jo-2']!.status).toBe('ACCEPTED');
    expect(world.jobOffers['jo-1']!.status).toBe('CANCELLED');

    const resign = resignNationalTeam(world, managers['m2']!);
    expect(resign.ok).toBe(true);
    expect(managers['m2']!.nationalTeamId).toBeNull();
  });

  it('convocação da Seleção não altera o clubId dos jogadores convocados', () => {
    const world = createWorldFromPack(loadPack(), 321);
    const brasil = world.nationalTeams['sel-br']!;
    const beforeClubs = new Map<string, string | null>();
    for (const pid of brasil.squadPlayerIds) {
      beforeClubs.set(pid, world.players[pid]!.clubId);
    }

    autoCallUpNationalTeam(brasil, world.players);
    expect(brasil.squadPlayerIds.length).toBeGreaterThanOrEqual(18);
    for (const pid of brasil.squadPlayerIds) {
      expect(world.players[pid]!.clubId).toBe(beforeClubs.get(pid));
      expect(world.players[pid]!.nationality).toBe('BR');
    }
  });
});
