import type {
  Club,
  ClubLeagueTier,
  Manager,
  OfferTargetType,
  OfferType,
  Player,
  TransferOffer,
  WorldState,
} from '@footbras/shared';
import { getClubPlayers } from './lineup.js';
import type { Rng } from './rng.js';

const MAX_SQUAD_SIZE = 32;
const MIN_SQUAD_SIZE = 15;

const DIVISION_RANK: Record<ClubLeagueTier, number> = {
  A: 4,
  EXT: 3,
  B: 3,
  C: 2,
  D: 1,
};

export function getAvailableCash(club: Club): number {
  return Math.max(0, club.cash - club.reservedFunds);
}

function getHumanManagerByClubId(
  managers: Record<string, Manager>,
  clubId: string | null,
): Manager | undefined {
  if (!clubId) return undefined;
  return Object.values(managers).find((m) => m.clubId === clubId && !m.aiTakeover);
}

export function submitTransferOffer(
  world: WorldState,
  managers: Record<string, Manager>,
  params: {
    fromClubId: string;
    playerId: string;
    amount: number;
    offeredSalary: number;
    offerType?: OfferType;
    loanRounds?: number;
    wageSharePct?: number;
    swapPlayerIds?: string[];
  },
):
  | {
      ok: true;
      offer: TransferOffer;
      unreadyManagerIds: string[];
    }
  | { ok: false; reason: string } {
  const buyer = world.clubs[params.fromClubId];
  const player = world.players[params.playerId];
  if (!buyer || !player) {
    return { ok: false, reason: 'Clube ou jogador não encontrado.' };
  }
  if (player.clubId === buyer.id) {
    return { ok: false, reason: 'Esse jogador já faz parte do seu elenco.' };
  }
  if (player.loan) {
    return {
      ok: false,
      reason: 'Este jogador está emprestado no momento e não pode ser negociado.',
    };
  }

  const offerType: OfferType = params.offerType ?? 'BUY';
  if (offerType === 'LOAN' && player.clubId === null) {
    return {
      ok: false,
      reason: 'Jogadores sem clube devem ser contratados em definitivo (sem taxa).',
    };
  }

  const swapPlayerIds =
    offerType === 'BUY' && player.clubId !== null
      ? Array.from(new Set(params.swapPlayerIds ?? [])).slice(0, 2)
      : [];

  const squadCount = getClubPlayers(buyer.id, world.players).length;
  if (squadCount - swapPlayerIds.length + 1 > MAX_SQUAD_SIZE) {
    return {
      ok: false,
      reason: `Limite máximo de ${MAX_SQUAD_SIZE} jogadores no elenco atingido.`,
    };
  }
  if (swapPlayerIds.length > 0 && squadCount - swapPlayerIds.length + 1 < MIN_SQUAD_SIZE) {
    return {
      ok: false,
      reason: `Você precisa manter pelo menos ${MIN_SQUAD_SIZE} jogadores no elenco após a troca.`,
    };
  }

  for (const sid of swapPlayerIds) {
    const sp = world.players[sid];
    if (!sp || sp.clubId !== buyer.id) {
      return { ok: false, reason: 'Jogador incluído na troca não pertence ao seu elenco.' };
    }
    if (sp.loan) {
      return { ok: false, reason: `${sp.name} está emprestado e não pode ser incluído na troca.` };
    }
    const alreadyInSwap = Object.values(world.offers).some(
      (o) => o.status === 'PENDING' && o.fromClubId === buyer.id && o.swapPlayerIds?.includes(sid),
    );
    if (alreadyInSwap) {
      return { ok: false, reason: `${sp.name} já está incluído em outra proposta pendente.` };
    }
  }

  const amount = player.clubId === null ? 0 : Math.max(0, Math.round(params.amount));
  const offeredSalary =
    offerType === 'LOAN'
      ? player.salary
      : Math.max(1000, Math.round(params.offeredSalary));
  const loanRounds =
    offerType === 'LOAN'
      ? Math.max(8, Math.min(60, Math.round(params.loanRounds ?? 20)))
      : undefined;
  const wageSharePct =
    offerType === 'LOAN'
      ? Math.max(50, Math.min(100, Math.round(params.wageSharePct ?? 100)))
      : undefined;

  if (getAvailableCash(buyer) < amount) {
    return {
      ok: false,
      reason: 'Saldo disponível insuficiente (considere o valor já reservado em outras propostas).',
    };
  }

  // Prevent duplicate active offer by the same club for the same player
  const existing = Object.values(world.offers).find(
    (o) =>
      o.status === 'PENDING' &&
      o.fromClubId === buyer.id &&
      o.playerId === player.id,
  );
  if (existing) {
    return {
      ok: false,
      reason: 'Você já possui uma proposta pendente por esse jogador.',
    };
  }

  const sellerManager = getHumanManagerByClubId(managers, player.clubId);
  const targetType: OfferTargetType =
    player.clubId === null
      ? 'FREE_AGENT'
      : sellerManager
        ? 'HUMAN_CLUB'
        : 'AI_CLUB';

  buyer.reservedFunds += amount;

  const offer: TransferOffer = {
    id: `offer-${world.seasonYear}-r${world.currentRound}-${Date.now()}-${Object.keys(world.offers).length + 1}`,
    playerId: player.id,
    fromClubId: buyer.id,
    toClubId: player.clubId,
    targetType,
    offerType,
    amount,
    offeredSalary,
    loanRounds,
    wageSharePct,
    swapPlayerIds: swapPlayerIds.length > 0 ? swapPlayerIds : undefined,
    awaitingClubId: targetType === 'HUMAN_CLUB' ? player.clubId : null,
    counterCount: 0,
    status: 'PENDING',
    createdRound: world.currentRound,
  };

  world.offers[offer.id] = offer;

  // Conflict C7: if target is a human club and that manager was ready, unready them so they see the offer
  const unreadyManagerIds: string[] = [];
  if (sellerManager && sellerManager.ready) {
    sellerManager.ready = false;
    unreadyManagerIds.push(sellerManager.id);
  }

  return { ok: true, offer, unreadyManagerIds };
}

