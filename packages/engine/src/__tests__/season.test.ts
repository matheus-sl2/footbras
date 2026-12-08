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
  computeDivisionStandings,
  createRng,
  createWorldFromPack,
  simulateFullRoundInstant,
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

describe('Simulação de Temporada Completa Marco 2 (Estaduais, Séries A-D, Copa, Continentais e Copa América)', () => {
  it('simula todas as 75 rodadas sem conflitos e executa acesso/rebaixamento + campeões', () => {
    const pack = loadPack();
    const world = createWorldFromPack(pack, 2026, 2026);
    const managers: Record<string, Manager> = {};
    const rng = createRng(999);

    expect(Object.keys(world.clubs).length).toBeGreaterThanOrEqual(300); // 80 BR + 245 EA FC 26 foreign clubs
    expect(Object.keys(world.nationalTeams)).toHaveLength(8);
    expect(world.totalRounds).toBe(75);

    // Ensure European clubs are NOT placed in Libertadores or Sul-Americana
    const libClubs = world.competitions['libertadores']!.clubIds;
    for (const cid of libClubs) {
      const c = world.clubs[cid]!;
      expect(['BR', 'AR', 'UY', 'CO', 'CL', 'PY', 'EC', 'PE', 'BO', 'VE']).toContain(c.country);
    }

    // Ensure real EA FC 26 Brazilian stars abroad are in the Brazil national team pool
    const brSquadNames = world.nationalTeams['sel-br']!.squadPlayerIds.map(
      (id) => world.players[id]?.name,
    );
    expect(brSquadNames).toContain('Vini Jr.');

    // Ensure no club or national team plays twice in the same roundNumber
    for (const [roundStr, fids] of Object.entries(world.roundFixtureIds)) {
      const seen = new Set<string>();
      for (const fid of fids) {
        const f = world.fixtures[fid]!;
        expect(seen.has(f.homeClubId), `Duplicado em R${roundStr}`).toBe(false);
        expect(seen.has(f.awayClubId), `Duplicado em R${roundStr}`).toBe(false);
        seen.add(f.homeClubId);
        seen.add(f.awayClubId);
      }
    }

    let safety = 0;
    while (!world.seasonEnded && safety < 90) {
      simulateFullRoundInstant(world, managers, rng);
      safety++;
    }

    expect(world.seasonEnded).toBe(true);

    // Verify all 4 Brazilian divisions played 38 games per club
    const standABefore = computeDivisionStandings(world, 'A');
    const standBBefore = computeDivisionStandings(world, 'B');
    const standCBefore = computeDivisionStandings(world, 'C');
    const standDBefore = computeDivisionStandings(world, 'D');

    for (const table of [standABefore, standBBefore, standCBefore, standDBefore]) {
      expect(table).toHaveLength(20);
      for (const row of table) {
        expect(row.played).toBe(38);
        expect(Number.isNaN(row.points)).toBe(false);
      }
    }

    // Verify Copa do Brasil, Libertadores, Sul-Americana, Copa América and Estaduais champions exist
    expect(world.competitions['copa-do-brasil']?.championClubId).toBeTruthy();
    expect(world.competitions['libertadores']?.championClubId).toBeTruthy();
    expect(world.competitions['sul-americana']?.championClubId).toBeTruthy();
    expect(world.competitions['copa-america']?.championClubId).toBeTruthy();
    expect(world.competitions['est-sp']?.championClubId).toBeTruthy();
    expect(world.competitions['est-rj']?.championClubId).toBeTruthy();

    for (const club of Object.values(world.clubs)) {
      expect(Number.isFinite(club.cash)).toBe(true);
      expect(Number.isNaN(club.cash)).toBe(false);
    }

    const relegatedFromA = standABefore.slice(-4).map((r) => r.clubId);
    const promotedToA = standBBefore.slice(0, 4).map((r) => r.clubId);

    const record = advanceToNextSeason(world, managers, rng);
    expect(record.seasonYear).toBe(2026);
    expect(record.libertadores).toBeTruthy();
    expect(record.sulAmericana).toBeTruthy();
    expect(record.copaAmerica).toBeTruthy();
    expect(world.seasonYear).toBe(2027);
    expect(world.currentRound).toBe(1);
    expect(world.seasonEnded).toBe(false);

    for (const cid of relegatedFromA) {
      expect(world.clubs[cid]?.division).toBe('B');
    }
    for (const cid of promotedToA) {
      expect(world.clubs[cid]?.division).toBe('A');
    }
  });
});
