import type {
  Club,
  JobOffer,
  Manager,
  NationalTeam,
  WorldState,
} from '@footbras/shared';
import type { Rng } from './rng.js';

function getHumanClubIds(managers: Record<string, Manager>): Set<string> {
  return new Set(
    Object.values(managers)
      .filter((m) => !m.aiTakeover && m.clubId)
      .map((m) => m.clubId!),
  );
}

function getAvailableAIClubs(
  world: WorldState,
  managers: Record<string, Manager>,
): Club[] {
  const taken = getHumanClubIds(managers);
  return Object.values(world.clubs).filter(
    (c) => !c.isForeign && !taken.has(c.id),
  );
}

/**
 * Filters AI clubs to realistic career progression steps:
 * - Brazil mode: at most 1 division above current club (D -> D/C, C -> C/B, B -> B/A, A -> A).
 *   When unemployed/sacked, also allows 1 division below and uses prestige bands.
 * - Europe mode: clubs within +-10 reputation of current club/prestige.
 */
function pickRealisticCareerCandidates(
  world: WorldState,
  managers: Record<string, Manager>,
  manager: Manager,
  currentClub: Club | undefined,
  mode: 'PROMOTION' | 'LATERAL_OR_RECOVERY',
  excludeClubId?: string,
): Club[] {
  const available = getAvailableAIClubs(world, managers).filter(
    (c) => c.id !== excludeClubId && c.id !== manager.clubId,
  );
  if (available.length === 0) return [];

  if (world.worldMode === 'EUROPE') {
    const anchorRep = currentClub
      ? currentClub.reputation + (mode === 'PROMOTION' ? 4 : -2)
      : Math.min(88, Math.max(66, 52 + manager.prestige * 0.45));
    const filtered = available.filter(
      (c) => Math.abs(c.reputation - anchorRep) <= 10,
    );
    const pool = filtered.length >= 3 ? filtered : available;
    return pool.sort(
      (a, b) => Math.abs(a.reputation - anchorRep) - Math.abs(b.reputation - anchorRep),
    );
  }

  // Brazil 4-division realistic ladder
  let allowedDivs: Set<string>;
  if (currentClub && currentClub.division !== 'EXT') {
    if (mode === 'PROMOTION') {
      if (currentClub.division === 'D') allowedDivs = new Set(['C', 'D']);
      else if (currentClub.division === 'C') allowedDivs = new Set(['B', 'C']);
      else if (currentClub.division === 'B') allowedDivs = new Set(['A', 'B']);
      else allowedDivs = new Set(['A']);
    } else {
      // Sacked or resigned
      if (currentClub.division === 'D') allowedDivs = new Set(['D', 'C']);
      else if (currentClub.division === 'C') allowedDivs = new Set(['D', 'C', 'B']);
      else if (currentClub.division === 'B') allowedDivs = new Set(['C', 'B']);
      else allowedDivs = new Set(['B', 'A']);
    }
  } else {
    // Unemployed: strictly gated by manager prestige
    if (manager.prestige < 58) allowedDivs = new Set(['D', 'C']);
    else if (manager.prestige < 72) allowedDivs = new Set(['C', 'B']);
    else allowedDivs = new Set(['B', 'A']);
  }

  const divFiltered = available.filter((c) => allowedDivs.has(c.division));
  const pool = divFiltered.length > 0 ? divFiltered : available;

  const targetRep = currentClub
    ? currentClub.reputation + (mode === 'PROMOTION' ? 5 : -2)
    : Math.min(85, Math.max(42, 36 + manager.prestige * 0.52));

  return pool.sort(
    (a, b) => Math.abs(a.reputation - targetRep) - Math.abs(b.reputation - targetRep),
  );
}

function getAvailableNationalTeams(
  world: WorldState,
  managers: Record<string, Manager>,
): NationalTeam[] {
  const taken = new Set(
    Object.values(managers)
      .filter((m) => !m.aiTakeover && m.nationalTeamId)
      .map((m) => m.nationalTeamId!),
  );
  return Object.values(world.nationalTeams).filter((t) => !taken.has(t.id));
}