export function cancelTransferOffer(
  world: WorldState,
  offerId: string,
  requesterClubId: string,
): { ok: true } | { ok: false; reason: string } {
  const offer = world.offers[offerId];
  if (!offer || offer.fromClubId !== requesterClubId) {
    return { ok: false, reason: 'Proposta não encontrada.' };
  }
  if (offer.status !== 'PENDING') {
    return { ok: false, reason: 'Apenas propostas pendentes podem ser canceladas.' };
  }

  const buyer = world.clubs[offer.fromClubId];
  // Only refund if funds are currently reserved (not awaiting buyer response to a seller counter-offer)
  if (buyer && offer.awaitingClubId !== offer.fromClubId) {
    buyer.reservedFunds = Math.max(0, buyer.reservedFunds - offer.amount);
  }
  offer.status = 'CANCELLED';
  offer.resolvedRound = world.currentRound;
  offer.resolutionNote = 'Cancelada pelo clube comprador.';
  return { ok: true };
}

function executeTransfer(
  world: WorldState,
  offer: TransferOffer,
): { removedStarterFromSeller: boolean; removedStarterFromBuyer: boolean } {
  const buyer = world.clubs[offer.fromClubId]!;
  const seller = offer.toClubId ? world.clubs[offer.toClubId] : undefined;
  const player = world.players[offer.playerId]!;
  const isLoan = (offer.offerType ?? 'BUY') === 'LOAN';

  // Release reserved funds & settle transfer/loan cash
  buyer.reservedFunds = Math.max(0, buyer.reservedFunds - offer.amount);
  buyer.cash -= offer.amount;
  if (seller) {
    seller.cash += offer.amount;
  }

  let removedStarterFromSeller = false;
  if (seller) {
    if (seller.lineup.includes(player.id)) {
      removedStarterFromSeller = true;
      seller.lineup = seller.lineup.filter((id) => id !== player.id);
    }
    seller.bench = seller.bench.filter((id) => id !== player.id);
  }

  let removedStarterFromBuyer = false;
  if (!isLoan && seller && offer.swapPlayerIds && offer.swapPlayerIds.length > 0) {
    for (const sid of offer.swapPlayerIds) {
      const sp = world.players[sid];
      if (!sp || sp.clubId !== buyer.id) continue;
      if (buyer.lineup.includes(sid)) {
        removedStarterFromBuyer = true;
        buyer.lineup = buyer.lineup.filter((id) => id !== sid);
      }
      buyer.bench = buyer.bench.filter((id) => id !== sid);
      sp.clubId = seller.id;
      sp.listedForSale = false;
      sp.loan = null;
    }
  }

  player.clubId = buyer.id;
  player.listedForSale = false;

  if (isLoan && seller) {
    const duration = offer.loanRounds ?? 20;
    const rawEnd = world.currentRound + duration;
    const wrapsSeason = rawEnd > world.totalRounds;
    player.loan = {
      parentClubId: seller.id,
      returnSeasonYear: wrapsSeason ? world.seasonYear + 1 : world.seasonYear,
      returnRound: wrapsSeason
        ? Math.max(1, rawEnd - world.totalRounds)
        : rawEnd,
      wageSharePct: offer.wageSharePct ?? 100,
      loanFee: offer.amount,
    };
  } else {
    player.salary = offer.offeredSalary;
    player.loan = null;
  }

  offer.status = 'ACCEPTED';
  offer.resolvedRound = world.currentRound;

  return { removedStarterFromSeller, removedStarterFromBuyer };
}

export function counterHumanTransferOffer(
  world: WorldState,
  managers: Record<string, Manager>,
  offerId: string,
  responderClubId: string,
  newAmount: number,
):
  | { ok: true; offer: TransferOffer; unreadyManagerIds: string[] }
  | { ok: false; reason: string } {
  const offer = world.offers[offerId];
  if (!offer || offer.targetType !== 'HUMAN_CLUB' || offer.status !== 'PENDING') {
    return { ok: false, reason: 'Proposta pendente entre técnicos não encontrada.' };
  }
  const awaiting = offer.awaitingClubId ?? offer.toClubId;
  if (awaiting !== responderClubId) {
    return { ok: false, reason: 'Aguardando resposta do outro técnico nesta negociação.' };
  }
  const buyer = world.clubs[offer.fromClubId];
  const seller = offer.toClubId ? world.clubs[offer.toClubId] : undefined;
  const player = world.players[offer.playerId];
  if (!buyer || !seller || !player) {
    return { ok: false, reason: 'Dados inválidos para contra-proposta.' };
  }

  const cleanAmount = Math.max(0, Math.round(newAmount));
  const isSellerCountering = responderClubId === seller.id;

  if (isSellerCountering) {
    // Release buyer's old reservation; buyer will reserve/pay only if they accept the counter-offer
    buyer.reservedFunds = Math.max(0, buyer.reservedFunds - offer.amount);
    offer.amount = cleanAmount;
    offer.awaitingClubId = buyer.id;
  } else {
    // Buyer is sending a revised offer back to seller -> reserve newAmount now
    if (getAvailableCash(buyer) < cleanAmount) {
      return { ok: false, reason: 'Saldo livre insuficiente para essa nova oferta.' };
    }
    buyer.reservedFunds += cleanAmount;
    offer.amount = cleanAmount;
    offer.awaitingClubId = seller.id;
  }

  offer.counterCount = (offer.counterCount ?? 0) + 1;

  const otherClubId = isSellerCountering ? buyer.id : seller.id;
  const otherMgr = getHumanManagerByClubId(managers, otherClubId);
  const unreadyManagerIds: string[] = [];
  if (otherMgr && otherMgr.ready) {
    otherMgr.ready = false;
    unreadyManagerIds.push(otherMgr.id);
  }

  return { ok: true, offer, unreadyManagerIds };
}

