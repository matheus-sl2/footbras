import type {
  Club,
  ClubTactics,
  Formation,
  NationalTeam,
  Player,
  Position,
  Trait,
  WorldState,
} from '@footbras/shared';
import type { Rng } from './rng.js';

export interface FormationSlotCounts {
  GOL: number;
  LAT: number;
  ZAG: number;
  MEI: number;
  ATA: number;
}

export interface FormationSlotDef {
  index: number;
  position: Position;
  roleLabel: string;
  x: number;
  y: number;
}

export const FORMATION_SLOTS: Record<Formation, FormationSlotCounts> = {
  '4-4-2': { GOL: 1, LAT: 2, ZAG: 2, MEI: 4, ATA: 2 },
  '4-3-3': { GOL: 1, LAT: 2, ZAG: 2, MEI: 3, ATA: 3 },
  '3-5-2': { GOL: 1, LAT: 0, ZAG: 3, MEI: 5, ATA: 2 },
  '4-5-1': { GOL: 1, LAT: 2, ZAG: 2, MEI: 5, ATA: 1 },
  '5-3-2': { GOL: 1, LAT: 2, ZAG: 3, MEI: 3, ATA: 2 },
  '4-2-3-1': { GOL: 1, LAT: 2, ZAG: 2, MEI: 5, ATA: 1 },
};