function addJobOffer(
  world: WorldState,
  params: Omit<JobOffer, 'id' | 'status'>,
): JobOffer {
  const id = `job-${world.seasonYear}-r${world.currentRound}-${params.managerId}-${params.targetId}-${Object.keys(world.jobOffers).length + 1}`;
  const offer: JobOffer = {
    id,
    ...params,
    status: 'PENDING',
  };
  world.jobOffers[id] = offer;
  return offer;
}

export function evaluateRoundCareerEvents(
  world: WorldState,
  managers: Record<string, Manager>,
  rng: Rng,
): void {
  // 1. Expire old pending offers
  for (const offer of Object.values(world.jobOffers)) {
    if (offer.status === 'PENDING' && offer.expiresRound < world.currentRound) {
      offer.status = 'EXPIRED';
    }
  }

  // 2. Financial pressure & sackings (low confidence OR severe debt)
  const minSackRound = world.worldMode === 'EUROPE' ? 8 : 12;
  for (const manager of Object.values(managers)) {
    if (manager.aiTakeover || !manager.clubId) continue;
    const club = world.clubs[manager.clubId];
    if (!club) continue;

    // Debt pressure: severe negative cash erodes board confidence
    const debtLimit = club.division === 'A' ? -5_000_000 : -2_000_000;
    if (club.cash < -1_500_000) {
      club.boardConfidence = Math.max(5, club.boardConfidence - 4);
    }

    const lowConfidenceSack = world.currentRound >= minSackRound && club.boardConfidence <= 20;
    const financialSack = world.currentRound >= minSackRound && club.cash <= debtLimit;
    if (!lowConfidenceSack && !financialSack) continue;

    const oldName = club.name;
    const sackReasonText = financialSack
      ? `Demitido do ${oldName} por crise financeira grave (caixa em déficit crítico).`
      : `Demitido do ${oldName} após queda de confiança da diretoria.`;
    manager.clubId = null;
    club.boardConfidence = 75;
    manager.prestige = Math.max(20, manager.prestige - 8);
    manager.careerHistory.unshift({
      seasonYear: world.seasonYear,
      round: world.currentRound,
      text: sackReasonText,
    });

    world.news.unshift({
      id: `news-sack-${world.seasonYear}-${world.currentRound}-${manager.id}`,
      round: world.currentRound,
      seasonYear: world.seasonYear,
      category: 'BOARD',
      title: `${oldName} anuncia demissão de ${manager.name}!`,
      body: financialSack
        ? `A diretoria do ${oldName} encerrou o ciclo do técnico devido ao déficit crítico nas finanças do clube.`
        : `A diretoria do ${oldName} encerrou o ciclo do técnico após sequência de resultados abaixo do esperado.`,
      relatedClubIds: [club.id],
    });

    // Generate 3 immediate realistic club offers so manager can keep playing
    const realistic = pickRealisticCareerCandidates(
      world,
      managers,
      manager,
      club,
      'LATERAL_OR_RECOVERY',
      club.id,
    );

    const picks = rng.shuffle(realistic.slice(0, 12)).slice(0, 3);
    for (const target of picks) {
      addJobOffer(world, {
        managerId: manager.id,
        targetType: 'CLUB',
        targetId: target.id,
        targetName: `${target.name} (${target.leagueName ?? `Série ${target.division}`})`,
        reason: 'DEMISSAO',
        createdRound: world.currentRound,
        expiresRound: world.currentRound + 6,
        message: `O ${target.name} precisa de técnico imediatamente e fez proposta para você assumir.`,
      });
    }
  }

  // 3. Mid-season (round 38) and End-of-season offers for strong managers + National Team invites
  const isOfferCheckpoint = world.currentRound === 38 || world.seasonEnded;
  if (isOfferCheckpoint) {
    const availableClubs = getAvailableAIClubs(world, managers);
    const availableNTs = getAvailableNationalTeams(world, managers);

    for (const manager of Object.values(managers)) {
      if (manager.aiTakeover) continue;
      const currentClub = manager.clubId ? world.clubs[manager.clubId] : undefined;
      const doingWell =
        (currentClub && currentClub.boardConfidence >= 76) ||
        manager.prestige >= 55 ||
        !manager.clubId;

      if (doingWell && availableClubs.length > 0) {
        const realistic = pickRealisticCareerCandidates(
          world,
          managers,
          manager,
          currentClub,
          'PROMOTION',
        );
        const pool = realistic.slice(0, 8);
        const picked = pool.length > 0 ? rng.pick(pool) : rng.pick(availableClubs);

        const alreadyHas = Object.values(world.jobOffers).some(
          (o) =>
            o.managerId === manager.id &&
            o.targetId === picked.id &&
            o.status === 'PENDING',
        );
        if (!alreadyHas) {
          addJobOffer(world, {
            managerId: manager.id,
            targetType: 'CLUB',
            targetId: picked.id,
            targetName: `${picked.name} (Série ${picked.division})`,
            reason: world.seasonEnded ? 'FIM_TEMPORADA' : 'DESTAQUE',
            createdRound: world.currentRound,
            expiresRound: world.currentRound + 4,
            message: `Seu trabalho chamou atenção! O ${picked.name} convidou você para comandar o projeto.`,
          });
        }
      }

      // National team invite when prestige >= 58 and not currently coaching a national team
      if (!manager.nationalTeamId && manager.prestige >= 58 && availableNTs.length > 0) {
        const nt = rng.pick(availableNTs);
        const alreadyHasNT = Object.values(world.jobOffers).some(
          (o) =>
            o.managerId === manager.id &&
            o.targetType === 'NATIONAL_TEAM' &&
            o.status === 'PENDING',
        );
        if (!alreadyHasNT) {
          addJobOffer(world, {
            managerId: manager.id,
            targetType: 'NATIONAL_TEAM',
            targetId: nt.id,
            targetName: nt.name,
            reason: 'CONVITE_SELECAO',
            createdRound: world.currentRound,
            expiresRound: world.currentRound + 5,
            message: `Convite oficial! A federação convidou você para treinar a ${nt.name} (sem precisar sair do seu clube).`,
          });
        }
      }
    }
  }
}