export function respondHumanTransferOffer(
  world: WorldState,
  managers: Record<string, Manager>,
  offerId: string,
  responderClubId: string,
  accept: boolean,
):
  | {
      ok: true;
      cancelledCompetingOffers: TransferOffer[];
      unreadyManagerIds: string[];
    }
  | { ok: false; reason: string } {
  const offer = world.offers[offerId];
  if (!offer || offer.targetType !== 'HUMAN_CLUB') {
    return { ok: false, reason: 'Proposta recebida não encontrada.' };
  }
  const awaiting = offer.awaitingClubId ?? offer.toClubId;
  if (awaiting !== responderClubId) {
    return { ok: false, reason: 'Esta proposta está aguardando resposta do outro clube.' };
  }
  if (offer.status !== 'PENDING') {
    return { ok: false, reason: 'Esta proposta já foi respondida.' };
  }

  const buyer = world.clubs[offer.fromClubId];
  const seller = offer.toClubId ? world.clubs[offer.toClubId] : undefined;
  const player = world.players[offer.playerId];
  if (!buyer || !seller || !player) {
    return { ok: false, reason: 'Dados inválidos para concluir a transferência.' };
  }

  const buyerAcceptingCounter = responderClubId === buyer.id;

  if (!accept) {
    if (!buyerAcceptingCounter) {
      buyer.reservedFunds = Math.max(0, buyer.reservedFunds - offer.amount);
    }
    offer.status = 'REJECTED';
    offer.resolvedRound = world.currentRound;
    offer.resolutionNote = buyerAcceptingCounter
      ? `${buyer.name} recusou a contra-proposta do ${seller.name}.`
      : `${seller.name} recusou a proposta.`;
    world.news.unshift({
      id: `news-tr-rej-${offer.id}`,
      round: world.currentRound,
      seasonYear: world.seasonYear,
      category: 'TRANSFER',
      title: `${buyerAcceptingCounter ? buyer.name : seller.name} encerra negociação por ${player.name}`,
      body: `As conversas entre ${buyer.name} e ${seller.name} por ${player.name} (R$ ${(offer.amount / 1_000_000).toFixed(2)}M) não avançaram.`,
      relatedClubIds: [buyer.id, seller.id],
    });
    return { ok: true, cancelledCompetingOffers: [], unreadyManagerIds: [] };
  }

  const swapCount = offer.swapPlayerIds?.length ?? 0;
  for (const sid of offer.swapPlayerIds ?? []) {
    const sp = world.players[sid];
    if (!sp || sp.clubId !== buyer.id || sp.loan) {
      return { ok: false, reason: 'Um dos jogadores incluídos na troca não está mais disponível.' };
    }
  }

  if (getClubPlayers(seller.id, world.players).length - 1 + swapCount < MIN_SQUAD_SIZE) {
    return {
      ok: false,
      reason: `${seller.name} precisa manter pelo menos ${MIN_SQUAD_SIZE} jogadores no elenco.`,
    };
  }
  if (getClubPlayers(buyer.id, world.players).length - swapCount + 1 > MAX_SQUAD_SIZE) {
    return {
      ok: false,
      reason: `${buyer.name} atingiu o limite máximo de elenco.`,
    };
  }
  if (player.loan) {
    return { ok: false, reason: 'Este jogador já está emprestado.' };
  }
  if (buyerAcceptingCounter) {
    if (getAvailableCash(buyer) < offer.amount) {
      return { ok: false, reason: 'Saldo livre insuficiente para aceitar esta contra-proposta.' };
    }
    buyer.reservedFunds += offer.amount;
  } else if (buyer.cash < offer.amount) {
    return { ok: false, reason: 'O comprador não possui saldo suficiente.' };
  }

  const isLoan = (offer.offerType ?? 'BUY') === 'LOAN';
  const swapNames = (offer.swapPlayerIds ?? [])
    .map((sid) => world.players[sid]?.name)
    .filter(Boolean)
    .join(' + ');
  const { removedStarterFromSeller, removedStarterFromBuyer } = executeTransfer(world, offer);
  offer.resolutionNote = isLoan
    ? `Empréstimo fechado entre ${seller.name} e ${buyer.name} por ${offer.loanRounds ?? 20} rodadas (${offer.wageSharePct ?? 100}% salário).`
    : swapNames
      ? `Troca fechada: ${player.name} no ${buyer.name} por ${swapNames} + R$ ${(offer.amount / 1_000_000).toFixed(2)}M.`
      : `Negociação direta fechada entre ${seller.name} e ${buyer.name}.`;

  // Conflict C2: cancel ALL other PENDING offers for the same player and refund their reservedFunds
  const cancelledCompetingOffers: TransferOffer[] = [];
  for (const other of Object.values(world.offers)) {
    if (
      other.id !== offer.id &&
      other.playerId === player.id &&
      other.status === 'PENDING'
    ) {
      const otherBuyer = world.clubs[other.fromClubId];
      if (otherBuyer && other.awaitingClubId !== other.fromClubId) {
        otherBuyer.reservedFunds = Math.max(0, otherBuyer.reservedFunds - other.amount);
      }
      other.status = 'CANCELLED';
      other.resolvedRound = world.currentRound;
      other.resolutionNote = `${player.name} acertou com ${buyer.name} antes.`;
      cancelledCompetingOffers.push(other);
    }
  }

  const unreadyManagerIds: string[] = [];
  if (removedStarterFromSeller) {
    const sellerMgr = getHumanManagerByClubId(managers, seller.id);
    if (sellerMgr && sellerMgr.ready) {
      sellerMgr.ready = false;
      unreadyManagerIds.push(sellerMgr.id);
    }
  }
  if (removedStarterFromBuyer) {
    const buyerMgr = getHumanManagerByClubId(managers, buyer.id);
    if (buyerMgr && buyerMgr.ready) {
      buyerMgr.ready = false;
      unreadyManagerIds.push(buyerMgr.id);
    }
  }

  world.news.unshift({
    id: `news-tr-acc-${offer.id}`,
    round: world.currentRound,
    seasonYear: world.seasonYear,
    category: 'TRANSFER',
    title: isLoan
      ? `${player.name} chega emprestado ao ${buyer.name}!`
      : swapNames
        ? `Troca fechada! ${player.name} vai para o ${buyer.name}!`
        : `${player.name} é o novo reforço do ${buyer.name}!`,
    body: isLoan
      ? `${seller.name} cedeu ${player.name} por empréstimo ao ${buyer.name} por ${offer.loanRounds ?? 20} rodadas (taxa R$ ${(offer.amount / 1_000_000).toFixed(2)}M, ${offer.wageSharePct ?? 100}% do salário).`
      : swapNames
        ? `${buyer.name} enviou ${swapNames} + R$ ${(offer.amount / 1_000_000).toFixed(2)}M ao ${seller.name} por ${player.name}.`
        : `${buyer.name} fechou contratação junto ao ${seller.name} por R$ ${(offer.amount / 1_000_000).toFixed(2)}M.`,
    relatedClubIds: [buyer.id, seller.id],
  });

  return { ok: true, cancelledCompetingOffers, unreadyManagerIds };
}