export const FORMATION_LAYOUT: Record<Formation, FormationSlotDef[]> = {
  '4-4-2': [
    { index: 0, position: 'GOL', roleLabel: 'GOL', x: 50, y: 88 },
    { index: 1, position: 'LAT', roleLabel: 'LE', x: 14, y: 70 },
    { index: 2, position: 'ZAG', roleLabel: 'ZAG', x: 38, y: 73 },
    { index: 3, position: 'ZAG', roleLabel: 'ZAG', x: 62, y: 73 },
    { index: 4, position: 'LAT', roleLabel: 'LD', x: 86, y: 70 },
    { index: 5, position: 'MEI', roleLabel: 'ME', x: 15, y: 44 },
    { index: 6, position: 'MEI', roleLabel: 'VOL', x: 39, y: 49 },
    { index: 7, position: 'MEI', roleLabel: 'MEI', x: 61, y: 49 },
    { index: 8, position: 'MEI', roleLabel: 'MD', x: 85, y: 44 },
    { index: 9, position: 'ATA', roleLabel: 'ATA', x: 36, y: 16 },
    { index: 10, position: 'ATA', roleLabel: 'ATA', x: 64, y: 16 },
  ],
  '4-3-3': [
    { index: 0, position: 'GOL', roleLabel: 'GOL', x: 50, y: 88 },
    { index: 1, position: 'LAT', roleLabel: 'LE', x: 14, y: 70 },
    { index: 2, position: 'ZAG', roleLabel: 'ZAG', x: 38, y: 73 },
    { index: 3, position: 'ZAG', roleLabel: 'ZAG', x: 62, y: 73 },
    { index: 4, position: 'LAT', roleLabel: 'LD', x: 86, y: 70 },
    { index: 5, position: 'MEI', roleLabel: 'MC', x: 24, y: 46 },
    { index: 6, position: 'MEI', roleLabel: 'VOL', x: 50, y: 51 },
    { index: 7, position: 'MEI', roleLabel: 'MC', x: 76, y: 46 },
    { index: 8, position: 'ATA', roleLabel: 'PE', x: 18, y: 20 },
    { index: 9, position: 'ATA', roleLabel: 'CA', x: 50, y: 14 },
    { index: 10, position: 'ATA', roleLabel: 'PD', x: 82, y: 20 },
  ],
  '3-5-2': [
    { index: 0, position: 'GOL', roleLabel: 'GOL', x: 50, y: 88 },
    { index: 1, position: 'ZAG', roleLabel: 'ZAG', x: 23, y: 72 },
    { index: 2, position: 'ZAG', roleLabel: 'ZAG', x: 50, y: 74 },
    { index: 3, position: 'ZAG', roleLabel: 'ZAG', x: 77, y: 72 },
    { index: 4, position: 'MEI', roleLabel: 'AE', x: 13, y: 45 },
    { index: 5, position: 'MEI', roleLabel: 'VOL', x: 34, y: 53 },
    { index: 6, position: 'MEI', roleLabel: 'MEI', x: 50, y: 37 },
    { index: 7, position: 'MEI', roleLabel: 'VOL', x: 66, y: 53 },
    { index: 8, position: 'MEI', roleLabel: 'AD', x: 87, y: 45 },
    { index: 9, position: 'ATA', roleLabel: 'ATA', x: 36, y: 16 },
    { index: 10, position: 'ATA', roleLabel: 'ATA', x: 64, y: 16 },
  ],
  '4-5-1': [
    { index: 0, position: 'GOL', roleLabel: 'GOL', x: 50, y: 88 },
    { index: 1, position: 'LAT', roleLabel: 'LE', x: 14, y: 71 },
    { index: 2, position: 'ZAG', roleLabel: 'ZAG', x: 38, y: 73 },
    { index: 3, position: 'ZAG', roleLabel: 'ZAG', x: 62, y: 73 },
    { index: 4, position: 'LAT', roleLabel: 'LD', x: 86, y: 71 },
    { index: 5, position: 'MEI', roleLabel: 'ME', x: 14, y: 43 },
    { index: 6, position: 'MEI', roleLabel: 'VOL', x: 34, y: 52 },
    { index: 7, position: 'MEI', roleLabel: 'MEI', x: 50, y: 35 },
    { index: 8, position: 'MEI', roleLabel: 'VOL', x: 66, y: 52 },
    { index: 9, position: 'MEI', roleLabel: 'MD', x: 86, y: 43 },
    { index: 10, position: 'ATA', roleLabel: 'CA', x: 50, y: 14 },
  ],
  '5-3-2': [
    { index: 0, position: 'GOL', roleLabel: 'GOL', x: 50, y: 88 },
    { index: 1, position: 'LAT', roleLabel: 'LE', x: 12, y: 65 },
    { index: 2, position: 'ZAG', roleLabel: 'ZAG', x: 31, y: 73 },
    { index: 3, position: 'ZAG', roleLabel: 'ZAG', x: 50, y: 75 },
    { index: 4, position: 'ZAG', roleLabel: 'ZAG', x: 69, y: 73 },
    { index: 5, position: 'LAT', roleLabel: 'LD', x: 88, y: 65 },
    { index: 6, position: 'MEI', roleLabel: 'MC', x: 25, y: 44 },
    { index: 7, position: 'MEI', roleLabel: 'VOL', x: 50, y: 50 },
    { index: 8, position: 'MEI', roleLabel: 'MC', x: 75, y: 44 },
    { index: 9, position: 'ATA', roleLabel: 'ATA', x: 36, y: 16 },
    { index: 10, position: 'ATA', roleLabel: 'ATA', x: 64, y: 16 },
  ],
  '4-2-3-1': [
    { index: 0, position: 'GOL', roleLabel: 'GOL', x: 50, y: 88 },
    { index: 1, position: 'LAT', roleLabel: 'LE', x: 14, y: 72 },
    { index: 2, position: 'ZAG', roleLabel: 'ZAG', x: 38, y: 74 },
    { index: 3, position: 'ZAG', roleLabel: 'ZAG', x: 62, y: 74 },
    { index: 4, position: 'LAT', roleLabel: 'LD', x: 86, y: 72 },
    { index: 5, position: 'MEI', roleLabel: 'VOL', x: 35, y: 55 },
    { index: 6, position: 'MEI', roleLabel: 'VOL', x: 65, y: 55 },
    { index: 7, position: 'MEI', roleLabel: 'ME', x: 17, y: 34 },
    { index: 8, position: 'MEI', roleLabel: 'MEI', x: 50, y: 34 },
    { index: 9, position: 'MEI', roleLabel: 'MD', x: 83, y: 34 },
    { index: 10, position: 'ATA', roleLabel: 'CA', x: 50, y: 14 },
  ],
};

