import type {
  Club,
  DivisionId,
  MatchLiveState,
  Player,
  Position,
  SponsorOffer,
  SponsorTier,
  Trait,
  WorldState,
  YouthProspect,
} from '@footbras/shared';
import { getClubPlayers } from './lineup.js';
import type { Rng } from './rng.js';
import { getAvailableCash } from './transfers.js';

export const MAX_STADIUM_CAPACITY = 100_000;
export const MAX_STADIUM_LEVEL = 5;
export const MAX_YOUTH_LEVEL = 5;
export const MAX_YOUTH_SQUAD = 8;
export const YOUTH_SCOUT_COOLDOWN = 4;
export const MAX_YOUTH_SCOUTS_PER_SEASON = 2;
const MAX_PRO_SQUAD_SIZE = 32;

const YOUTH_FIRST_NAMES = [
  'Kauã', 'Enzo', 'Breno', 'Vitor', 'Luan', 'Matheus', 'Gabriel', 'Pedro',
  'Lucas', 'Caio', 'Davi', 'Rafael', 'Arthur', 'Heitor', 'Rayan', 'Estêvão',
  'Endrick', 'Yuri', 'Murilo', 'João', 'Ryan', 'Igor', 'Thiago', 'Samuel',
  'Bernardo', 'Lorenzo', 'Felipe', 'Gustavo', 'Guilherme', 'Henrique', 'Danilo', 'Erick',
];

const YOUTH_LAST_NAMES = [
  'Silva', 'Santos', 'Oliveira', 'Souza', 'Lima', 'Pereira', 'Costa', 'Almeida',
  'Ferreira', 'Rodrigues', 'Nascimento', 'Araújo', 'Ribeiro', 'Carvalho', 'Gomes', 'Martins',
  'Rocha', 'Barbosa', 'Cardoso', 'Mendes', 'Teixeira', 'Moreira', 'Vieira', 'Dias',
  'Monteiro', 'Castro', 'Campos', 'Moura', 'Machado', 'Freitas', 'Ramos', 'Lopes',
];

const POSITION_TRAITS: Record<Position, Trait[]> = {
  GOL: ['DEFESA', 'PASSE', 'ESTRELA'],
  LAT: ['VELOCIDADE', 'DESARME', 'PASSE', 'DRIBLE'],
  ZAG: ['DESARME', 'CABECEIO', 'PASSE', 'VELOCIDADE'],
  MEI: ['ARMACAO', 'PASSE', 'FINALIZACAO', 'DRIBLE', 'DESARME', 'VELOCIDADE', 'ESTRELA'],
  ATA: ['FINALIZACAO', 'VELOCIDADE', 'CABECEIO', 'DRIBLE', 'ESTRELA'],
};

const SPONSOR_CATALOG: Array<{
  name: string;
  tier: SponsorTier;
  minReputation: number;
  basePerRound: number;
  baseSigning: number;
  baseWinBonus: number;
  durations: number[];
}> = [
  { name: 'SuperMercados União', tier: 'REGIONAL', minReputation: 30, basePerRound: 55_000, baseSigning: 220_000, baseWinBonus: 18_000, durations: [18, 25] },
  { name: 'Viação Atlântica', tier: 'REGIONAL', minReputation: 35, basePerRound: 70_000, baseSigning: 300_000, baseWinBonus: 22_000, durations: [20, 30] },
  { name: 'RefriGás Brasil', tier: 'REGIONAL', minReputation: 42, basePerRound: 95_000, baseSigning: 420_000, baseWinBonus: 30_000, durations: [18, 28] },
  { name: 'Telecom Sul', tier: 'NACIONAL', minReputation: 50, basePerRound: 145_000, baseSigning: 750_000, baseWinBonus: 45_000, durations: [20, 30] },
  { name: 'Energia Solar BR', tier: 'NACIONAL', minReputation: 58, basePerRound: 210_000, baseSigning: 1_100_000, baseWinBonus: 65_000, durations: [22, 35] },
  { name: 'MegaSeguros Nacional', tier: 'NACIONAL', minReputation: 64, basePerRound: 270_000, baseSigning: 1_450_000, baseWinBonus: 85_000, durations: [25, 38] },
  { name: 'Banco Auriverde', tier: 'MASTER', minReputation: 70, basePerRound: 390_000, baseSigning: 2_300_000, baseWinBonus: 120_000, durations: [25, 38] },
  { name: 'BrasilBet Master', tier: 'MASTER', minReputation: 74, basePerRound: 480_000, baseSigning: 3_100_000, baseWinBonus: 150_000, durations: [22, 35] },
  { name: 'AeroBrasil Linhas Aéreas', tier: 'MASTER', minReputation: 78, basePerRound: 560_000, baseSigning: 3_600_000, baseWinBonus: 180_000, durations: [25, 40] },
  { name: 'GlobalPay World', tier: 'INTERNACIONAL', minReputation: 82, basePerRound: 720_000, baseSigning: 5_000_000, baseWinBonus: 230_000, durations: [28, 45] },
  { name: 'TechNova Cloud', tier: 'INTERNACIONAL', minReputation: 86, basePerRound: 880_000, baseSigning: 6_500_000, baseWinBonus: 280_000, durations: [30, 50] },
];

