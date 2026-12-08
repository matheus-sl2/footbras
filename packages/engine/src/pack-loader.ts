import type {
  Club,
  DivisionId,
  Player,
  Position,
  Trait,
  WorldState,
} from '@footbras/shared';
import type { ClubPackData, PackClubEntry } from '@footbras/shared';
import { autoPickLineup } from './lineup.js';
import { createRng, type Rng } from './rng.js';
import { buildSeasonSchedule } from './calendar.js';

const FIRST_NAMES = [
  'Gabriel', 'Lucas', 'Matheus', 'Rafael', 'Bruno', 'Felipe', 'Gustavo', 'Rodrigo',
  'Eduardo', 'Leonardo', 'Danilo', 'Thiago', 'Vinícius', 'Caio', 'Igor', 'André',
  'Marcelo', 'Renato', 'Fábio', 'Diego', 'Murilo', 'Henrique', 'Pedro', 'João',
  'Luan', 'Yuri', 'Breno', 'Kauã', 'Samuel', 'Daniel', 'Arthur', 'Heitor',
  'Everton', 'Weverton', 'Cássio', 'Marcos', 'Paulo', 'Leandro', 'Sérgio', 'Alan',
  'Juninho', 'Dudu', 'Rony', 'Paulinho', 'Wesley', 'Erick', 'Jean', 'Victor',
  'Léo', 'Ruan', 'Vagner', 'Claudinho', 'Zé', 'Raí', 'Tiago', 'Alex',
];

const LAST_NAMES = [
  'Silva', 'Santos', 'Oliveira', 'Souza', 'Lima', 'Pereira', 'Costa', 'Ferreira',
  'Rodrigues', 'Almeida', 'Nascimento', 'Araújo', 'Carvalho', 'Ribeiro', 'Gomes',
  'Martins', 'Rocha', 'Barbosa', 'Cardoso', 'Mendes', 'Teixeira', 'Correia',
  'Moreira', 'Nunes', 'Vieira', 'Dias', 'Monteiro', 'Cavalcanti', 'Castro', 'Campos',
  'Moura', 'Machado', 'Freitas', 'Azevedo', 'Duarte', 'Pinto', 'Ramos', 'Lopes',
  'Batista', 'Reis', 'Soares', 'Melo', 'Borges', 'Andrade', 'Tavares', 'Peixoto',
];

const POSITION_TRAITS: Record<Position, Trait[]> = {
  GOL: ['DEFESA', 'PASSE', 'ESTRELA'],
  LAT: ['VELOCIDADE', 'DESARME', 'PASSE', 'DRIBLE'],
  ZAG: ['DESARME', 'CABECEIO', 'PASSE', 'VELOCIDADE'],
  MEI: ['ARMACAO', 'PASSE', 'FINALIZACAO', 'DRIBLE', 'DESARME', 'VELOCIDADE', 'ESTRELA'],
  ATA: ['FINALIZACAO', 'VELOCIDADE', 'CABECEIO', 'DRIBLE', 'ESTRELA'],
};

const DIVISION_BASE_STRENGTH: Record<DivisionId, [number, number]> = {
  A: [68, 84],
  B: [59, 73],
  C: [51, 65],
  D: [44, 58],
};

function computeSalaryAndMarketValue(
  strength: number,
  age: number,
): { salary: number; marketValue: number } {
  // Exponential curve inspired by Brasfoot
  const factor = Math.pow(Math.max(1, strength - 30) / 10, 2.55);
  const ageMultiplier = age <= 23 ? 1.25 : age <= 28 ? 1.1 : age <= 32 ? 0.85 : 0.55;
  const marketValue = Math.round((factor * 195_000 * ageMultiplier) / 10_000) * 10_000;
  const salary = Math.max(
    4_000,
    Math.round((factor * 2_400) / 500) * 500,
  );
  return {
    salary,
    marketValue: Math.max(50_000, marketValue),
  };
}

function generateTraits(position: Position, strength: number, rng: Rng): Trait[] {
  const pool = POSITION_TRAITS[position].filter(
    (t) => t !== 'ESTRELA' || strength >= 76,
  );
  const first = rng.pick(pool);
  const remaining = pool.filter((t) => t !== first);
  if (remaining.length > 0 && rng.chance(0.75)) {
    return [first, rng.pick(remaining)];
  }
  return [first];
}

