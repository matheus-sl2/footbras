import type {
  Club,
  ClubLeagueTier,
  Manager,
  OfferTargetType,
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

  const squadCount = getClubPlayers(buyer.id, world.players).length;
  if (squadCount >= MAX_SQUAD_SIZE) {
    return {
      ok: false,
      reason: `Limite máximo de ${MAX_SQUAD_SIZE} jogadores no elenco atingido.`,
    };
  }

  const amount = player.clubId === null ? 0 : Math.max(0, Math.round(params.amount));
  const offeredSalary = Math.max(1000, Math.round(params.offeredSalary));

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
    amount,
    offeredSalary,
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
  if (buyer) {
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
): { removedStarterFromSeller: boolean } {
  const buyer = world.clubs[offer.fromClubId]!;
  const seller = offer.toClubId ? world.clubs[offer.toClubId] : undefined;
  const player = world.players[offer.playerId]!;

  // Release reserved funds & settle transfer cash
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

  player.clubId = buyer.id;
  player.salary = offer.offeredSalary;
  player.listedForSale = false;

  offer.status = 'ACCEPTED';
  offer.resolvedRound = world.currentRound;

  return { removedStarterFromSeller };
}

export function respondHumanTransferOffer(
  world: WorldState,
  managers: Record<string, Manager>,
  offerId: string,
  sellerClubId: string,
  accept: boolean,
):
  | {
      ok: true;
      cancelledCompetingOffers: TransferOffer[];
      unreadyManagerIds: string[];
    }
  | { ok: false; reason: string } {
  const offer = world.offers[offerId];
  if (!offer || offer.toClubId !== sellerClubId || offer.targetType !== 'HUMAN_CLUB') {
    return { ok: false, reason: 'Proposta recebida não encontrada.' };
  }
  if (offer.status !== 'PENDING') {
    return { ok: false, reason: 'Esta proposta já foi respondida.' };
  }

  const buyer = world.clubs[offer.fromClubId];
  const seller = world.clubs[sellerClubId];
  const player = world.players[offer.playerId];
  if (!buyer || !seller || !player) {
    return { ok: false, reason: 'Dados inválidos para concluir a transferência.' };
  }

  if (!accept) {
    buyer.reservedFunds = Math.max(0, buyer.reservedFunds - offer.amount);
    offer.status = 'REJECTED';
    offer.resolvedRound = world.currentRound;
    offer.resolutionNote = `${seller.name} recusou a proposta.`;
    world.news.unshift({
      id: `news-tr-rej-${offer.id}`,
      round: world.currentRound,
      seasonYear: world.seasonYear,
      category: 'TRANSFER',
      title: `${seller.name} recusa oferta por ${player.name}`,
      body: `${buyer.name} ofereceu R$ ${(offer.amount / 1_000_000).toFixed(2)}M, mas ${seller.name} optou por manter o jogador.`,
      relatedClubIds: [buyer.id, seller.id],
    });
    return { ok: true, cancelledCompetingOffers: [], unreadyManagerIds: [] };
  }

  // Validate squad minimum on seller and maximum on buyer
  if (getClubPlayers(seller.id, world.players).length <= MIN_SQUAD_SIZE) {
    return {
      ok: false,
      reason: `Você precisa manter pelo menos ${MIN_SQUAD_SIZE} jogadores no elenco.`,
    };
  }
  if (getClubPlayers(buyer.id, world.players).length >= MAX_SQUAD_SIZE) {
    return {
      ok: false,
      reason: `${buyer.name} atingiu o limite máximo de elenco.`,
    };
  }
  if (buyer.cash < offer.amount) {
    return { ok: false, reason: 'O comprador não possui saldo suficiente.' };
  }

  const { removedStarterFromSeller } = executeTransfer(world, offer);
  offer.resolutionNote = `Negociação direta fechada entre ${seller.name} e ${buyer.name}.`;

  // Conflict C2: cancel ALL other PENDING offers for the same player and refund their reservedFunds
  const cancelledCompetingOffers: TransferOffer[] = [];
  for (const other of Object.values(world.offers)) {
    if (
      other.id !== offer.id &&
      other.playerId === player.id &&
      other.status === 'PENDING'
    ) {
      const otherBuyer = world.clubs[other.fromClubId];
      if (otherBuyer) {
        otherBuyer.reservedFunds = Math.max(0, otherBuyer.reservedFunds - other.amount);
      }
      other.status = 'CANCELLED';
      other.resolvedRound = world.currentRound;
      other.resolutionNote = `${player.name} acertou transferência com ${buyer.name} antes.`;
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

  world.news.unshift({
    id: `news-tr-acc-${offer.id}`,
    round: world.currentRound,
    seasonYear: world.seasonYear,
    category: 'TRANSFER',
    title: `${player.name} é o novo reforço do ${buyer.name}!`,
    body: `${buyer.name} fechou contratação junto ao ${seller.name} por R$ ${(offer.amount / 1_000_000).toFixed(2)}M.`,
    relatedClubIds: [buyer.id, seller.id],
  });

  return { ok: true, cancelledCompetingOffers, unreadyManagerIds };
}

function minimumAcceptablePrice(
  player: Player,
  sellerClub: Club | undefined,
  sellerSquadCount: number,
): number | null {
  if (!sellerClub) return 0; // Free agent
  if (sellerSquadCount <= MIN_SQUAD_SIZE) return null; // Won't sell below min squad
  return player.listedForSale
    ? Math.round(player.marketValue * 0.9)
    : Math.round(player.marketValue * 1.15);
}

/**
 * Conflict C1: Resolves all pending AI_CLUB and FREE_AGENT offers simultaneously at round turn.
 * Priority:
 * 1) Highest transfer fee (if > 5% above runners-up)
 * 2) Technical tie (within 5% or free agent): highest offered salary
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

    const eligible: TransferOffer[] = [];
    const rejectedImmediately: TransferOffer[] = [];

    for (const offer of offers) {
      const buyer = world.clubs[offer.fromClubId];
      const buyerCount = buyer ? getClubPlayers(buyer.id, world.players).length : MAX_SQUAD_SIZE;
      const minSalary = Math.round(player.salary * (player.clubId ? 1.0 : 0.85));

      const priceOk = minPrice !== null && offer.amount >= minPrice;
      const salaryOk = offer.offeredSalary >= minSalary;
      const buyerOk = Boolean(buyer) && buyerCount < MAX_SQUAD_SIZE && buyer!.cash >= offer.amount;

      if (priceOk && salaryOk && buyerOk) {
        eligible.push(offer);
      } else {
        rejectedImmediately.push(offer);
      }
    }

    for (const rej of rejectedImmediately) {
      const buyer = world.clubs[rej.fromClubId];
      if (buyer) {
        buyer.reservedFunds = Math.max(0, buyer.reservedFunds - rej.amount);
      }
      rej.status = 'REJECTED';
      rej.resolvedRound = world.currentRound;
      rej.resolutionNote =
        minPrice === null
          ? `${sellerClub?.name ?? 'Clube'} não pode vender abaixo do elenco mínimo.`
          : 'Proposta abaixo do valor ou salário exigido.';
    }

    if (eligible.length === 0) {
      continue;
    }

    // Rank eligible offers according to C1 rules
    const maxAmount = Math.max(...eligible.map((o) => o.amount));
    const closeThreshold = maxAmount * 0.95;

    // Assign random tie-break score deterministically before sorting
    const tieNoise = new Map<string, number>();
    for (const o of eligible) {
      tieNoise.set(o.id, rng.next());
    }

    eligible.sort((a, b) => {
      const aTopTier = a.amount >= closeThreshold;
      const bTopTier = b.amount >= closeThreshold;
      if (aTopTier !== bTopTier) return aTopTier ? -1 : 1;

      // If not both in the 5% top tier, highest amount wins clearly
      if (!aTopTier && !bTopTier && b.amount !== a.amount) {
        return b.amount - a.amount;
      }

      // If within 5% (or free agent where both are 0), salary decides!
      if (b.offeredSalary !== a.offeredSalary) {
        return b.offeredSalary - a.offeredSalary;
      }

      // Then higher transfer amount even within 5%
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

    const winner = eligible[0]!;
    const losers = eligible.slice(1);
    const winnerClub = world.clubs[winner.fromClubId]!;

    executeTransfer(world, winner);
    winner.resolutionNote =
      losers.length > 0
        ? `Venceu disputa contra ${losers.length} clube(s) por ${player.name}.`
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
        body: `${winnerClub.name} superou ${loserNames} na corrida por ${player.name} (taxa R$ ${(winner.amount / 1_000_000).toFixed(2)}M, salário R$ ${(winner.offeredSalary / 1000).toFixed(0)} mil).`,
        relatedClubIds: [winnerClub.id, ...losers.map((l) => l.fromClubId)],
      });
    } else {
      world.news.unshift({
        id: `news-sign-${winner.id}`,
        round: world.currentRound,
        seasonYear: world.seasonYear,
        category: 'TRANSFER',
        title: `${winnerClub.name} contrata ${player.name}`,
        body: `O atleta assinou com ${winnerClub.name}${sellerClub ? ` vindo do ${sellerClub.name}` : ' (sem clube)'}.`,
        relatedClubIds: sellerClub ? [winnerClub.id, sellerClub.id] : [winnerClub.id],
      });
    }
  }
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

  // Light AI activity: 1-2 signings per round among AI clubs / free agents
  const freeAgents = Object.values(world.players).filter((p) => p.clubId === null);
  const aiClubs = Object.values(world.clubs).filter((c) => !humanClubIds.has(c.id));
  if (freeAgents.length === 0 || aiClubs.length === 0) return;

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