export const STADIUM_LEVEL_INFO: Record<
  number,
  { name: string; upgradeCost: number; rounds: number; occupancyBonus: number; idealPriceBonus: number }
> = {
  1: { name: 'Padrão', upgradeCost: 0, rounds: 0, occupancyBonus: 0, idealPriceBonus: 0 },
  2: { name: 'Iluminação LED & Gramado', upgradeCost: 3_500_000, rounds: 3, occupancyBonus: 0.04, idealPriceBonus: 10 },
  3: { name: 'Cadeiras Numeradas & Cobertura', upgradeCost: 8_500_000, rounds: 4, occupancyBonus: 0.08, idealPriceBonus: 20 },
  4: { name: 'Arena Moderna & Camarotes', upgradeCost: 17_000_000, rounds: 5, occupancyBonus: 0.12, idealPriceBonus: 32 },
  5: { name: 'Arena Padrão FIFA', upgradeCost: 30_000_000, rounds: 6, occupancyBonus: 0.16, idealPriceBonus: 45 },
};

export const YOUTH_LEVEL_INFO: Record<
  number,
  { name: string; upgradeCost: number; minStrBonus: number; maxPotBonus: number }
> = {
  1: { name: 'Terrão / Escolinha', upgradeCost: 0, minStrBonus: 0, maxPotBonus: 0 },
  2: { name: 'CT Regional', upgradeCost: 2_000_000, minStrBonus: 3, maxPotBonus: 4 },
  3: { name: 'Centro de Formação Nacional', upgradeCost: 5_500_000, minStrBonus: 6, maxPotBonus: 8 },
  4: { name: 'Academia de Excelência', upgradeCost: 12_000_000, minStrBonus: 9, maxPotBonus: 12 },
  5: { name: 'Fábrica de Craques Mundial', upgradeCost: 22_000_000, minStrBonus: 13, maxPotBonus: 16 },
};

export function getStadiumExpansionQuote(
  currentCapacity: number,
  seatsToAdd: number,
): { valid: boolean; cost: number; rounds: number; targetCapacity: number; reason?: string } {
  const allowed = [5_000, 10_000, 20_000];
  if (!allowed.includes(seatsToAdd)) {
    return { valid: false, cost: 0, rounds: 0, targetCapacity: currentCapacity, reason: 'Escolha expandir em +5.000, +10.000 ou +20.000 lugares.' };
  }
  if (currentCapacity >= MAX_STADIUM_CAPACITY) {
    return { valid: false, cost: 0, rounds: 0, targetCapacity: currentCapacity, reason: 'Estádio já atingiu a capacidade máxima de 100.000 torcedores.' };
  }
  const targetCapacity = Math.min(MAX_STADIUM_CAPACITY, currentCapacity + seatsToAdd);
  const actualAdded = targetCapacity - currentCapacity;
  const costPerSeat = currentCapacity >= 60_000 ? 620 : currentCapacity >= 35_000 ? 520 : 420;
  const cost = Math.round((actualAdded * costPerSeat) / 50_000) * 50_000;
  const rounds = seatsToAdd <= 5_000 ? 3 : seatsToAdd <= 10_000 ? 5 : 7;
  return { valid: true, cost, rounds, targetCapacity };
}

export function getStadiumLevelQuote(currentLevel: number): {
  valid: boolean;
  nextLevel: number;
  cost: number;
  rounds: number;
  label: string;
  reason?: string;
} {
  const lvl = Math.max(1, Math.min(MAX_STADIUM_LEVEL, currentLevel || 1));
  if (lvl >= MAX_STADIUM_LEVEL) {
    return {
      valid: false,
      nextLevel: lvl,
      cost: 0,
      rounds: 0,
      label: STADIUM_LEVEL_INFO[MAX_STADIUM_LEVEL]!.name,
      reason: 'Estádio já está no nível máximo (Arena Padrão FIFA).',
    };
  }
  const next = lvl + 1;
  const info = STADIUM_LEVEL_INFO[next]!;
  return {
    valid: true,
    nextLevel: next,
    cost: info.upgradeCost,
    rounds: info.rounds,
    label: info.name,
  };
}

