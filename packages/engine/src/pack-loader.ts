import type {
  Club,
  ClubPackData,
  DivisionId,
  NationalTeam,
  PackClubEntry,
  PackForeignClubEntry,
  Player,
  Position,
  Trait,
  WorldMode,
  WorldState,
} from '@footbras/shared';

export const EUROPEAN_LEAGUES = [
  'Premier League',
  'LALIGA EA SPORTS',
  'Serie A Enilive',
  'Bundesliga',
  "Ligue 1 McDonald's",
  'Liga Portugal',
  'Eredivisie',
] as const;

export interface CreateWorldOptions {
  worldMode?: WorldMode;
  primaryLeagueName?: string;
}

function assignDefaultClubRoles(club: Club, players: Record<string, Player>): void {
  const starters = club.lineup
    .map((id) => players[id])
    .filter((p): p is Player => Boolean(p));
  if (starters.length === 0) return;

  // Captain: oldest/most experienced strong starter (prefer ZAG/MEI/GOL or highest strength)
  const captain = [...starters].sort((a, b) => {
    const scoreA = a.strength + (a.age >= 27 ? 6 : 0) + (a.traits.includes('ESTRELA') ? 4 : 0);
    const scoreB = b.strength + (b.age >= 27 ? 6 : 0) + (b.traits.includes('ESTRELA') ? 4 : 0);
    return scoreB - scoreA;
  })[0];
  club.captainId = captain?.id ?? null;

  // Penalty taker: best ATA/MEI starter (bonus for FINALIZACAO / ESTRELA)
  const pen = [...starters].sort((a, b) => {
    const posBonus = (p: Player) => (p.position === 'ATA' ? 12 : p.position === 'MEI' ? 7 : 0);
    const traitBonus = (p: Player) =>
      (p.traits.includes('FINALIZACAO') ? 6 : 0) + (p.traits.includes('ESTRELA') ? 3 : 0);
    return (
      b.strength + posBonus(b) + traitBonus(b) -
      (a.strength + posBonus(a) + traitBonus(a))
    );
  })[0];
  club.penaltyTakerId = pen?.id ?? null;
  club.trainingFocus = 'EQUILIBRADO';
}
import { buildSeasonSchedule } from './calendar.js';
import { ensureWorldManagementInitialized } from './club-management.js';
import { autoCallUpNationalTeam, autoPickLineup } from './lineup.js';
import { createRng, type Rng } from './rng.js';

const FIRST_NAMES_BR = [
  'Gabriel', 'Lucas', 'Matheus', 'Rafael', 'Bruno', 'Felipe', 'Gustavo', 'Rodrigo',
  'Eduardo', 'Leonardo', 'Danilo', 'Thiago', 'Vinícius', 'Caio', 'Igor', 'André',
  'Marcelo', 'Renato', 'Fábio', 'Diego', 'Murilo', 'Henrique', 'Pedro', 'João',
  'Luan', 'Yuri', 'Breno', 'Kauã', 'Samuel', 'Daniel', 'Arthur', 'Heitor',
  'Everton', 'Weverton', 'Cássio', 'Marcos', 'Paulo', 'Leandro', 'Sérgio', 'Alan',
  'Juninho', 'Dudu', 'Rony', 'Paulinho', 'Wesley', 'Erick', 'Jean', 'Victor',
  'Léo', 'Ruan', 'Vagner', 'Claudinho', 'Zé', 'Raí', 'Tiago', 'Alex',
];

const LAST_NAMES_BR = [
  'Silva', 'Santos', 'Oliveira', 'Souza', 'Lima', 'Pereira', 'Costa', 'Ferreira',
  'Rodrigues', 'Almeida', 'Nascimento', 'Araújo', 'Carvalho', 'Ribeiro', 'Gomes',
  'Martins', 'Rocha', 'Barbosa', 'Cardoso', 'Mendes', 'Teixeira', 'Correia',
  'Moreira', 'Nunes', 'Vieira', 'Dias', 'Monteiro', 'Cavalcanti', 'Castro', 'Campos',
  'Moura', 'Machado', 'Freitas', 'Azevedo', 'Duarte', 'Pinto', 'Ramos', 'Lopes',
  'Batista', 'Reis', 'Soares', 'Melo', 'Borges', 'Andrade', 'Tavares', 'Peixoto',
];