function effectiveClubTier(club: Club): number {
  if (club.division === 'A') return 4;
  if (club.division === 'B') return 3;
  if (club.division === 'C') return 2;
  if (club.division === 'D') return 1;
  // Foreign club ('EXT'): map reputation to equivalent tier
  if (club.reputation >= 76) return 4;
  if (club.reputation >= 68) return 3;
  if (club.reputation >= 60) return 2;
  return 1;
}

function getDivisionStepMultipliers(
  sellerClub: Club | undefined,
  buyerClub: Club | undefined,
  player: Player,
): { feeMult: number; salaryMult: number; gap: number } {
  if (!buyerClub) return { feeMult: 1, salaryMult: 1, gap: 0 };
  const buyerTier = effectiveClubTier(buyerClub);
  if (!sellerClub) {
    // Free agent: high-OVR players still demand higher salary to sign with lower-division clubs
    const playerTier = player.strength >= 74 ? 4 : player.strength >= 66 ? 3 : player.strength >= 58 ? 2 : 1;
    const gap = Math.max(0, playerTier - buyerTier);
    const salaryMult = gap >= 3 ? 2.3 : gap === 2 ? 1.65 : gap === 1 ? 1.25 : 1.0;
    return { feeMult: 1, salaryMult, gap };
  }
  const sellerTier = effectiveClubTier(sellerClub);
  const gap = Math.max(0, sellerTier - buyerTier);
  if (gap === 0) return { feeMult: 1, salaryMult: 1, gap: 0 };
  if (gap === 1) return { feeMult: 1.25, salaryMult: 1.35, gap: 1 };
  if (gap === 2) return { feeMult: 1.65, salaryMult: 1.9, gap: 2 };
  // 3 tiers below (e.g., Serie A / Top Europe -> Serie D)
  return { feeMult: 2.2, salaryMult: 2.8, gap: 3 };
}

function minimumAcceptablePrice(
  player: Player,
  sellerClub: Club | undefined,
  sellerSquadCount: number,
  buyerClub?: Club,
): number | null {
  if (!sellerClub) return 0; // Free agent
  if (sellerSquadCount <= MIN_SQUAD_SIZE) return null; // Won't sell below min squad
  const isStarter = sellerClub.lineup.includes(player.id);
  // Unhappy player or dissatisfied reserve: seller accepts a lower fee (15-20% discount)
  const isUnhappy = player.morale < 60 || (!isStarter && player.morale < 72);
  let base: number;
  if (player.listedForSale) {
    base = player.marketValue * (isUnhappy ? 0.78 : 0.9);
  } else if (isUnhappy) {
    base = player.marketValue * 0.92;
  } else {
    base = player.marketValue * 1.15;
  }
  const { feeMult } = getDivisionStepMultipliers(sellerClub, buyerClub, player);
  return Math.round(base * feeMult);
}

function minimumAcceptableLoanTerms(
  player: Player,
  sellerClub: Club | undefined,
  sellerSquadCount: number,
): { minFee: number; minWageSharePct: number } | null {
  if (!sellerClub) return null;
  if (sellerSquadCount <= MIN_SQUAD_SIZE) return null;
  const minFee = Math.max(
    50_000,
    Math.round(player.marketValue * (player.listedForSale ? 0.08 : 0.14)),
  );
  const minWageSharePct = player.listedForSale ? 50 : 75;
  return { minFee, minWageSharePct };
}