export function estimateHomeAttendance(
  club: Pick<Club, 'reputation' | 'stadiumCapacity' | 'stadiumLevel' | 'ticketPrice'>,
  overrideTicketPrice?: number,
): { occupancyPct: number; attendance: number; revenue: number } {
  const price = overrideTicketPrice ?? club.ticketPrice;
  const lvl = Math.max(1, Math.min(MAX_STADIUM_LEVEL, club.stadiumLevel ?? 1));
  const lvlInfo = STADIUM_LEVEL_INFO[lvl] ?? STADIUM_LEVEL_INFO[1]!;
  const idealPrice = 55 + lvlInfo.idealPriceBonus;
  const pricePenalty = Math.max(-0.28, Math.min(0.16, (idealPrice - price) * 0.0028));
  const occupancyBase =
    0.42 + (club.reputation / 100) * 0.40 + lvlInfo.occupancyBonus + pricePenalty;
  const occupancy = Math.min(0.98, Math.max(0.15, occupancyBase));
  const attendance = Math.round(club.stadiumCapacity * occupancy);
  return {
    occupancyPct: Math.round(occupancy * 100),
    attendance,
    revenue: attendance * price,
  };
}

export function startStadiumUpgrade(
  world: WorldState,
  clubId: string,
  upgradeType: 'CAPACITY' | 'LEVEL',
  seatsToAdd = 5_000,
): { ok: true; description: string; cost: number } | { ok: false; reason: string } {
  const club = world.clubs[clubId];
  if (!club) return { ok: false, reason: 'Clube não encontrado.' };
  if (club.stadiumUpgrade) {
    return {
      ok: false,
      reason: `Já existe uma obra em andamento (${club.stadiumUpgrade.description} — faltam ${club.stadiumUpgrade.roundsRemaining} rodadas).`,
    };
  }

  if (upgradeType === 'CAPACITY') {
    const quote = getStadiumExpansionQuote(club.stadiumCapacity, seatsToAdd);
    if (!quote.valid) {
      return { ok: false, reason: quote.reason ?? 'Expansão inválida.' };
    }
    if (getAvailableCash(club) < quote.cost) {
      return {
        ok: false,
        reason: `Saldo livre insuficiente. Necessário R$ ${(quote.cost / 1_000_000).toFixed(2)}M.`,
      };
    }
    club.cash -= quote.cost;
    const desc = `Ampliação para ${quote.targetCapacity.toLocaleString('pt-BR')} lugares`;
    club.stadiumUpgrade = {
      type: 'CAPACITY',
      targetValue: quote.targetCapacity,
      roundsRemaining: quote.rounds,
      totalRounds: quote.rounds,
      cost: quote.cost,
      description: desc,
    };
    world.news.unshift({
      id: `news-stad-start-${club.id}-${world.seasonYear}-r${world.currentRound}`,
      round: world.currentRound,
      seasonYear: world.seasonYear,
      category: 'BOARD',
      title: `${club.name} inicia obras no ${club.stadiumName}`,
      body: `A diretoria aprovou ${desc.toLowerCase()} (conclusão em ${quote.rounds} rodadas).`,
      relatedClubIds: [club.id],
    });
    return { ok: true, description: desc, cost: quote.cost };
  }

  const currentLvl = club.stadiumLevel ?? 1;
  const quote = getStadiumLevelQuote(currentLvl);
  if (!quote.valid) {
    return { ok: false, reason: quote.reason ?? 'Nível máximo atingido.' };
  }
  if (getAvailableCash(club) < quote.cost) {
    return {
      ok: false,
      reason: `Saldo livre insuficiente. Necessário R$ ${(quote.cost / 1_000_000).toFixed(2)}M.`,
    };
  }
  club.cash -= quote.cost;
  const desc = `Reforma Nível ${quote.nextLevel}: ${quote.label}`;
  club.stadiumUpgrade = {
    type: 'LEVEL',
    targetValue: quote.nextLevel,
    roundsRemaining: quote.rounds,
    totalRounds: quote.rounds,
    cost: quote.cost,
    description: desc,
  };
  world.news.unshift({
    id: `news-stad-lvl-start-${club.id}-${world.seasonYear}-r${world.currentRound}`,
    round: world.currentRound,
    seasonYear: world.seasonYear,
    category: 'BOARD',
    title: `${club.name} inicia reforma estrutural no estádio`,
    body: `${club.stadiumName} receberá upgrade para "${quote.label}" em ${quote.rounds} rodadas.`,
    relatedClubIds: [club.id],
  });
  return { ok: true, description: desc, cost: quote.cost };
}