export function getPositionCompatibility(
  playerPos: Position,
  slotPos: Position,
): { factor: number; fit: 'NATURAL' | 'ADAPTED' | 'OUT_OF_POS' } {
  if (playerPos === slotPos) {
    return { factor: 1.0, fit: 'NATURAL' };
  }
  if (playerPos === 'GOL' || slotPos === 'GOL') {
    return { factor: 0.45, fit: 'OUT_OF_POS' };
  }
  const adjacent =
    (playerPos === 'LAT' && (slotPos === 'ZAG' || slotPos === 'MEI')) ||
    (playerPos === 'ZAG' && slotPos === 'LAT') ||
    (playerPos === 'MEI' && (slotPos === 'LAT' || slotPos === 'ATA')) ||
    (playerPos === 'ATA' && slotPos === 'MEI');
  if (adjacent) {
    return { factor: 0.92, fit: 'ADAPTED' };
  }
  return { factor: 0.72, fit: 'OUT_OF_POS' };
}

/**
 * Arranges a list of player IDs into the exact 11 slots of a given formation,
 * matching natural positions first, then adjacent positions, then best fallback.
 */
export function arrangeLineupForFormation(
  playerIds: string[],
  formation: Formation,
  players: Record<string, Player>,
): string[] {
  const layout = FORMATION_LAYOUT[formation];
  const validIds = playerIds.filter((id) => Boolean(players[id]));
  if (validIds.length === 0) return [];

  const assigned: Array<string | null> = new Array(layout.length).fill(null);
  const used = new Set<string>();

  // Pass 1: exact position match (strongest players fill priority slots first)
  for (let i = 0; i < layout.length; i++) {
    const slot = layout[i]!;
    const candidate = validIds
      .filter((id) => !used.has(id) && players[id]!.position === slot.position)
      .sort((a, b) => players[b]!.strength - players[a]!.strength)[0];
    if (candidate) {
      assigned[i] = candidate;
      used.add(candidate);
    }
  }

  // Pass 2: best compatibility score for remaining players
  for (let i = 0; i < layout.length; i++) {
    if (assigned[i] !== null) continue;
    const slot = layout[i]!;
    const remaining = validIds.filter((id) => !used.has(id));
    if (remaining.length === 0) break;
    remaining.sort((a, b) => {
      const compA = getPositionCompatibility(players[a]!.position, slot.position).factor;
      const compB = getPositionCompatibility(players[b]!.position, slot.position).factor;
      if (compB !== compA) return compB - compA;
      return players[b]!.strength - players[a]!.strength;
    });
    const best = remaining[0]!;
    assigned[i] = best;
    used.add(best);
  }

  return assigned.filter((id): id is string => id !== null);
}

export function isPlayerAvailable(player: Player): boolean {
  return player.suspendedMatches === 0 && player.injuredMatches === 0;
}

export function getClubPlayers(
  clubId: string,
  players: Record<string, Player>,
): Player[] {
  return Object.values(players).filter((p) => p.clubId === clubId);
}

function playerScore(player: Player): number {
  return player.strength * (0.65 + 0.35 * (player.energy / 100));
}