/**
 * Conflict C1: Resolves all pending AI_CLUB and FREE_AGENT offers simultaneously at round turn.
 * Priority:
 * 0) Permanent purchase (BUY) beats LOAN when both meet seller terms
 * 1) Highest transfer/loan fee (if > 5% above runners-up)
 * 2) Technical tie (within 5% or free agent): highest offered salary (BUY) or highest wageSharePct (LOAN)
 * 3) Tie: higher division (A > B > C > D) then higher club reputation
 * 4) Final tiebreaker: deterministic RNG
 */
export function resolvePendingAIOffers(
  world: WorldState,
  rng: Rng,
): void {
  const pendingByPlayer = new Map<string, TransferOffer[]>();

  for (const offer of Object.values(world.offers)) {
    if (
      offer.status === 'PENDING' &&
      (offer.targetType === 'AI_CLUB' || offer.targetType === 'FREE_AGENT')
    ) {
      const list = pendingByPlayer.get(offer.playerId) ?? [];
      list.push(offer);
      pendingByPlayer.set(offer.playerId, list);
    }
  }

  for (const [playerId, offers] of pendingByPlayer.entries()) {
    const player = world.players[playerId];
    if (!player) continue;

    const sellerClub = player.clubId ? world.clubs[player.clubId] : undefined;
    const sellerSquadCount = sellerClub
      ? getClubPlayers(sellerClub.id, world.players).length
      : 99;
    const minPrice = minimumAcceptablePrice(player, sellerClub, sellerSquadCount);
    const minLoan = minimumAcceptableLoanTerms(player, sellerClub, sellerSquadCount);

    const eligible: TransferOffer[] = [];
    const rejectedImmediately: Array<{ offer: TransferOffer; reason?: string }> = [];

    for (const offer of offers) {
      if (player.loan) {
        rejectedImmediately.push({ offer, reason: 'Jogador está emprestado no momento.' });
        continue;
      }
      const buyer = world.clubs[offer.fromClubId];
      const buyerCount = buyer ? getClubPlayers(buyer.id, world.players).length : MAX_SQUAD_SIZE;
      const buyerOk = Boolean(buyer) && buyerCount < MAX_SQUAD_SIZE && buyer!.cash >= offer.amount;
      const isLoan = (offer.offerType ?? 'BUY') === 'LOAN';

      if (isLoan) {
        const share = offer.wageSharePct ?? 100;
        const loanOk =
          minLoan !== null &&
          offer.amount >= minLoan.minFee &&
          share >= minLoan.minWageSharePct;
        if (loanOk && buyerOk) {
          eligible.push(offer);
        } else {
          rejectedImmediately.push({ offer });
        }
      } else {
        const isStarter = sellerClub ? sellerClub.lineup.includes(player.id) : false;
        const isUnhappy = player.morale < 60 || (!isStarter && player.morale < 72);
        const step = getDivisionStepMultipliers(sellerClub, buyer, player);
        const buyerMinPrice = minimumAcceptablePrice(player, sellerClub, sellerSquadCount, buyer);
        const minSalary = Math.round(
          player.salary * (player.clubId ? (isUnhappy ? 0.95 : 1.0) : 0.85) * step.salaryMult,
        );
        const swapValue = (offer.swapPlayerIds ?? []).reduce((sum, sid) => {
          const sp = world.players[sid];
          if (!sp || sp.clubId !== offer.fromClubId || sp.loan) return sum;
          return sum + Math.round(sp.marketValue * 0.85);
        }, 0);
        const effectiveOfferValue = offer.amount + swapValue;
        const priceOk = buyerMinPrice !== null && effectiveOfferValue >= buyerMinPrice;
        const salaryOk = offer.offeredSalary >= minSalary;

        if (!priceOk || !salaryOk || !buyerOk) {
          const reason =
            step.gap >= 1 && buyerMinPrice !== null && (!priceOk || !salaryOk)
              ? `${player.name} exigiu taxa/salário muito maiores para descer ${step.gap} divisão(ões) (mín. aprox. R$ ${(buyerMinPrice / 1_000_000).toFixed(2)}M e salário R$ ${(minSalary / 1000).toFixed(0)} mil).`
              : undefined;
          rejectedImmediately.push({ offer, reason });
          continue;
        }

        // Player willingness check: comfortable/happy starters at bigger clubs may reject a step down
        if (sellerClub && buyer && !player.listedForSale && player.morale >= 75 && isStarter) {
          const repGap = sellerClub.reputation - buyer.reputation;
          const massiveSalary = offer.offeredSalary >= Math.round(player.salary * 1.45);
          const massiveFee = effectiveOfferValue >= Math.round(player.marketValue * 1.4);
          if (repGap >= 7 && !massiveSalary && !massiveFee) {
            rejectedImmediately.push({
              offer,
              reason: `${player.name} recusou a saída por estar feliz e titular no ${sellerClub.name} (exigiria salário bem maior para aceitar).`,
            });
            continue;
          }
          if (player.morale >= 85 && offer.offeredSalary < Math.round(player.salary * 1.25) && rng.chance(0.32)) {
            rejectedImmediately.push({
              offer,
              reason: `${player.name} está muito confortável no ${sellerClub.name} e preferiu permanecer no clube.`,
            });
            continue;
          }
        }

        eligible.push(offer);
      }
    }

    for (const { offer: rej, reason } of rejectedImmediately) {
      const buyer = world.clubs[rej.fromClubId];
      if (buyer) {
        buyer.reservedFunds = Math.max(0, buyer.reservedFunds - rej.amount);
      }
      rej.status = 'REJECTED';
      rej.resolvedRound = world.currentRound;
      rej.resolutionNote =
        reason ??
        (minPrice === null
          ? `${sellerClub?.name ?? 'Clube'} não pode liberar abaixo do elenco mínimo.`
          : (rej.offerType ?? 'BUY') === 'LOAN'
            ? 'Proposta de empréstimo abaixo da taxa ou divisão salarial exigida.'
            : 'Proposta abaixo do valor ou salário exigido.');
    }

    if (eligible.length === 0) {
      continue;
    }

    // If any valid BUY offer exists, permanent sale takes precedence over LOAN offers
    const hasBuyOffer = eligible.some((o) => (o.offerType ?? 'BUY') === 'BUY');
    const finalists = hasBuyOffer
      ? eligible.filter((o) => (o.offerType ?? 'BUY') === 'BUY')
      : eligible;
    const beatenLoans = hasBuyOffer
      ? eligible.filter((o) => (o.offerType ?? 'BUY') === 'LOAN')
      : [];

    // Rank finalists according to C1 rules
    const maxAmount = Math.max(...finalists.map((o) => o.amount));
    const closeThreshold = maxAmount * 0.95;

    // Assign random tie-break score deterministically before sorting
    const tieNoise = new Map<string, number>();
    for (const o of finalists) {
      tieNoise.set(o.id, rng.next());
    }

    finalists.sort((a, b) => {
      const aTopTier = a.amount >= closeThreshold;
      const bTopTier = b.amount >= closeThreshold;
      if (aTopTier !== bTopTier) return aTopTier ? -1 : 1;

      // If not both in the 5% top tier, highest amount wins clearly
      if (!aTopTier && !bTopTier && b.amount !== a.amount) {
        return b.amount - a.amount;
      }

      if ((a.offerType ?? 'BUY') === 'LOAN' && (b.offerType ?? 'BUY') === 'LOAN') {
        const shareDiff = (b.wageSharePct ?? 100) - (a.wageSharePct ?? 100);
        if (shareDiff !== 0) return shareDiff;
      } else if (b.offeredSalary !== a.offeredSalary) {
        // If within 5% (or free agent where both are 0), salary decides!
        return b.offeredSalary - a.offeredSalary;
      }

      // Then higher transfer/loan amount even within 5%
      if (b.amount !== a.amount) {
        return b.amount - a.amount;
      }

      // Then division & reputation
      const clubA = world.clubs[a.fromClubId]!;
      const clubB = world.clubs[b.fromClubId]!;
      if (DIVISION_RANK[clubB.division] !== DIVISION_RANK[clubA.division]) {
        return DIVISION_RANK[clubB.division] - DIVISION_RANK[clubA.division];
      }
      if (clubB.reputation !== clubA.reputation) {
        return clubB.reputation - clubA.reputation;
      }

      return (tieNoise.get(b.id) ?? 0) - (tieNoise.get(a.id) ?? 0);
    });

    const winner = finalists[0]!;
    const losers = [...finalists.slice(1), ...beatenLoans];
    const winnerClub = world.clubs[winner.fromClubId]!;
    const winnerIsLoan = (winner.offerType ?? 'BUY') === 'LOAN';

    executeTransfer(world, winner);
    winner.resolutionNote =
      losers.length > 0
        ? `Venceu disputa contra ${losers.length} clube(s) por ${player.name}${winnerIsLoan ? ' (empréstimo)' : ''}.`
        : winnerIsLoan
          ? `${player.name} chegou emprestado ao ${winnerClub.name} por ${winner.loanRounds ?? 20} rodadas.`
          : `${player.name} contratado por ${winnerClub.name}.`;

    for (const loser of losers) {
      const loserClub = world.clubs[loser.fromClubId];
      if (loserClub) {
        loserClub.reservedFunds = Math.max(0, loserClub.reservedFunds - loser.amount);
      }
      loser.status = 'REJECTED';
      loser.resolvedRound = world.currentRound;
      loser.resolutionNote = `Superado por ${winnerClub.name} na disputa por ${player.name}.`;
    }

    if (losers.length > 0) {
      const loserNames = losers
        .map((l) => world.clubs[l.fromClubId]?.shortName ?? '?')
        .join(', ');
      world.news.unshift({
        id: `news-dispute-${winner.id}`,
        round: world.currentRound,
        seasonYear: world.seasonYear,
        category: 'TRANSFER',
        title: `Disputa de mercado: ${winnerClub.name} leva ${player.name}!`,
        body: winnerIsLoan
          ? `${winnerClub.name} superou ${loserNames} pelo empréstimo de ${player.name} (taxa R$ ${(winner.amount / 1_000_000).toFixed(2)}M, ${winner.wageSharePct ?? 100}% salário).`
          : `${winnerClub.name} superou ${loserNames} na corrida por ${player.name} (taxa R$ ${(winner.amount / 1_000_000).toFixed(2)}M, salário R$ ${(winner.offeredSalary / 1000).toFixed(0)} mil).`,
        relatedClubIds: [winnerClub.id, ...losers.map((l) => l.fromClubId)],
      });
    } else {
      world.news.unshift({
        id: `news-sign-${winner.id}`,
        round: world.currentRound,
        seasonYear: world.seasonYear,
        category: 'TRANSFER',
        title: winnerIsLoan
          ? `${winnerClub.name} acerta empréstimo de ${player.name}`
          : `${winnerClub.name} contrata ${player.name}`,
        body: winnerIsLoan
          ? `${player.name} defenderá o ${winnerClub.name} por ${winner.loanRounds ?? 20} rodadas emprestado pelo ${sellerClub?.name ?? 'clube de origem'}.`
          : `O atleta assinou com ${winnerClub.name}${sellerClub ? ` vindo do ${sellerClub.name}` : ' (sem clube)'}.`,
        relatedClubIds: sellerClub ? [winnerClub.id, sellerClub.id] : [winnerClub.id],
      });
    }
  }
}