function generateSquadForClub(
  entry: PackClubEntry,
  rng: Rng,
  usedNames: Set<string>,
): Player[] {
  if (entry.players && entry.players.length >= 11) {
    return entry.players.map((p, idx) => {
      const { salary, marketValue } = computeSalaryAndMarketValue(p.strength, p.age);
      return {
        id: p.id ?? `${entry.id}-p-${idx + 1}`,
        name: p.name,
        clubId: entry.id,
        position: p.position,
        age: p.age,
        strength: p.strength,
        traits: p.traits ?? generateTraits(p.position, p.strength, rng),
        energy: 100,
        morale: 78,
        salary: p.salary ?? salary,
        marketValue: p.marketValue ?? marketValue,
        yellowCards: 0,
        redCards: 0,
        suspendedMatches: 0,
        injuredMatches: 0,
        listedForSale: false,
        goalsSeason: 0,
        assistsSeason: 0,
      };
    });
  }

  const templatePositions: Position[] = [
    'GOL', 'GOL', 'GOL',
    'LAT', 'LAT', 'LAT', 'LAT',
    'ZAG', 'ZAG', 'ZAG', 'ZAG',
    'MEI', 'MEI', 'MEI', 'MEI', 'MEI', 'MEI',
    'ATA', 'ATA', 'ATA', 'ATA', 'ATA',
  ];

  const [minBase, maxBase] = DIVISION_BASE_STRENGTH[entry.division];
  const repBias = Math.round(((entry.reputation - 60) / 40) * 6);

  return templatePositions.map((position, idx) => {
    let fullName = '';
    for (let attempt = 0; attempt < 20; attempt++) {
      const candidate = `${rng.pick(FIRST_NAMES)} ${rng.pick(LAST_NAMES)}`;
      if (!usedNames.has(candidate)) {
        fullName = candidate;
        usedNames.add(candidate);
        break;
      }
    }
    if (!fullName) {
      fullName = `${rng.pick(FIRST_NAMES)} ${rng.pick(LAST_NAMES)} ${idx + 1}`;
    }

    // Core starters slightly stronger than squad depth
    const depthTier = idx % 3 === 0 ? 3 : idx % 3 === 1 ? 0 : -4;
    const rawStr = rng.int(minBase, maxBase) + repBias + depthTier;
    const strength = Math.max(40, Math.min(93, rawStr));
    const age = rng.int(18, 34);
    const { salary, marketValue } = computeSalaryAndMarketValue(strength, age);

    return {
      id: `${entry.id}-p-${idx + 1}`,
      name: fullName,
      clubId: entry.id,
      position,
      age,
      strength,
      traits: generateTraits(position, strength, rng),
      energy: 100,
      morale: 75,
      salary,
      marketValue,
      yellowCards: 0,
      redCards: 0,
      suspendedMatches: 0,
      injuredMatches: 0,
      listedForSale: idx >= 18 && rng.chance(0.35),
      goalsSeason: 0,
      assistsSeason: 0,
    };
  });
}

function generateFreeAgents(rng: Rng, usedNames: Set<string>, count = 30): Player[] {
  const positions: Position[] = ['GOL', 'LAT', 'ZAG', 'MEI', 'ATA'];
  const list: Player[] = [];
  for (let i = 0; i < count; i++) {
    const position = positions[i % positions.length]!;
    const strength = rng.int(48, 76);
    const age = rng.int(20, 35);
    const { salary, marketValue } = computeSalaryAndMarketValue(strength, age);
    let name = `${rng.pick(FIRST_NAMES)} ${rng.pick(LAST_NAMES)}`;
    if (usedNames.has(name)) {
      name = `${name} Jr.`;
    }
    usedNames.add(name);

    list.push({
      id: `free-p-${i + 1}`,
      name,
      clubId: null,
      position,
      age,
      strength,
      traits: generateTraits(position, strength, rng),
      energy: 100,
      morale: 70,
      salary,
      marketValue,
      yellowCards: 0,
      redCards: 0,
      suspendedMatches: 0,
      injuredMatches: 0,
      listedForSale: true,
      goalsSeason: 0,
      assistsSeason: 0,
    });
  }
  return list;
}

export function createWorldFromPack(
  pack: ClubPackData,
  seed = 2026,
  seasonYear = 2026,
): WorldState {
  const rng = createRng(seed);
  const clubs: Record<string, Club> = {};
  const players: Record<string, Player> = {};
  const usedNames = new Set<string>();

  for (const entry of pack.clubs) {
    const squad = generateSquadForClub(entry, rng, usedNames);
    for (const player of squad) {
      players[player.id] = player;
    }

    const ticketPrice =
      entry.division === 'A'
        ? 70
        : entry.division === 'B'
          ? 45
          : entry.division === 'C'
            ? 30
            : 20;

    const club: Club = {
      id: entry.id,
      name: entry.name,
      shortName: entry.shortName,
      state: entry.state,
      division: entry.division,
      primaryColor: entry.primaryColor,
      secondaryColor: entry.secondaryColor,
      reputation: entry.reputation,
      boardConfidence: 75,
      cash: entry.initialCash,
      reservedFunds: 0,
      stadiumName: entry.stadiumName,
      stadiumCapacity: entry.stadiumCapacity,
      ticketPrice,
      lineup: [],
      bench: [],
      tactics: {
        formation: '4-4-2',
        style: 'EQUILIBRADO',
        marking: 'NORMAL',
      },
      lastTicketRevenue: 0,
      lastWagesPaid: 0,
    };

    const picked = autoPickLineup(club, players);
    club.lineup = picked.lineup;
    club.bench = picked.bench;
    clubs[club.id] = club;
  }

  for (const fa of generateFreeAgents(rng, usedNames, 30)) {
    players[fa.id] = fa;
  }

  const world: WorldState = {
    seasonYear,
    currentRound: 1,
    totalRounds: 1,
    seasonEnded: false,
    seed,
    clubs,
    players,
    competitions: {},
    fixtures: {},
    roundFixtureIds: {},
    cupNextStageSeeded: {},
    offers: {},
    news: [
      {
        id: `news-init-${seasonYear}`,
        round: 1,
        seasonYear,
        category: 'SEASON',
        title: `Temporada ${seasonYear} pronta para começar!`,
        body: 'As Séries A, B, C, D e a Copa do Brasil tiveram seus confrontos sorteados.',
      },
    ],
    championsHistory: [],
  };

  buildSeasonSchedule(world, rng);
  return world;
}