function pickLineupFromPool(
  squad: Player[],
  tactics: ClubTactics,
): { lineup: string[]; bench: string[] } {
  const slots = FORMATION_SLOTS[tactics.formation];
  const selected = new Set<string>();
  const lineup: string[] = [];

  const pickByPosition = (pos: Position, count: number) => {
    const candidates = squad
      .filter((p) => p.position === pos && !selected.has(p.id))
      .sort((a, b) => playerScore(b) - playerScore(a));
    for (let i = 0; i < count && i < candidates.length; i++) {
      const p = candidates[i]!;
      selected.add(p.id);
      lineup.push(p.id);
    }
  };

  pickByPosition('GOL', slots.GOL);
  pickByPosition('ZAG', slots.ZAG);
  pickByPosition('LAT', slots.LAT);
  pickByPosition('MEI', slots.MEI);
  pickByPosition('ATA', slots.ATA);

  if (lineup.length < 11) {
    const remaining = squad
      .filter((p) => !selected.has(p.id) && p.position !== 'GOL')
      .sort((a, b) => playerScore(b) - playerScore(a));
    for (const p of remaining) {
      if (lineup.length >= 11) break;
      selected.add(p.id);
      lineup.push(p.id);
    }
  }

  if (lineup.length < 11) {
    const remaining = squad
      .filter((p) => !selected.has(p.id))
      .sort((a, b) => playerScore(b) - playerScore(a));
    for (const p of remaining) {
      if (lineup.length >= 11) break;
      selected.add(p.id);
      lineup.push(p.id);
    }
  }

  const byId: Record<string, Player> = {};
  for (const p of squad) byId[p.id] = p;
  const arrangedLineup = arrangeLineupForFormation(lineup, tactics.formation, byId);

  const benchCandidates = squad
    .filter((p) => !selected.has(p.id))
    .sort((a, b) => {
      if (a.position === 'GOL' && b.position !== 'GOL') return -1;
      if (b.position === 'GOL' && a.position !== 'GOL') return 1;
      return playerScore(b) - playerScore(a);
    });

  return {
    lineup: arrangedLineup,
    bench: benchCandidates.slice(0, 8).map((p) => p.id),
  };
}

export function autoPickLineup(
  club: Club,
  players: Record<string, Player>,
): { lineup: string[]; bench: string[] } {
  const squad = getClubPlayers(club.id, players).filter(isPlayerAvailable);
  return pickLineupFromPool(squad, club.tactics);
}

const YOUTH_FIRST_NAMES = [
  'Lucas',
  'Gabriel',
  'Mateus',
  'Rafael',
  'Cauã',
  'Enzo',
  'Pedro',
  'Guilherme',
  'Vitor',
  'Thiago',
];

const YOUTH_LAST_NAMES = [
  'Silva',
  'Santos',
  'Oliveira',
  'Pereira',
  'Costa',
  'Souza',
  'Almeida',
  'Ferreira',
  'Lima',
  'Rocha',
];

function createEmergencyYouthPlayer(
  club: Club,
  position: Position,
  rng: Rng,
  suffix: number,
): Player {
  const baseStrength =
    club.division === 'A'
      ? 58
      : club.division === 'B'
        ? 53
        : club.division === 'C'
          ? 48
          : club.division === 'EXT'
            ? 62
            : 44;
  const strength = Math.max(40, Math.min(68, baseStrength + rng.int(-3, 4)));
  const trait: Trait = position === 'GOL' ? 'DEFESA' : 'VELOCIDADE';
  const salary = Math.round((strength * 450) / 100) * 100;
  const marketValue = strength * 12000;

  return {
    id: `youth-${club.id}-${Date.now()}-${suffix}-${rng.int(100, 999)}`,
    name: `${rng.pick(YOUTH_FIRST_NAMES)} ${rng.pick(YOUTH_LAST_NAMES)}`,
    clubId: club.id,
    nationality: club.country ?? 'BR',
    position,
    age: rng.int(17, 19),
    strength,
    traits: [trait],
    energy: 100,
    morale: 75,
    salary,
    marketValue,
    yellowCards: 0,
    redCards: 0,
    suspendedMatches: 0,
    injuredMatches: 0,
    listedForSale: false,
    goalsSeason: 0,
    assistsSeason: 0,
    isYouthAcademy: true,
  };
}