export function returnLoanPlayerEarly(
  world: WorldState,
  managers: Record<string, Manager>,
  playerId: string,
  borrowerClubId: string,
): { ok: true; parentClubName: string } | { ok: false; reason: string } {
  const player = world.players[playerId];
  const borrower = world.clubs[borrowerClubId];
  if (!player || !borrower || player.clubId !== borrower.id || !player.loan) {
    return { ok: false, reason: 'Jogador emprestado não encontrado no seu elenco.' };
  }
  if (getClubPlayers(borrower.id, world.players).length <= MIN_SQUAD_SIZE) {
    return {
      ok: false,
      reason: `Você precisa manter pelo menos ${MIN_SQUAD_SIZE} jogadores no elenco.`,
    };
  }
  const parent = world.clubs[player.loan.parentClubId];
  const wasStarter = borrower.lineup.includes(player.id);
  borrower.lineup = borrower.lineup.filter((id) => id !== player.id);
  borrower.bench = borrower.bench.filter((id) => id !== player.id);

  player.clubId = parent ? parent.id : null;
  player.loan = null;

  if (wasStarter) {
    const mgr = getHumanManagerByClubId(managers, borrower.id);
    if (mgr) mgr.ready = false;
  }

  world.news.unshift({
    id: `news-loan-ret-${player.id}-${world.seasonYear}-r${world.currentRound}`,
    round: world.currentRound,
    seasonYear: world.seasonYear,
    category: 'TRANSFER',
    title: `${player.name} retorna ao ${parent?.name ?? 'mercado livre'}`,
    body: `${borrower.name} encerrou antecipadamente o empréstimo de ${player.name}.`,
    relatedClubIds: parent ? [borrower.id, parent.id] : [borrower.id],
  });

  return { ok: true, parentClubName: parent?.name ?? 'Mercado Livre' };
}