const FIRST_NAMES_LATAM = [
  'Julián', 'Lautaro', 'Enzo', 'Nahuel', 'Gonzalo', 'Nicolás', 'Facundo', 'Sebastián',
  'Maximiliano', 'Agustín', 'Matías', 'Santiago', 'Tomás', 'Federico', 'Ignacio', 'Diego',
  'Franco', 'Joaquín', 'Valentín', 'Rodrigo', 'Cristian', 'Carlos', 'Luis', 'Andrés',
  'Juan', 'Mateo', 'Emiliano', 'Martín', 'Leandro', 'Pablo', 'Darío', 'Ezequiel',
];

const LAST_NAMES_LATAM = [
  'Álvarez', 'Martínez', 'Fernández', 'González', 'Rodríguez', 'Gómez', 'Díaz', 'López',
  'Pérez', 'Sánchez', 'Romero', 'Suárez', 'Torres', 'Domínguez', 'Vargas', 'Castro',
  'Mendoza', 'Acosta', 'Benítez', 'Rojas', 'Medina', 'Morales', 'Herrera', 'Giménez',
  'Silva', 'Ramírez', 'Flores', 'Paredes', 'Cabrera', 'Cardozo', 'Quintero', 'Salazar',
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

const NATIONAL_TEAMS_CATALOG: Array<{
  id: string;
  name: string;
  shortName: string;
  countryCode: string;
  primaryColor: string;
  secondaryColor: string;
  reputation: number;
  stadiumName: string;
  stadiumCapacity: number;
}> = [
  { id: 'sel-br', name: 'Seleção Brasileira', shortName: 'BRA', countryCode: 'BR', primaryColor: '#EAB308', secondaryColor: '#15803D', reputation: 94, stadiumName: 'Maracanã', stadiumCapacity: 78838 },
  { id: 'sel-ar', name: 'Seleção Argentina', shortName: 'ARG', countryCode: 'AR', primaryColor: '#38BDF8', secondaryColor: '#FFFFFF', reputation: 94, stadiumName: 'Mâs Monumental', stadiumCapacity: 84567 },
  { id: 'sel-uy', name: 'Seleção Uruguaia', shortName: 'URU', countryCode: 'UY', primaryColor: '#0284C7', secondaryColor: '#111111', reputation: 87, stadiumName: 'Centenario', stadiumCapacity: 60235 },
  { id: 'sel-co', name: 'Seleção Colombiana', shortName: 'COL', countryCode: 'CO', primaryColor: '#FACC15', secondaryColor: '#1D4ED8', reputation: 86, stadiumName: 'Metropolitano', stadiumCapacity: 46692 },
  { id: 'sel-ec', name: 'Seleção Equatoriana', shortName: 'EQU', countryCode: 'EC', primaryColor: '#EAB308', secondaryColor: '#1E3A8A', reputation: 82, stadiumName: 'Casa Blanca', stadiumCapacity: 41575 },
  { id: 'sel-cl', name: 'Seleção Chilena', shortName: 'CHI', countryCode: 'CL', primaryColor: '#DC2626', secondaryColor: '#1D4ED8', reputation: 80, stadiumName: 'Nacional de Chile', stadiumCapacity: 48665 },
  { id: 'sel-py', name: 'Seleção Paraguaia', shortName: 'PAR', countryCode: 'PY', primaryColor: '#DC2626', secondaryColor: '#FFFFFF', reputation: 79, stadiumName: 'Defensores del Chaco', stadiumCapacity: 42354 },
  { id: 'sel-pe', name: 'Seleção Peruana', shortName: 'PER', countryCode: 'PE', primaryColor: '#FFFFFF', secondaryColor: '#DC2626', reputation: 77, stadiumName: 'Nacional de Lima', stadiumCapacity: 43086 },
];

function computeSalaryAndMarketValue(
  strength: number,
  age: number,
): { salary: number; marketValue: number } {
  const factor = Math.pow(Math.max(1, strength - 30) / 10, 2.55);
  const ageMultiplier = age <= 23 ? 1.25 : age <= 28 ? 1.1 : age <= 32 ? 0.85 : 0.55;
  const marketValue = Math.round((factor * 195_000 * ageMultiplier) / 10_000) * 10_000;
  const salary = Math.max(4_000, Math.round((factor * 2_400) / 500) * 500);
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

function pickUniqueName(
  country: string,
  rng: Rng,
  usedNames: Set<string>,
  fallbackIdx: number,
): string {
  const firsts = country === 'BR' ? FIRST_NAMES_BR : FIRST_NAMES_LATAM;
  const lasts = country === 'BR' ? LAST_NAMES_BR : LAST_NAMES_LATAM;
  for (let attempt = 0; attempt < 25; attempt++) {
    const candidate = `${rng.pick(firsts)} ${rng.pick(lasts)}`;
    if (!usedNames.has(candidate)) {
      usedNames.add(candidate);
      return candidate;
    }
  }
  return `${rng.pick(firsts)} ${rng.pick(lasts)} ${fallbackIdx + 1}`;
}

function generateSquadForClub(
  entry: {
    id: string;
    country: string;
    reputation: number;
    division?: DivisionId;
    players?: PackClubEntry['players'];
  },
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
        nationality: p.nationality ?? entry.country,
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

  const [minBase, maxBase] = entry.division
    ? DIVISION_BASE_STRENGTH[entry.division]
    : [63, 81];
  const repBias = Math.round(((entry.reputation - 60) / 40) * 6);

  return templatePositions.map((position, idx) => {
    const fullName = pickUniqueName(entry.country, rng, usedNames, idx);
    const depthTier = idx % 3 === 0 ? 3 : idx % 3 === 1 ? 0 : -4;
    const rawStr = rng.int(minBase, maxBase) + repBias + depthTier;
    const strength = Math.max(40, Math.min(93, rawStr));
    const age = rng.int(18, 34);
    const { salary, marketValue } = computeSalaryAndMarketValue(strength, age);

    return {
      id: `${entry.id}-p-${idx + 1}`,
      name: fullName,
      clubId: entry.id,
      nationality: entry.country,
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
    const name = pickUniqueName('BR', rng, usedNames, i);

    list.push({
      id: `free-p-${i + 1}`,
      name,
      clubId: null,
      nationality: 'BR',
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

function ensureMinimumNationalPool(
  countryCode: string,
  reputation: number,
  players: Record<string, Player>,
  rng: Rng,
  usedNames: Set<string>,
): void {
  const requiredPositions: Position[] = [
    'GOL', 'GOL', 'GOL',
    'LAT', 'LAT', 'LAT', 'LAT',
    'ZAG', 'ZAG', 'ZAG', 'ZAG',
    'MEI', 'MEI', 'MEI', 'MEI', 'MEI', 'MEI',
    'ATA', 'ATA', 'ATA', 'ATA', 'ATA', 'ATA',
  ];
  const existing = Object.values(players).filter(
    (p) => (p.nationality || 'BR') === countryCode,
  );
  if (existing.length >= 23) return;

  const missingCount = 23 - existing.length;
  for (let i = 0; i < missingCount; i++) {
    const pos = requiredPositions[(existing.length + i) % requiredPositions.length]!;
    const strength = Math.max(62, Math.min(86, reputation - 8 + rng.int(-4, 6)));
    const age = rng.int(21, 31);
    const { salary, marketValue } = computeSalaryAndMarketValue(strength, age);
    const name = pickUniqueName(countryCode, rng, usedNames, i + 100);
    const player: Player = {
      id: `nat-pool-${countryCode.toLowerCase()}-${existing.length + i + 1}`,
      name,
      clubId: null,
      nationality: countryCode,
      position: pos,
      age,
      strength,
      traits: generateTraits(pos, strength, rng),
      energy: 100,
      morale: 78,
      salary,
      marketValue,
      yellowCards: 0,
      redCards: 0,
      suspendedMatches: 0,
      injuredMatches: 0,
      listedForSale: true,
      goalsSeason: 0,
      assistsSeason: 0,
    };
    players[player.id] = player;
  }
}

export function createWorldFromPack(
  pack: ClubPackData,
  seed = 2026,
  seasonYear = 2026,
  options?: CreateWorldOptions,
): WorldState {
  const worldMode: WorldMode = options?.worldMode === 'EUROPE' ? 'EUROPE' : 'BRAZIL';
  const primaryLeagueName =
    worldMode === 'EUROPE'
      ? options?.primaryLeagueName && EUROPEAN_LEAGUES.includes(options.primaryLeagueName as (typeof EUROPEAN_LEAGUES)[number])
        ? options.primaryLeagueName
        : 'Premier League'
      : 'Brasileirão Série A';

  const rng = createRng(seed);
  const clubs: Record<string, Club> = {};
  const nationalTeams: Record<string, NationalTeam> = {};
  const players: Record<string, Player> = {};
  const usedNames = new Set<string>();

  for (const entry of pack.clubs) {
    const country = entry.country ?? 'BR';
    const squad = generateSquadForClub(
      { ...entry, country },
      rng,
      usedNames,
    );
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

    const isForeignInCurrentMode = worldMode === 'EUROPE';
    const club: Club = {
      id: entry.id,
      name: entry.name,
      shortName: entry.shortName,
      state: entry.state,
      country,
      isForeign: isForeignInCurrentMode,
      leagueName: `Brasileirão Série ${entry.division}`,
      division: isForeignInCurrentMode ? 'EXT' : entry.division,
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
      trainingFocus: 'EQUILIBRADO',
      captainId: null,
      penaltyTakerId: null,
      lastTicketRevenue: 0,
      lastWagesPaid: 0,
    };

    const picked = autoPickLineup(club, players);
    club.lineup = picked.lineup;
    club.bench = picked.bench;
    assignDefaultClubRoles(club, players);
    clubs[club.id] = club;
  }

  for (const fEntry of (pack.foreignClubs ?? []) as PackForeignClubEntry[]) {
    const squad = generateSquadForClub(
      {
        id: fEntry.id,
        country: fEntry.country,
        reputation: fEntry.reputation,
        players: fEntry.players,
      },
      rng,
      usedNames,
    );
    for (const player of squad) {
      players[player.id] = player;
    }

    const leagueName = fEntry.leagueName ?? 'Internacional';
    const isPlayableDomestic =
      worldMode === 'EUROPE' && leagueName === primaryLeagueName;

    const club: Club = {
      id: fEntry.id,
      name: fEntry.name,
      shortName: fEntry.shortName,
      state: fEntry.country,
      country: fEntry.country,
      isForeign: !isPlayableDomestic,
      leagueName,
      division: isPlayableDomestic ? 'A' : 'EXT',
      primaryColor: fEntry.primaryColor,
      secondaryColor: fEntry.secondaryColor,
      reputation: fEntry.reputation,
      boardConfidence: isPlayableDomestic ? 75 : 80,
      cash: fEntry.initialCash,
      reservedFunds: 0,
      stadiumName: fEntry.stadiumName,
      stadiumCapacity: fEntry.stadiumCapacity,
      ticketPrice: isPlayableDomestic ? 90 : 65,
      lineup: [],
      bench: [],
      tactics: {
        formation: '4-4-2',
        style: 'EQUILIBRADO',
        marking: 'NORMAL',
      },
      trainingFocus: 'EQUILIBRADO',
      captainId: null,
      penaltyTakerId: null,
      lastTicketRevenue: 0,
      lastWagesPaid: 0,
    };

    const picked = autoPickLineup(club, players);
    club.lineup = picked.lineup;
    club.bench = picked.bench;
    assignDefaultClubRoles(club, players);
    clubs[club.id] = club;
  }

  for (const fa of generateFreeAgents(rng, usedNames, 30)) {
    players[fa.id] = fa;
  }

  // Create South American National Teams
  for (const nt of NATIONAL_TEAMS_CATALOG) {
    ensureMinimumNationalPool(nt.countryCode, nt.reputation, players, rng, usedNames);
    const team: NationalTeam = {
      id: nt.id,
      name: nt.name,
      shortName: nt.shortName,
      countryCode: nt.countryCode,
      primaryColor: nt.primaryColor,
      secondaryColor: nt.secondaryColor,
      reputation: nt.reputation,
      stadiumName: nt.stadiumName,
      stadiumCapacity: nt.stadiumCapacity,
      ticketPrice: 120,
      squadPlayerIds: [],
      lineup: [],
      bench: [],
      tactics: {
        formation: '4-3-3',
        style: 'EQUILIBRADO',
        marking: 'NORMAL',
      },
      managerId: null,
    };
    autoCallUpNationalTeam(team, players);
    nationalTeams[team.id] = team;
  }

  const world: WorldState = {
    seasonYear,
    worldMode,
    primaryLeagueName,
    currentRound: 1,
    totalRounds: 1,
    seasonEnded: false,
    seed,
    clubs,
    nationalTeams,
    players,
    competitions: {},
    fixtures: {},
    roundFixtureIds: {},
    roundLabels: {},
    cupNextStageSeeded: {},
    offers: {},
    jobOffers: {},
    news: [
      {
        id: `news-init-${seasonYear}`,
        round: 1,
        seasonYear,
        category: 'SEASON',
        title: `Temporada ${seasonYear} pronta para começar!`,
        body:
          worldMode === 'EUROPE'
            ? `${primaryLeagueName}, Copa Nacional, UEFA Champions League e UEFA Europa League definidos!`
            : 'Estaduais, Brasileirão Séries A/B/C/D, Copa do Brasil, Libertadores, Sul-Americana e Copa América definidos!',
      },
    ],
    championsHistory: [],
  };

  buildSeasonSchedule(world, rng);
  ensureWorldManagementInitialized(world, rng);
  return world;
}