export function advanceStadiumUpgrades(world: WorldState): void {
  for (const club of Object.values(world.clubs)) {
    if (!club.stadiumUpgrade) continue;
    club.stadiumUpgrade.roundsRemaining -= 1;
    if (club.stadiumUpgrade.roundsRemaining <= 0) {
      const done = club.stadiumUpgrade;
      if (done.type === 'CAPACITY') {
        club.stadiumCapacity = Math.min(MAX_STADIUM_CAPACITY, done.targetValue);
      } else {
        club.stadiumLevel = Math.min(MAX_STADIUM_LEVEL, done.targetValue);
      }
      club.stadiumUpgrade = null;
      world.news.unshift({
        id: `news-stad-done-${club.id}-${world.seasonYear}-r${world.currentRound}`,
        round: world.currentRound,
        seasonYear: world.seasonYear,
        category: 'BOARD',
        title: `Obra concluída no ${club.stadiumName}!`,
        body: `${club.name} inaugurou: ${done.description}.`,
        relatedClubIds: [club.id],
      });
    }
  }
}

const DIVISION_SPONSOR_MULT: Record<DivisionId, number> = {
  A: 1.15,
  B: 0.72,
  C: 0.45,
  D: 0.28,
};

export function generateSponsorOffersForClub(
  club: Club,
  world: WorldState,
  rng: Rng,
): SponsorOffer[] {
  if (club.isForeign) return [];
  const divMult =
    club.division === 'EXT' ? 1.0 : DIVISION_SPONSOR_MULT[club.division];
  const repMult = 0.75 + (club.reputation / 100) * 0.55;

  const eligible = SPONSOR_CATALOG.filter((s) => club.reputation >= s.minReputation - 6);
  const pool = eligible.length >= 3 ? eligible : SPONSOR_CATALOG.slice(0, 4);
  const shuffled = [...pool];
  // Sort so top-tier relevant offers appear preferentially, then pick 4 distinct
  shuffled.sort((a, b) => Math.abs(a.minReputation - club.reputation) - Math.abs(b.minReputation - club.reputation));
  const candidates = shuffled.slice(0, Math.min(6, shuffled.length));

  const picked: typeof candidates = [];
  while (picked.length < 4 && candidates.length > 0) {
    const idx = rng.int(0, candidates.length - 1);
    picked.push(candidates.splice(idx, 1)[0]!);
  }

  // 4 balanced strategic profiles so there is always a real trade-off (no single "strictly better" offer)
  const PROFILES: Array<{
    tag: string;
    perRoundMult: number;
    signingMult: number;
    winBonusMult: number;
    durationRange: [number, number];
  }> = [
    // 1. Estável: maior receita fixa por rodada, luvas baixas, bônus de vitória menor
    { tag: 'Estável', perRoundMult: 1.28, signingMult: 0.55, winBonusMult: 0.55, durationRange: [22, 28] },
    // 2. Luvas Altas: muito dinheiro imediato, mas fixo por rodada menor e contrato longo
    { tag: 'Luvas Altas', perRoundMult: 0.72, signingMult: 1.85, winBonusMult: 0.7, durationRange: [32, 40] },
    // 3. Meta de Vitórias: fixo baixo, mas bônus por vitória altíssimo (alto risco/retorno)
    { tag: 'Por Vitórias', perRoundMult: 0.68, signingMult: 0.85, winBonusMult: 2.35, durationRange: [18, 24] },
    // 4. Curto Prazo: contrato bem curto e flexível, valores equilibrados
    { tag: 'Curto Prazo', perRoundMult: 0.94, signingMult: 0.8, winBonusMult: 1.0, durationRange: [12, 16] },
  ];

  // Use a unified tier anchor based on club reputation so all 4 offers compete on trade-offs
  const anchor = picked[0]!;
  const baseScale = divMult * repMult;

  return picked.map((tpl, i) => {
    const profile = PROFILES[i % PROFILES.length]!;
    const variance = 0.96 + rng.next() * 0.08;
    const scale = baseScale * variance;
    const duration = rng.int(profile.durationRange[0], profile.durationRange[1]);
    const round5k = (n: number) => Math.max(10_000, Math.round(n / 5_000) * 5_000);
    return {
      id: `spon-${club.id}-${world.seasonYear}-r${world.currentRound}-${i + 1}-${rng.int(100, 999)}`,
      name: `${tpl.name} (${profile.tag})`,
      tier: anchor.tier,
      perRoundRevenue: round5k(anchor.basePerRound * scale * profile.perRoundMult),
      signingBonus: round5k(anchor.baseSigning * scale * profile.signingMult),
      winBonus: Math.max(5_000, Math.round((anchor.baseWinBonus * scale * profile.winBonusMult) / 5_000) * 5_000),
      durationRounds: duration,
      minReputation: anchor.minReputation,
    };
  });
}