export function processExpiredLoans(
  world: WorldState,
  managers: Record<string, Manager>,
): string[] {
  const unreadyManagerIds: string[] = [];

  for (const player of Object.values(world.players)) {
    if (!player.loan) continue;
    const expired =
      world.seasonYear > player.loan.returnSeasonYear ||
      (world.seasonYear === player.loan.returnSeasonYear &&
        world.currentRound >= player.loan.returnRound);
    if (!expired) continue;

    const borrower = player.clubId ? world.clubs[player.clubId] : undefined;
    const parent = world.clubs[player.loan.parentClubId];
    let wasStarter = false;

    if (borrower) {
      wasStarter = borrower.lineup.includes(player.id);
      borrower.lineup = borrower.lineup.filter((id) => id !== player.id);
      borrower.bench = borrower.bench.filter((id) => id !== player.id);
    }

    player.clubId = parent ? parent.id : null;
    player.loan = null;

    if (wasStarter && borrower) {
      const mgr = getHumanManagerByClubId(managers, borrower.id);
      if (mgr && mgr.ready) {
        mgr.ready = false;
        unreadyManagerIds.push(mgr.id);
      }
    }

    world.news.unshift({
      id: `news-loan-exp-${player.id}-${world.seasonYear}-r${world.currentRound}`,
      round: world.currentRound,
      seasonYear: world.seasonYear,
      category: 'TRANSFER',
      title: `Fim de empréstimo: ${player.name} volta ao ${parent?.name ?? 'mercado'}`,
      body: `O empréstimo de ${player.name}${borrower ? ` no ${borrower.name}` : ''} terminou e o atleta se reapresentou ao ${parent?.name ?? 'mercado livre'}.`,
      relatedClubIds: [
        ...(borrower ? [borrower.id] : []),
        ...(parent ? [parent.id] : []),
      ],
    });
  }

  return unreadyManagerIds;
}

export function releasePlayerFromClub(
  world: WorldState,
  managers: Record<string, Manager>,
  playerId: string,
  clubId: string,
): { ok: true; playerName: string } | { ok: false; reason: string } {
  const player = world.players[playerId];
  const club = world.clubs[clubId];
  if (!player || !club || player.clubId !== club.id) {
    return { ok: false, reason: 'Jogador não encontrado no seu elenco.' };
  }
  if (player.loan) {
    return {
      ok: false,
      reason: 'Jogadores emprestados devem ser devolvidos ao clube de origem, não dispensados.',
    };
  }
  if (getClubPlayers(club.id, world.players).length <= MIN_SQUAD_SIZE) {
    return {
      ok: false,
      reason: `Você precisa manter pelo menos ${MIN_SQUAD_SIZE} jogadores no elenco.`,
    };
  }

  const wasStarter = club.lineup.includes(player.id);
  club.lineup = club.lineup.filter((id) => id !== player.id);
  club.bench = club.bench.filter((id) => id !== player.id);
  if (club.captainId === player.id) club.captainId = null;
  if (club.penaltyTakerId === player.id) club.penaltyTakerId = null;

  // Cancel any pending offers involving this player and refund reservedFunds
  for (const offer of Object.values(world.offers)) {
    if (offer.status !== 'PENDING') continue;
    const involvesPlayer =
      offer.playerId === player.id ||
      (offer.swapPlayerIds?.includes(player.id) ?? false);
    if (!involvesPlayer) continue;
    const buyer = world.clubs[offer.fromClubId];
    if (buyer && offer.awaitingClubId !== offer.fromClubId) {
      buyer.reservedFunds = Math.max(0, buyer.reservedFunds - offer.amount);
    }
    offer.status = 'CANCELLED';
    offer.resolvedRound = world.currentRound;
    offer.resolutionNote = `${player.name} rescindiu contrato com ${club.name}.`;
  }

  player.clubId = null;
  player.listedForSale = true;

  if (wasStarter) {
    const mgr = getHumanManagerByClubId(managers, club.id);
    if (mgr) mgr.ready = false;
  }

  world.news.unshift({
    id: `news-release-${player.id}-${world.seasonYear}-r${world.currentRound}`,
    round: world.currentRound,
    seasonYear: world.seasonYear,
    category: 'TRANSFER',
    title: `${club.name} libera ${player.name} sem custos`,
    body: `${club.name} rescindiu o contrato de ${player.name} (${player.position}, OVR ${player.strength}), que agora está livre no mercado.`,
    relatedClubIds: [club.id],
  });

  return { ok: true, playerName: player.name };
}

