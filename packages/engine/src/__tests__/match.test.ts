import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import type { ClubPackData } from '@footbras/shared';
import {
  applyLiveSubstitution,
  applyLiveSwapPositions,
  applyLiveTactics,
  createMatchLiveState,
  createRng,
  createWorldFromPack,
  FORMATION_LAYOUT,
  stepMatchMinute,
} from '../index.js';

function loadPack(): ClubPackData {
  const path = resolve(process.cwd(), 'data/default-pack/brazil-clubs.json');
  return JSON.parse(readFileSync(path, 'utf-8')) as ClubPackData;
}

describe('Simulador de Partida & Regras de Substituição (C5)', () => {
  it('simula 90 minutos, respeita limite de 5 substituições e impede substituir expulso', () => {
    const world = createWorldFromPack(loadPack(), 404);
    const home = world.clubs['flamengo']!;
    const away = world.clubs['vasco']!;
    const fixture = Object.values(world.fixtures).find(
      (f) => f.competitionId === 'serie-a',
    )!;
    const rng = createRng(404);
    const match = createMatchLiveState(fixture, home, away, world.players, rng);

    // Step 10 minutes
    for (let i = 0; i < 10; i++) {
      stepMatchMinute(match, home, away, world.players, rng, {
        home: false,
        away: true,
      });
    }
    expect(match.minute).toBe(10);

    // Make 5 valid substitutions on home side
    for (let s = 0; s < 5; s++) {
      const outId = match.home.onPitch.find(
        (id) => world.players[id]?.position !== 'GOL',
      )!;
      const inId = match.home.bench[0]!;
      const res = applyLiveSubstitution(
        match,
        'home',
        outId,
        inId,
        home.name,
        world.players,
      );
      expect(res.ok).toBe(true);
    }

    // 6th substitution must be rejected (C5)
    const extraOut = match.home.onPitch[1]!;
    const extraIn = match.home.bench[0]!;
    const rejected6th = applyLiveSubstitution(
      match,
      'home',
      extraOut,
      extraIn,
      home.name,
      world.players,
    );
    expect(rejected6th.ok).toBe(false);

    // Sent-off player cannot be substituted (C5)
    const awayOut = match.away.onPitch[2]!;
    match.away.sentOff.push(awayOut);
    const rejectedSentOff = applyLiveSubstitution(
      match,
      'away',
      awayOut,
      match.away.bench[0]!,
      away.name,
      world.players,
    );
    expect(rejectedSentOff.ok).toBe(false);

    while (!match.finished) {
      stepMatchMinute(match, home, away, world.players, rng, {
        home: false,
        away: true,
      });
    }
    expect(match.minute).toBe(90);
    expect(match.finished).toBe(true);
  });

  it('altera formação ao vivo reorganizando posições e permite trocar jogadores em campo sem gastar substituição', () => {
    const world = createWorldFromPack(loadPack(), 512);
    const home = world.clubs['flamengo']!;
    const away = world.clubs['palmeiras']!;
    const fixture = Object.values(world.fixtures).find(
      (f) => f.competitionId === 'serie-a',
    )!;
    const rng = createRng(512);
    const match = createMatchLiveState(fixture, home, away, world.players, rng);

    expect(match.home.tactics.formation).toBe('4-4-2');
    expect(FORMATION_LAYOUT['4-3-3']).toHaveLength(11);

    // Change formation live to 4-3-3
    const tacRes = applyLiveTactics(
      match,
      'home',
      { formation: '4-3-3', style: 'OFENSIVO', marking: 'NORMAL' },
      home.name,
      world.players,
    );
    expect(tacRes.ok).toBe(true);
    expect(match.home.tactics.formation).toBe('4-3-3');
    expect(match.home.tactics.style).toBe('OFENSIVO');
    // Goalkeeper remains in slot 0
    expect(world.players[match.home.onPitch[0]!]?.position).toBe('GOL');
    // Event logged in match narration
    expect(match.events.some((e) => e.text.includes('4-3-3'))).toBe(true);

    // Swap two on-pitch players without spending a substitution
    const pA = match.home.onPitch[9]!;
    const pB = match.home.onPitch[10]!;
    const swapRes = applyLiveSwapPositions(match, 'home', pA, pB);
    expect(swapRes.ok).toBe(true);
    expect(match.home.onPitch[9]).toBe(pB);
    expect(match.home.onPitch[10]).toBe(pA);
    expect(match.home.substitutionsMade).toBe(0);
  });
});