export function signSponsorOffer(
  world: WorldState,
  clubId: string,
  sponsorOfferId: string,
): { ok: true; sponsorName: string; signingBonus: number } | { ok: false; reason: string } {
  const club = world.clubs[clubId];
  if (!club) return { ok: false, reason: 'Clube não encontrado.' };
  if (club.sponsor) {
    return {
      ok: false,
      reason: `Você já tem contrato ativo com ${club.sponsor.name}. Rescinda antes de assinar outro.`,
    };
  }
  const offers = club.availableSponsors ?? [];
  const offer = offers.find((o) => o.id === sponsorOfferId);
  if (!offer) {
    return { ok: false, reason: 'Proposta de patrocínio não encontrada ou expirada.' };
  }

  club.sponsor = {
    id: offer.id,
    name: offer.name,
    tier: offer.tier,
    perRoundRevenue: offer.perRoundRevenue,
    signingBonus: offer.signingBonus,
    winBonus: offer.winBonus,
    roundsRemaining: offer.durationRounds,
    totalRounds: offer.durationRounds,
  };
  club.cash += offer.signingBonus;
  club.availableSponsors = [];

  world.news.unshift({
    id: `news-spon-sign-${club.id}-${world.seasonYear}-r${world.currentRound}`,
    round: world.currentRound,
    seasonYear: world.seasonYear,
    category: 'BOARD',
    title: `${club.name} fecha patrocínio master com ${offer.name}!`,
    body: `Luvas de R$ ${(offer.signingBonus / 1_000_000).toFixed(2)}M + R$ ${(offer.perRoundRevenue / 1_000).toFixed(0)} mil/rodada por ${offer.durationRounds} rodadas.`,
    relatedClubIds: [club.id],
  });

  return { ok: true, sponsorName: offer.name, signingBonus: offer.signingBonus };
}

export function cancelActiveSponsor(
  world: WorldState,
  clubId: string,
  rng: Rng,
): { ok: true; penalty: number } | { ok: false; reason: string } {
  const club = world.clubs[clubId];
  if (!club) return { ok: false, reason: 'Clube não encontrado.' };
  if (!club.sponsor) {
    return { ok: false, reason: 'Seu clube não possui patrocínio ativo.' };
  }
  const penalty = Math.round(club.sponsor.perRoundRevenue * 2);
  if (getAvailableCash(club) < penalty) {
    return {
      ok: false,
      reason: `Saldo insuficiente para pagar a multa rescisória de R$ ${(penalty / 1_000).toFixed(0)} mil.`,
    };
  }
  const oldName = club.sponsor.name;
  club.cash -= penalty;
  club.sponsor = null;
  club.availableSponsors = generateSponsorOffersForClub(club, world, rng);
  world.news.unshift({
    id: `news-spon-cancel-${club.id}-${world.seasonYear}-r${world.currentRound}`,
    round: world.currentRound,
    seasonYear: world.seasonYear,
    category: 'BOARD',
    title: `${club.name} rescinde contrato com ${oldName}`,
    body: `O clube pagou multa de R$ ${(penalty / 1_000).toFixed(0)} mil e já recebeu novas propostas de patrocínio.`,
    relatedClubIds: [club.id],
  });
  return { ok: true, penalty };
}