function assignJobToManager(
  world: WorldState,
  managers: Record<string, Manager>,
  manager: Manager,
  offer: JobOffer,
): void {
  if (offer.targetType === 'CLUB') {
    const newClub = world.clubs[offer.targetId];
    if (!newClub) return;
    manager.clubId = newClub.id;
    newClub.boardConfidence = 75;
    manager.careerHistory.unshift({
      seasonYear: world.seasonYear,
      round: world.currentRound,
      text: `Assumiu o comando do ${newClub.name} (Série ${newClub.division}).`,
    });
    world.news.unshift({
      id: `news-hire-${offer.id}`,
      round: world.currentRound,
      seasonYear: world.seasonYear,
      category: 'BOARD',
      title: `${manager.name} é o novo técnico do ${newClub.name}!`,
      body: `Apresentado oficialmente pelo ${newClub.name}, ${manager.name} assume o elenco para a sequência da temporada.`,
      relatedClubIds: [newClub.id],
    });
  } else {
    const nt = world.nationalTeams[offer.targetId];
    if (!nt) return;
    if (manager.nationalTeamId && world.nationalTeams[manager.nationalTeamId]) {
      world.nationalTeams[manager.nationalTeamId]!.managerId = null;
    }
    manager.nationalTeamId = nt.id;
    nt.managerId = manager.id;
    manager.careerHistory.unshift({
      seasonYear: world.seasonYear,
      round: world.currentRound,
      text: `Assumiu o comando da ${nt.name}.`,
    });
    world.news.unshift({
      id: `news-hire-nt-${offer.id}`,
      round: world.currentRound,
      seasonYear: world.seasonYear,
      category: 'BOARD',
      title: `${manager.name} assume a ${nt.name}!`,
      body: `A confederação oficializou ${manager.name} como novo treinador da ${nt.name}.`,
    });
  }

  offer.status = 'ACCEPTED';

  // Cancel all other PENDING offers for this target from other managers, and same-type pending offers of this manager
  for (const other of Object.values(world.jobOffers)) {
    if (other.id === offer.id) continue;
    if (
      (other.status === 'PENDING' || other.status === 'ACCEPTED_PENDING') &&
      other.targetId === offer.targetId
    ) {
      other.status = 'CANCELLED';
      other.message = `Vaga preenchida por ${manager.name}.`;
    } else if (
      other.managerId === manager.id &&
      other.targetType === offer.targetType &&
      other.status === 'PENDING'
    ) {
      other.status = 'CANCELLED';
    }
  }
  void managers;
}