export function ensureValidLineup(
  club: Club,
  world: WorldState,
  rng: Rng,
): { promotedYouthCount: number } {
  let promotedYouthCount = 0;
  const squad = getClubPlayers(club.id, world.players);
  const available = squad.filter(isPlayerAvailable);
  const hasAvailableGk = available.some((p) => p.position === 'GOL');

  if (!hasAvailableGk) {
    const youthGk = createEmergencyYouthPlayer(
      club,
      'GOL',
      rng,
      promotedYouthCount++,
    );
    world.players[youthGk.id] = youthGk;
    available.push(youthGk);
  }

  while (available.length < 11) {
    const posOrder: Position[] = ['ZAG', 'LAT', 'MEI', 'ATA'];
    const pos = posOrder[available.length % posOrder.length]!;
    const youth = createEmergencyYouthPlayer(
      club,
      pos,
      rng,
      promotedYouthCount++,
    );
    world.players[youth.id] = youth;
    available.push(youth);
  }

  const validExistingLineup = club.lineup.filter((id) => {
    const p = world.players[id];
    return p && p.clubId === club.id && isPlayerAvailable(p);
  });

  const validExistingBench = club.bench.filter((id) => {
    const p = world.players[id];
    return (
      p &&
      p.clubId === club.id &&
      isPlayerAvailable(p) &&
      !validExistingLineup.includes(id)
    );
  });

  const hasLineupGk = validExistingLineup.some(
    (id) => world.players[id]?.position === 'GOL',
  );

  if (validExistingLineup.length === 11 && hasLineupGk) {
    club.lineup = validExistingLineup;
    club.bench = validExistingBench.slice(0, 8);
  } else {
    const auto = autoPickLineup(club, world.players);
    club.lineup = auto.lineup;
    club.bench = auto.bench;
  }

  return { promotedYouthCount };
}

export function validateLineupChange(
  club: Club,
  players: Record<string, Player>,
  lineup: string[],
  bench: string[],
): { ok: true } | { ok: false; reason: string } {
  if (lineup.length !== 11) {
    return {
      ok: false,
      reason: `A escalação titular precisa ter exatamente 11 jogadores (enviados: ${lineup.length}).`,
    };
  }
  if (bench.length > 8) {
    return {
      ok: false,
      reason: 'O banco de reservas comporta no máximo 8 jogadores.',
    };
  }

  const seen = new Set<string>();
  let gkCount = 0;

  for (const id of lineup) {
    if (seen.has(id)) {
      return { ok: false, reason: 'Há jogador duplicado na escalação.' };
    }
    seen.add(id);
    const p = players[id];
    if (!p || p.clubId !== club.id) {
      return { ok: false, reason: 'Jogador não pertence ao clube.' };
    }
    if (!isPlayerAvailable(p) && !club.lineup.includes(id)) {
      return {
        ok: false,
        reason: `${p.name} está suspenso ou lesionado e não pode ser escalado.`,
      };
    }
    if (p.position === 'GOL') gkCount++;
  }

  if (gkCount < 1) {
    return {
      ok: false,
      reason: 'É obrigatório escalar pelo menos 1 goleiro entre os titulares.',
    };
  }

  for (const id of bench) {
    if (seen.has(id)) {
      return { ok: false, reason: 'Jogador não pode estar titular e reserva ao mesmo tempo.' };
    }
    seen.add(id);
    const p = players[id];
    if (!p || p.clubId !== club.id) {
      return { ok: false, reason: 'Reserva não pertence ao clube.' };
    }
    if (!isPlayerAvailable(p) && !club.bench.includes(id)) {
      return {
        ok: false,
        reason: `${p.name} está suspenso ou lesionado e não pode ir para o banco.`,
      };
    }
  }

  return { ok: true };
}

/**
 * National Team squad call-up & lineup helpers (never alters player.clubId)
 */
export function autoCallUpNationalTeam(
  team: NationalTeam,
  players: Record<string, Player>,
): string[] {
  const pool = Object.values(players)
    .filter((p) => (p.nationality || 'BR') === team.countryCode)
    .sort((a, b) => b.strength - a.strength);

  const selected = new Set<string>();
  const quotas: Array<[Position, number]> = [
    ['GOL', 3],
    ['ZAG', 4],
    ['LAT', 4],
    ['MEI', 6],
    ['ATA', 6],
  ];

  for (const [pos, qty] of quotas) {
    const byPos = pool.filter((p) => p.position === pos && !selected.has(p.id));
    for (let i = 0; i < qty && i < byPos.length; i++) {
      selected.add(byPos[i]!.id);
    }
  }

  for (const p of pool) {
    if (selected.size >= 23) break;
    selected.add(p.id);
  }

  team.squadPlayerIds = Array.from(selected);
  const picked = autoPickNationalLineup(team, players);
  team.lineup = picked.lineup;
  team.bench = picked.bench;
  return team.squadPlayerIds;
}