export function applySponsorRoundPayouts(
  world: WorldState,
  completedMatches: MatchLiveState[],
  rng: Rng,
): void {
  const playedClubIds = new Set<string>();
  const winnerClubIds = new Set<string>();
  for (const match of completedMatches) {
    if (match.isNationalMatch) continue;
    playedClubIds.add(match.home.clubId);
    playedClubIds.add(match.away.clubId);
    if (match.homeGoals > match.awayGoals) {
      winnerClubIds.add(match.home.clubId);
    } else if (match.awayGoals > match.homeGoals) {
      winnerClubIds.add(match.away.clubId);
    }
  }

  for (const club of Object.values(world.clubs)) {
    if (club.isForeign) continue;
    if (!club.sponsor) {
      club.lastSponsorRevenue = 0;
      if (!club.availableSponsors || club.availableSponsors.length === 0) {
        club.availableSponsors = generateSponsorOffersForClub(club, world, rng);
      }
      continue;
    }

    // Only pay and consume 1 sponsor round when the club actually played a match
    if (!playedClubIds.has(club.id)) continue;

    const won = winnerClubIds.has(club.id);
    const revenue = club.sponsor.perRoundRevenue + (won ? club.sponsor.winBonus : 0);
    club.cash += revenue;
    club.lastSponsorRevenue = revenue;
    club.sponsor.roundsRemaining -= 1;

    if (club.sponsor.roundsRemaining <= 0) {
      const endedName = club.sponsor.name;
      club.sponsor = null;
      club.availableSponsors = generateSponsorOffersForClub(club, world, rng);
      world.news.unshift({
        id: `news-spon-end-${club.id}-${world.seasonYear}-r${world.currentRound}`,
        round: world.currentRound,
        seasonYear: world.seasonYear,
        category: 'BOARD',
        title: `Contrato de patrocínio do ${club.name} chegou ao fim`,
        body: `O vínculo com ${endedName} encerrou. Novas propostas estão disponíveis na aba Clube.`,
        relatedClubIds: [club.id],
      });
    }
  }
}

export function getYouthAcademyUpgradeQuote(currentLevel: number): {
  valid: boolean;
  nextLevel: number;
  cost: number;
  label: string;
  reason?: string;
} {
  const lvl = Math.max(1, Math.min(MAX_YOUTH_LEVEL, currentLevel || 1));
  if (lvl >= MAX_YOUTH_LEVEL) {
    return {
      valid: false,
      nextLevel: lvl,
      cost: 0,
      label: YOUTH_LEVEL_INFO[MAX_YOUTH_LEVEL]!.name,
      reason: 'Categorias de base já estão no nível máximo.',
    };
  }
  const next = lvl + 1;
  const info = YOUTH_LEVEL_INFO[next]!;
  return { valid: true, nextLevel: next, cost: info.upgradeCost, label: info.name };
}

export function getYouthScoutCost(currentLevel: number): number {
  const lvl = Math.max(1, Math.min(MAX_YOUTH_LEVEL, currentLevel || 1));
  return lvl * 180_000;
}

function computeYouthEconomics(strength: number, age: number): { salary: number; marketValue: number } {
  const factor = Math.pow(Math.max(1, strength - 30) / 10, 2.45);
  const marketValue = Math.max(120_000, Math.round((factor * 210_000 * 1.25) / 10_000) * 10_000);
  const salary = Math.max(3_500, Math.round((factor * 1_100) / 500) * 500);
  return { salary: age <= 17 ? Math.min(salary, 14_000) : salary, marketValue };
}

export function generateYouthProspect(
  club: Club,
  world: WorldState,
  rng: Rng,
  salt = 0,
): YouthProspect {
  const positions: Position[] = ['GOL', 'LAT', 'ZAG', 'MEI', 'ATA'];
  const pos = rng.pick(positions);
  const lvl = Math.max(1, Math.min(MAX_YOUTH_LEVEL, club.youthAcademyLevel ?? 1));
  const lvlInfo = YOUTH_LEVEL_INFO[lvl] ?? YOUTH_LEVEL_INFO[1]!;

  const age = rng.int(15, 18);
  const repBase = Math.round(42 + (club.reputation / 100) * 14);
  const rawStrength = repBase + lvlInfo.minStrBonus + rng.int(-4, 6);
  const strength = Math.max(44, Math.min(76, rawStrength));
  const potential = Math.max(
    strength + 6,
    Math.min(95, strength + rng.int(8, 17) + Math.round(lvlInfo.maxPotBonus * 0.45)),
  );

  const traitPool = POSITION_TRAITS[pos].filter(
    (t) => t !== 'ESTRELA' || potential >= 84,
  );
  const firstTrait = rng.pick(traitPool);
  const restTraits = traitPool.filter((t) => t !== firstTrait);
  const traits: Trait[] =
    restTraits.length > 0 && rng.chance(0.6)
      ? [firstTrait, rng.pick(restTraits)]
      : [firstTrait];

  const name = `${rng.pick(YOUTH_FIRST_NAMES)} ${rng.pick(YOUTH_LAST_NAMES)}`;
  const { salary, marketValue } = computeYouthEconomics(strength, age);

  return {
    id: `youth-${club.id}-${world.seasonYear}-r${world.currentRound}-${salt}-${rng.int(1000, 9999)}`,
    name,
    nationality: club.country || 'BR',
    position: pos,
    age,
    strength,
    potential,
    traits,
    salary,
    marketValue,
  };
}