export function respondJobOffer(
  world: WorldState,
  managers: Record<string, Manager>,
  managerId: string,
  offerId: string,
  accept: boolean,
):
  | { ok: true; status: 'ACCEPTED' | 'ACCEPTED_PENDING' | 'REJECTED'; message: string }
  | { ok: false; reason: string } {
  const manager = managers[managerId];
  const offer = world.jobOffers[offerId];
  if (!manager || !offer || offer.managerId !== managerId) {
    return { ok: false, reason: 'Proposta de emprego não encontrada.' };
  }
  if (offer.status !== 'PENDING') {
    return { ok: false, reason: 'Esta proposta não está mais pendente.' };
  }

  if (!accept) {
    offer.status = 'REJECTED';
    return { ok: true, status: 'REJECTED', message: `Você recusou a proposta do ${offer.targetName}.` };
  }

  // Verify target isn't already taken by another human
  const occupied =
    offer.targetType === 'CLUB'
      ? Object.values(managers).some((m) => m.id !== managerId && m.clubId === offer.targetId)
      : Object.values(managers).some(
          (m) => m.id !== managerId && m.nationalTeamId === offer.targetId,
        );

  if (occupied) {
    offer.status = 'CANCELLED';
    return {
      ok: false,
      reason: `A vaga em ${offer.targetName} já foi assumida por outro técnico da sala.`,
    };
  }

  // Conflict C6: if another human manager also has an open offer (PENDING or ACCEPTED_PENDING) for the same target,
  // defer to round resolution by prestige!
  const hasHumanRivalForSameJob = Object.values(world.jobOffers).some(
    (other) =>
      other.id !== offer.id &&
      other.managerId !== managerId &&
      other.targetId === offer.targetId &&
      (other.status === 'PENDING' || other.status === 'ACCEPTED_PENDING'),
  );

  if (hasHumanRivalForSameJob) {
    offer.status = 'ACCEPTED_PENDING';
    return {
      ok: true,
      status: 'ACCEPTED_PENDING',
      message: `Outro técnico da sala também recebeu proposta de ${offer.targetName}! A diretoria decidirá na virada da rodada pelo maior prestígio.`,
    };
  }

  assignJobToManager(world, managers, manager, offer);
  return {
    ok: true,
    status: 'ACCEPTED',
    message: `Você assumiu o comando de ${offer.targetName}!`,
  };
}

/**
 * Conflict C6: Resolves ACCEPTED_PENDING job offers when multiple human managers want the same club/national team.
 * Priority: 1) Higher prestige, 2) More titlesWon, 3) Deterministic RNG.
 */