export function autoPickNationalLineup(
  team: NationalTeam,
  players: Record<string, Player>,
): { lineup: string[]; bench: string[] } {
  const squad = team.squadPlayerIds
    .map((id) => players[id])
    .filter((p): p is Player => Boolean(p) && isPlayerAvailable(p));
  return pickLineupFromPool(squad, team.tactics);
}

export function ensureValidNationalLineup(
  team: NationalTeam,
  world: WorldState,
): void {
  const validSquad = team.squadPlayerIds.filter((id) => Boolean(world.players[id]));
  if (validSquad.length < 18) {
    autoCallUpNationalTeam(team, world.players);
    return;
  }
  team.squadPlayerIds = validSquad;

  const squadSet = new Set(team.squadPlayerIds);
  const validLineup = team.lineup.filter((id) => {
    const p = world.players[id];
    return p && squadSet.has(id) && isPlayerAvailable(p);
  });
  const validBench = team.bench.filter((id) => {
    const p = world.players[id];
    return p && squadSet.has(id) && isPlayerAvailable(p) && !validLineup.includes(id);
  });
  const hasGk = validLineup.some((id) => world.players[id]?.position === 'GOL');

  if (validLineup.length === 11 && hasGk) {
    team.lineup = validLineup;
    team.bench = validBench.slice(0, 7);
  } else {
    const picked = autoPickNationalLineup(team, world.players);
    team.lineup = picked.lineup;
    team.bench = picked.bench;
  }
}

export function validateNationalCallUp(
  team: NationalTeam,
  players: Record<string, Player>,
  squadPlayerIds: string[],
): { ok: true } | { ok: false; reason: string } {
  if (squadPlayerIds.length < 18 || squadPlayerIds.length > 26) {
    return {
      ok: false,
      reason: 'A convocação deve ter entre 18 e 26 jogadores.',
    };
  }
  const seen = new Set<string>();
  let gk = 0;
  for (const id of squadPlayerIds) {
    if (seen.has(id)) {
      return { ok: false, reason: 'Jogador repetido na convocação.' };
    }
    seen.add(id);
    const p = players[id];
    if (!p || (p.nationality || 'BR') !== team.countryCode) {
      return {
        ok: false,
        reason: `Todos os convocados precisam ter nacionalidade ${team.countryCode}.`,
      };
    }
    if (p.position === 'GOL') gk++;
  }
  if (gk < 2) {
    return {
      ok: false,
      reason: 'Convoque pelo menos 2 goleiros.',
    };
  }
  return { ok: true };
}

export function validateNationalLineupChange(
  team: NationalTeam,
  players: Record<string, Player>,
  lineup: string[],
  bench: string[],
): { ok: true } | { ok: false; reason: string } {
  if (lineup.length !== 11) {
    return {
      ok: false,
      reason: 'A escalação titular precisa ter exatamente 11 jogadores.',
    };
  }
  if (bench.length > 8) {
    return { ok: false, reason: 'O banco comporta no máximo 8 jogadores.' };
  }
  const squadSet = new Set(team.squadPlayerIds);
  const seen = new Set<string>();
  let gk = 0;
  for (const id of lineup) {
    if (seen.has(id) || !squadSet.has(id)) {
      return { ok: false, reason: 'Jogador inválido ou não convocado.' };
    }
    seen.add(id);
    const p = players[id];
    if (!p || !isPlayerAvailable(p)) {
      return { ok: false, reason: 'Jogador suspenso/lesionado não pode jogar.' };
    }
    if (p.position === 'GOL') gk++;
  }
  if (gk < 1) {
    return { ok: false, reason: 'Escale pelo menos 1 goleiro titular.' };
  }
  for (const id of bench) {
    if (seen.has(id) || !squadSet.has(id)) {
      return { ok: false, reason: 'Reserva inválido ou não convocado.' };
    }
    seen.add(id);
    const p = players[id];
    if (!p || !isPlayerAvailable(p)) {
      return { ok: false, reason: 'Reserva suspenso/lesionado.' };
    }
  }
  return { ok: true };
}
