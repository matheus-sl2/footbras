import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import type { ClubPackData, Manager } from '@footbras/shared';
import {
  advanceToNextSeason,
  computeDivisionStandings,
  createRng,
  createWorldFromPack,
  simulateFullRoundInstant,
} from '../index.js';

function loadPack(): ClubPackData {
  const path = resolve(process.cwd(), 'data/default-pack/brazil-clubs.json');
  return JSON.parse(readFileSync(path, 'utf-8')) as ClubPackData;
}

describe('Simulação de Temporada Completa (80 clubes + Copa do Brasil)', () => {
  it('simula uma temporada inteira sem erros e executa acesso/rebaixamento corretamente', () => {
    const pack = loadPack();
    const world = createWorldFromPack(pack, 2026, 2026);
    const managers: Record<string, Manager> = {};
    const rng = createRng(999);

    expect(Object.keys(world.clubs)).toHaveLength(80);
    expect(world.totalRounds).toBe(48);

    let safety = 0;
    while (!world.seasonEnded && safety < 60) {
      simulateFullRoundInstant(world, managers, rng);
      safety++;
    }

    expect(world.seasonEnded).toBe(true);

    // Check 38 matches played for every team in A, B, C, D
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

    // Copa do Brasil final played & winner defined
    const cupFinal = Object.values(world.fixtures).find(
      (f) =>
        f.competitionId === 'copa-do-brasil' &&
        f.cupStage === 'FINAL' &&
        f.leg === 2,
    );
    expect(cupFinal?.played).toBe(true);
    expect(cupFinal?.winnerClubId).toBeTruthy();

    // Check cash sanity
    for (const club of Object.values(world.clubs)) {
      expect(Number.isFinite(club.cash)).toBe(true);
      expect(Number.isNaN(club.cash)).toBe(false);
    }

    const relegatedFromA = standABefore.slice(-4).map((r) => r.clubId);
    const promotedToA = standBBefore.slice(0, 4).map((r) => r.clubId);

    const record = advanceToNextSeason(world, managers, rng);
    expect(record.seasonYear).toBe(2026);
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