export function runAITransfers(
  world: WorldState,
  managers: Record<string, Manager>,
  rng: Rng,
): void {
  const humanClubIds = new Set(
    Object.values(managers)
      .filter((m) => !m.aiTakeover && m.clubId)
      .map((m) => m.clubId!),
  );

  const aiClubs = Object.values(world.clubs).filter((c) => !humanClubIds.has(c.id));
  if (aiClubs.length === 0) return;

  // 1. AI clubs actively bid for players listed for sale by human clubs!
  const humanListedPlayers = Object.values(world.players).filter(
    (p) => p.clubId !== null && humanClubIds.has(p.clubId) && p.listedForSale && !p.loan,
  );
  const domesticAiClubs = aiClubs.filter((c) => !c.isForeign);
  const aiBuyerPool = domesticAiClubs.length >= 6 ? domesticAiClubs : aiClubs;

  const offersThisRoundByHumanClub = new Set<string>();

  for (const player of humanListedPlayers) {
    const sellerClub = world.clubs[player.clubId!];
    if (!sellerClub) continue;
    if (offersThisRoundByHumanClub.has(sellerClub.id)) continue;
    if (getClubPlayers(sellerClub.id, world.players).length <= MIN_SQUAD_SIZE) continue;

    // Wait at least 2 full rounds after listing so bids don't appear immediately on the very next round
    const listedSince = player.listedSinceRound ?? world.currentRound;
    if (world.currentRound - listedSince < 2) continue;

    // Skip if already has a pending offer from an AI club for this player
    const alreadyHasAiBid = Object.values(world.offers).some(
      (o) =>
        o.playerId === player.id &&
        o.status === 'PENDING' &&
        !humanClubIds.has(o.fromClubId),
    );
    if (alreadyHasAiBid) continue;

    // Realistic interest chance (~14% per round after cooldown, slightly higher for young/strong players)
    const interestChance =
      player.age <= 24 && player.strength >= 65
        ? 0.2
        : player.strength <= 52
          ? 0.08
          : 0.14;
    if (!rng.chance(interestChance)) continue;

    // Find an AI club that can afford the player and matches roughly the player's level
    const desiredAmount = Math.max(
      50_000,
      Math.round((player.marketValue * (0.85 + rng.next() * 0.25)) / 10_000) * 10_000,
    );

    const eligibleBuyers = aiBuyerPool.filter((c) => {
      if (c.id === sellerClub.id) return false;
      if (getAvailableCash(c) < desiredAmount) return false;
      if (getClubPlayers(c.id, world.players).length >= MAX_SQUAD_SIZE - 2) return false;
      // Realistic fit: club reputation within reasonable range of player strength
      return Math.abs(c.reputation - player.strength) <= 18;
    });

    const buyer =
      eligibleBuyers.length > 0
        ? rng.pick(eligibleBuyers)
        : aiClubs.find(
            (c) =>
              c.id !== sellerClub.id &&
              getAvailableCash(c) >= desiredAmount &&
              getClubPlayers(c.id, world.players).length < MAX_SQUAD_SIZE - 2,
          );

    if (!buyer) continue;

    offersThisRoundByHumanClub.add(sellerClub.id);
    buyer.reservedFunds += desiredAmount;
    const offerId = `off-ai-${world.seasonYear}-r${world.currentRound}-${Object.keys(world.offers).length + 1}`;
    world.offers[offerId] = {
      id: offerId,
      fromClubId: buyer.id,
      toClubId: sellerClub.id,
      playerId: player.id,
      amount: desiredAmount,
      offeredSalary: Math.max(4_000, Math.round(player.salary * 1.05)),
      offerType: 'BUY',
      targetType: 'HUMAN_CLUB',
      awaitingClubId: sellerClub.id,
      counterCount: 0,
      status: 'PENDING',
      createdRound: world.currentRound,
    };
  }

  // 2. Light AI activity: 1-2 signings per round among AI clubs / free agents
  const freeAgents = Object.values(world.players).filter((p) => p.clubId === null);
  if (freeAgents.length === 0) return;

  for (let i = 0; i < 2; i++) {
    if (!rng.chance(0.45)) continue;
    const club = rng.pick(aiClubs);
    if (getClubPlayers(club.id, world.players).length >= 26) continue;
    const target = rng.pick(freeAgents);
    if (target.clubId !== null) continue;
    if (club.cash < target.salary * 10) continue;

    target.clubId = club.id;
    target.listedForSale = false;
  }
}