export function resolvePendingJobOfferConflicts(
  world: WorldState,
  managers: Record<string, Manager>,
  rng: Rng,
): void {
  const byTarget = new Map<string, JobOffer[]>();
  for (const offer of Object.values(world.jobOffers)) {
    if (offer.status === 'ACCEPTED_PENDING') {
      const arr = byTarget.get(offer.targetId) ?? [];
      arr.push(offer);
      byTarget.set(offer.targetId, arr);
    }
  }

  for (const [targetId, candidates] of byTarget.entries()) {
    const noise = new Map<string, number>();
    for (const c of candidates) {
      noise.set(c.id, rng.next());
    }

    candidates.sort((a, b) => {
      const mA = managers[a.managerId];
      const mB = managers[b.managerId];
      const pA = mA?.prestige ?? 0;
      const pB = mB?.prestige ?? 0;
      if (pB !== pA) return pB - pA;
      const tA = mA?.titlesWon ?? 0;
      const tB = mB?.titlesWon ?? 0;
      if (tB !== tA) return tB - tA;
      return (noise.get(b.id) ?? 0) - (noise.get(a.id) ?? 0);
    });

    const winnerOffer = candidates[0]!;
    const winnerMgr = managers[winnerOffer.managerId];
    if (!winnerMgr) continue;

    assignJobToManager(world, managers, winnerMgr, winnerOffer);

    if (candidates.length > 1) {
      const loserNames = candidates
        .slice(1)
        .map((c) => managers[c.managerId]?.name ?? '?')
        .join(', ');
      world.news.unshift({
        id: `news-c6-${targetId}-${world.currentRound}`,
        round: world.currentRound,
        seasonYear: world.seasonYear,
        category: 'BOARD',
        title: `Disputa de carreira: ${winnerMgr.name} assume ${winnerOffer.targetName}`,
        body: `Com maior prestígio (${winnerMgr.prestige}), ${winnerMgr.name} superou ${loserNames} pela vaga.`,
      });
    }
  }
}

export function resignNationalTeam(
  world: WorldState,
  manager: Manager,
): { ok: true } | { ok: false; reason: string } {
  if (!manager.nationalTeamId) {
    return { ok: false, reason: 'Você não comanda nenhuma seleção no momento.' };
  }
  const nt = world.nationalTeams[manager.nationalTeamId];
  if (nt) {
    nt.managerId = null;
  }
  manager.careerHistory.unshift({
    seasonYear: world.seasonYear,
    round: world.currentRound,
    text: `Deixou o comando da ${nt?.name ?? 'Seleção'}.`,
  });
  manager.nationalTeamId = null;
  return { ok: true };
}

export function resignClub(
  world: WorldState,
  managers: Record<string, Manager>,
  manager: Manager,
  rng: Rng,
): { ok: true; oldClubName: string; offersCreated: number } | { ok: false; reason: string } {
  if (!manager.clubId) {
    return { ok: false, reason: 'Você já está sem clube no momento.' };
  }
  const oldClub = world.clubs[manager.clubId];
  const oldClubId = manager.clubId;
  const oldClubName = oldClub?.name ?? 'clube anterior';

  manager.clubId = null;
  manager.ready = false;
  if (oldClub) {
    oldClub.boardConfidence = 75;
  }

  manager.careerHistory.unshift({
    seasonYear: world.seasonYear,
    round: world.currentRound,
    text: `Pediu demissão e encerrou o vínculo com o ${oldClubName}.`,
  });

  world.news.unshift({
    id: `news-resign-${world.seasonYear}-${world.currentRound}-${manager.id}`,
    round: world.currentRound,
    seasonYear: world.seasonYear,
    category: 'BOARD',
    title: `${manager.name} pede demissão do ${oldClubName}!`,
    body: `O técnico rescindiu contrato de forma amigável e já analisa novas propostas no mercado.`,
    relatedClubIds: [oldClubId],
  });

  // Cancel any old pending club offers and generate 4 fresh offers matching prestige
  for (const o of Object.values(world.jobOffers)) {
    if (o.managerId === manager.id && o.targetType === 'CLUB' && o.status === 'PENDING') {
      o.status = 'CANCELLED';
    }
  }

  const realistic = pickRealisticCareerCandidates(
    world,
    managers,
    manager,
    oldClub,
    'LATERAL_OR_RECOVERY',
    oldClubId,
  );

  const picks = rng.shuffle(realistic.slice(0, 14)).slice(0, 4);
  for (const target of picks) {
    addJobOffer(world, {
      managerId: manager.id,
      targetType: 'CLUB',
      targetId: target.id,
      targetName: `${target.name} (${target.leagueName ?? `Série ${target.division}`})`,
      reason: world.seasonEnded ? 'FIM_TEMPORADA' : 'DESTAQUE',
      createdRound: world.currentRound,
      expiresRound: world.currentRound + 8,
      message: `O ${target.name} abriu negociações e quer contratar você para comandar o elenco.`,
    });
  }

  return { ok: true, oldClubName, offersCreated: picks.length };
}