export function upgradeYouthAcademy(
  world: WorldState,
  clubId: string,
  rng: Rng,
): { ok: true; newLevel: number; label: string; cost: number } | { ok: false; reason: string } {
  const club = world.clubs[clubId];
  if (!club) return { ok: false, reason: 'Clube não encontrado.' };

  const currentLvl = club.youthAcademyLevel ?? 1;
  const quote = getYouthAcademyUpgradeQuote(currentLvl);
  if (!quote.valid) {
    return { ok: false, reason: quote.reason ?? 'Nível máximo atingido.' };
  }
  if (getAvailableCash(club) < quote.cost) {
    return {
      ok: false,
      reason: `Saldo livre insuficiente. Necessário R$ ${(quote.cost / 1_000_000).toFixed(2)}M.`,
    };
  }

  club.cash -= quote.cost;
  club.youthAcademyLevel = quote.nextLevel;
  club.youthSquad = club.youthSquad ?? [];
  if (club.youthSquad.length < MAX_YOUTH_SQUAD) {
    club.youthSquad.push(generateYouthProspect(club, world, rng, 1));
  }

  world.news.unshift({
    id: `news-youth-up-${club.id}-${world.seasonYear}-r${world.currentRound}`,
    round: world.currentRound,
    seasonYear: world.seasonYear,
    category: 'BOARD',
    title: `${club.name} investe nas categorias de base!`,
    body: `Estrutura elevada para Nível ${quote.nextLevel} (${quote.label}), revelando promessas mais fortes.`,
    relatedClubIds: [club.id],
  });

  return { ok: true, newLevel: quote.nextLevel, label: quote.label, cost: quote.cost };
}

export function scoutYouthProspects(
  world: WorldState,
  clubId: string,
  rng: Rng,
): { ok: true; added: YouthProspect[]; cost: number } | { ok: false; reason: string } {
  const club = world.clubs[clubId];
  if (!club) return { ok: false, reason: 'Clube não encontrado.' };

  club.youthSquad = club.youthSquad ?? [];
  if ((club.youthScoutsUsedSeason ?? 0) >= MAX_YOUTH_SCOUTS_PER_SEASON) {
    return {
      ok: false,
      reason: `Limite de ${MAX_YOUTH_SCOUTS_PER_SEASON} peneiras por temporada atingido. Novas peneiras abrem na próxima temporada.`,
    };
  }
  if (club.youthSquad.length >= MAX_YOUTH_SQUAD) {
    return {
      ok: false,
      reason: `A base já está lotada (${MAX_YOUTH_SQUAD}/${MAX_YOUTH_SQUAD}). Promova ou dispense jovens antes de fazer nova peneira.`,
    };
  }

  const lastScout = club.lastYouthScoutRound ?? -99;
  const roundsSince = world.currentRound - lastScout;
  if (roundsSince >= 0 && roundsSince < YOUTH_SCOUT_COOLDOWN) {
    const wait = YOUTH_SCOUT_COOLDOWN - roundsSince;
    return {
      ok: false,
      reason: `Nova peneira disponível em ${wait} rodada(s).`,
    };
  }

  const cost = getYouthScoutCost(club.youthAcademyLevel ?? 1);
  if (getAvailableCash(club) < cost) {
    return {
      ok: false,
      reason: `Saldo insuficiente para realizar a peneira (R$ ${(cost / 1_000).toFixed(0)} mil).`,
    };
  }

  club.cash -= cost;
  club.lastYouthScoutRound = world.currentRound;
  club.youthScoutsUsedSeason = (club.youthScoutsUsedSeason ?? 0) + 1;
  const slots = Math.min(2, MAX_YOUTH_SQUAD - club.youthSquad.length);
  const added: YouthProspect[] = [];
  for (let i = 0; i < slots; i++) {
    const p = generateYouthProspect(club, world, rng, i + 1);
    club.youthSquad.push(p);
    added.push(p);
  }

  return { ok: true, added, cost };
}

export function promoteYouthProspect(
  world: WorldState,
  clubId: string,
  prospectId: string,
): { ok: true; player: Player } | { ok: false; reason: string } {
  const club = world.clubs[clubId];
  if (!club) return { ok: false, reason: 'Clube não encontrado.' };
  const squad = club.youthSquad ?? [];
  const idx = squad.findIndex((p) => p.id === prospectId);
  if (idx === -1) {
    return { ok: false, reason: 'Jovem não encontrado nas categorias de base.' };
  }
  if (getClubPlayers(club.id, world.players).length >= MAX_PRO_SQUAD_SIZE) {
    return {
      ok: false,
      reason: `Elenco profissional lotado (${MAX_PRO_SQUAD_SIZE} jogadores). Venda ou empreste alguém antes de promover.`,
    };
  }

  const prospect = squad.splice(idx, 1)[0]!;
  const player: Player = {
    id: prospect.id,
    name: prospect.name,
    clubId: club.id,
    nationality: prospect.nationality,
    position: prospect.position,
    age: prospect.age,
    strength: prospect.strength,
    traits: [...prospect.traits],
    energy: 100,
    morale: 85,
    salary: prospect.salary,
    marketValue: prospect.marketValue,
    yellowCards: 0,
    redCards: 0,
    suspendedMatches: 0,
    injuredMatches: 0,
    listedForSale: false,
    goalsSeason: 0,
    assistsSeason: 0,
    isYouthAcademy: true,
    loan: null,
  };
  world.players[player.id] = player;

  world.news.unshift({
    id: `news-youth-prom-${player.id}`,
    round: world.currentRound,
    seasonYear: world.seasonYear,
    category: 'BOARD',
    title: `Joia da base promovida no ${club.name}!`,
    body: `${player.name} (${player.position}, ${player.age} anos, Força ${player.strength}) subiu para o elenco profissional.`,
    relatedClubIds: [club.id],
  });

  return { ok: true, player };
}

export function releaseYouthProspect(
  world: WorldState,
  clubId: string,
  prospectId: string,
): { ok: true } | { ok: false; reason: string } {
  const club = world.clubs[clubId];
  if (!club) return { ok: false, reason: 'Clube não encontrado.' };
  const squad = club.youthSquad ?? [];
  const idx = squad.findIndex((p) => p.id === prospectId);
  if (idx === -1) {
    return { ok: false, reason: 'Jovem não encontrado na base.' };
  }
  squad.splice(idx, 1);
  return { ok: true };
}

export function initializeClubManagement(
  club: Club,
  world: WorldState,
  rng: Rng,
): void {
  if (club.isForeign) return;
  if (!club.stadiumLevel) {
    club.stadiumLevel =
      club.division === 'A' ? 2 : club.division === 'B' ? 1 : 1;
  }
  if (club.stadiumUpgrade === undefined) {
    club.stadiumUpgrade = null;
  }
  if (!club.youthAcademyLevel) {
    club.youthAcademyLevel = club.reputation >= 82 ? 2 : 1;
  }
  if (!club.youthSquad) {
    const initialCount = 4;
    club.youthSquad = [];
    for (let i = 0; i < initialCount; i++) {
      club.youthSquad.push(generateYouthProspect(club, world, rng, i + 1));
    }
  }
  if (!club.sponsor && (!club.availableSponsors || club.availableSponsors.length === 0)) {
    club.availableSponsors = generateSponsorOffersForClub(club, world, rng);
  }
}

export function ensureWorldManagementInitialized(
  world: WorldState,
  rng: Rng,
): void {
  for (const club of Object.values(world.clubs)) {
    if (!club.isForeign) {
      initializeClubManagement(club, world, rng);
    }
  }
}

export function evolveYouthAcademiesEndOfSeason(
  world: WorldState,
  rng: Rng,
): void {
  for (const club of Object.values(world.clubs)) {
    if (club.isForeign) continue;
    club.lastYouthScoutRound = -99;
    club.youthScoutsUsedSeason = 0;
    const lvl = club.youthAcademyLevel ?? 1;
    const current = club.youthSquad ?? [];
    const kept: YouthProspect[] = [];

    for (const p of current) {
      p.age += 1;
      if (p.age > 20) {
        // Aged out of youth academy
        continue;
      }
      const maxGain = lvl >= 4 ? 4 : lvl >= 2 ? 3 : 2;
      const gain = rng.int(1, maxGain);
      p.strength = Math.min(p.potential, p.strength + gain);
      const econ = computeYouthEconomics(p.strength, p.age);
      p.salary = econ.salary;
      p.marketValue = econ.marketValue;
      kept.push(p);
    }

    // Add 1-2 fresh young prospects every new season
    const toAdd = Math.min(2, MAX_YOUTH_SQUAD - kept.length);
    for (let i = 0; i < toAdd; i++) {
      kept.push(generateYouthProspect(club, world, rng, i + 10));
    }
    club.youthSquad = kept;

    if (!club.sponsor) {
      club.availableSponsors = generateSponsorOffersForClub(club, world, rng);
    }
  }
}
