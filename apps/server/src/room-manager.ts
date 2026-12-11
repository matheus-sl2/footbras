import type { WebSocket } from 'ws';
import type {
  ClientMessage,
  ClientRoomState,
  ClientStatePatch,
  ClubPackData,
  JobOffer,
  Manager,
  MatchSpeed,
  PublicManager,
  RoomState,
  ServerMessage,
  TransferOffer,
  WorldMode,
} from '@footbras/shared';
import { validateClubPack } from '@footbras/shared';
import {
  advanceToNextSeason,
  applyLiveMoveToSlot,
  applyLiveSubstitution,
  applyLiveSwapPositions,
  applyLiveTactics,
  autoCallUpNationalTeam,
  autoPickLineup,
  autoPickNationalLineup,
  cancelActiveSponsor,
  cancelTransferOffer,
  counterHumanTransferOffer,
  createRng,
  createWorldFromPack,
  ensureWorldManagementInitialized,
  finalizeRound,
  promoteYouthProspect,
  releasePlayerFromClub,
  releaseYouthProspect,
  resignClub,
  resignNationalTeam,
  respondHumanTransferOffer,
  respondJobOffer,
  returnLoanPlayerEarly,
  scoutYouthProspects,
  signSponsorOffer,
  simulateFullRoundInstant,
  startRoundLiveMatches,
  startStadiumUpgrade,
  stepMatchMinute,
  submitTransferOffer,
  upgradeYouthAcademy,
  validateLineupChange,
  validateNationalCallUp,
  validateNationalLineupChange,
} from '@footbras/engine';
import {
  generateRoomCode,
  generateSessionToken,
  hashPin,
  verifyPin,
} from './auth.js';
import type { RoomRepository } from './storage/repository.js';

interface SessionInfo {
  code: string;
  managerId: string;
}

const SPEED_RANK: Record<MatchSpeed, number> = {
  1: 1,
  2: 2,
  4: 3,
  INSTANT: 4,
};

const SPEED_INTERVAL_MS: Record<Exclude<MatchSpeed, 'INSTANT'>, number> = {
  1: 600,
  2: 280,
  4: 120,
};

export class RoomManager {
  private rooms = new Map<string, RoomState>();
  private sessions = new Map<string, SessionInfo>();
  private sockets = new Map<string, Map<string, WebSocket>>();
  private liveTimers = new Map<string, NodeJS.Timeout>();
  private saveTimers = new Map<string, NodeJS.Timeout>();
  private postMatchReady = new Map<string, Set<string>>();

  constructor(
    private repo: RoomRepository,
    private defaultPack: ClubPackData,
  ) {}

  async createRoom(params: {
    roomName?: string;
    hostName: string;
    hostPin: string;
    seed?: number;
    customPack?: ClubPackData;
    worldMode?: WorldMode;
    primaryLeagueName?: string;
  }): Promise<{ code: string; managerId: string; token: string }> {
    const cleanName = params.hostName.trim();
    const cleanPin = params.hostPin.trim();
    if (!cleanName || cleanPin.length < 4) {
      throw new Error('Informe seu nome e um PIN de pelo menos 4 dígitos.');
    }

    let packToUse = this.defaultPack;
    if (params.customPack) {
      const check = validateClubPack(params.customPack);
      if (!check.valid || !check.pack) {
        throw new Error(`Pacote JSON inválido: ${check.errors.slice(0, 3).join(' ')}`);
      }
      packToUse = {
        ...check.pack,
        foreignClubs:
          check.pack.foreignClubs !== undefined
            ? check.pack.foreignClubs
            : this.defaultPack.foreignClubs,
      };
    }

    let code = generateRoomCode();
    while (this.rooms.has(code) || (await this.repo.exists(code))) {
      code = generateRoomCode();
    }

    const seed = params.seed ?? Math.floor(Math.random() * 1_000_000) + 1;
    const world = createWorldFromPack(packToUse, seed, 2026, {
      worldMode: params.worldMode,
      primaryLeagueName: params.primaryLeagueName,
    });
    const managerId = `mgr-1-${Date.now()}`;
    const now = Date.now();

    const host: Manager = {
      id: managerId,
      name: cleanName,
      pinHash: hashPin(cleanPin, code),
      clubId: null,
      nationalTeamId: null,
      isHost: true,
      connected: false,
      ready: false,
      aiTakeover: false,
      preferredSpeed: 2,
      prestige: 50,
      titlesWon: 0,
      careerHistory: [],
    };

    const room: RoomState = {
      code,
      name: params.roomName?.trim() || `Liga ${cleanName}`,
      phase: 'LOBBY',
      createdAt: now,
      updatedAt: now,
      managers: { [managerId]: host },
      world,
      live: null,
    };

    this.rooms.set(code, room);
    await this.repo.save(room);

    const token = generateSessionToken();
    this.sessions.set(token, { code, managerId });

    return { code, managerId, token };
  }

  async getRoomSummary(code: string): Promise<{
    code: string;
    name: string;
    phase: RoomState['phase'];
    managers: Array<{ id: string; name: string; clubId: string | null }>;
  } | null> {
    const room = await this.getOrLoadRoom(code.toUpperCase());
    if (!room) return null;
    return {
      code: room.code,
      name: room.name,
      phase: room.phase,
      managers: Object.values(room.managers).map((m) => ({
        id: m.id,
        name: m.name,
        clubId: m.clubId,
      })),
    };
  }

  async joinRoom(params: {
    code: string;
    managerName: string;
    pin: string;
  }): Promise<{ code: string; managerId: string; token: string }> {
    const code = params.code.trim().toUpperCase();
    const cleanName = params.managerName.trim();
    const cleanPin = params.pin.trim();

    if (!cleanName || cleanPin.length < 4) {
      throw new Error('Informe seu nome e um PIN de pelo menos 4 dígitos.');
    }

    const room = await this.getOrLoadRoom(code);
    if (!room) {
      throw new Error('Sala não encontrada. Verifique o código.');
    }

    const existing = Object.values(room.managers).find(
      (m) => m.name.toLowerCase() === cleanName.toLowerCase(),
    );

    if (existing) {
      if (!verifyPin(cleanPin, code, existing.pinHash)) {
        throw new Error('PIN incorreto para esse técnico.');
      }
      const token = generateSessionToken();
      this.sessions.set(token, { code, managerId: existing.id });
      return { code, managerId: existing.id, token };
    }

    if (room.phase !== 'LOBBY') {
      throw new Error(
        'A temporada já começou. Entre usando o nome e PIN de um técnico já cadastrado na sala.',
      );
    }

    if (Object.keys(room.managers).length >= 8) {
      throw new Error('A sala atingiu o limite máximo de 8 técnicos.');
    }

    const managerId = `mgr-${Object.keys(room.managers).length + 1}-${Date.now()}`;
    const newManager: Manager = {
      id: managerId,
      name: cleanName,
      pinHash: hashPin(cleanPin, code),
      clubId: null,
      nationalTeamId: null,
      isHost: false,
      connected: false,
      ready: false,
      aiTakeover: false,
      preferredSpeed: 2,
      prestige: 50,
      titlesWon: 0,
      careerHistory: [],
    };

    room.managers[managerId] = newManager;
    room.updatedAt = Date.now();
    await this.repo.save(room);

    const token = generateSessionToken();
    this.sessions.set(token, { code, managerId });
    this.broadcastRoomState(room);

    return { code, managerId, token };
  }

  getSession(token: string): SessionInfo | undefined {
    return this.sessions.get(token);
  }

  async attachSocket(token: string, ws: WebSocket): Promise<SessionInfo | null> {
    const session = this.sessions.get(token);
    if (!session) return null;

    const room = await this.getOrLoadRoom(session.code);
    if (!room) return null;

    const manager = room.managers[session.managerId];
    if (!manager) return null;

    let roomSockets = this.sockets.get(room.code);
    if (!roomSockets) {
      roomSockets = new Map();
      this.sockets.set(room.code, roomSockets);
    }

    const prevSocket = roomSockets.get(manager.id);
    if (prevSocket && prevSocket !== ws && prevSocket.readyState === 1) {
      this.sendToSocket(prevSocket, {
        type: 'error',
        code: 'SESSION_REPLACED',
        message: 'Você entrou nesta sala em outra aba.',
      });
      prevSocket.close(4001, 'Session replaced');
    }

    roomSockets.set(manager.id, ws);
    manager.connected = true;

    if (room.phase === 'MATCHDAY_LIVE' && room.live) {
      room.live.effectiveSpeed = this.computeEffectiveSpeed(room);
      this.restartLiveTimer(room);
    }

    // Full sync ONLY to the connecting socket; lightweight patch to other peers already in the room!
    this.sendToSocket(ws, {
      type: 'state:sync',
      state: this.buildClientRoomState(room, manager.id),
    });
    for (const [peerId, peerWs] of roomSockets.entries()) {
      if (peerId !== manager.id && peerWs.readyState === 1) {
        this.sendToSocket(peerWs, {
          type: 'state:patch',
          patch: {
            managers: this.buildPublicManagers(room),
            ...(room.live ? { live: room.live } : {}),
          },
        });
      }
    }
    return session;
  }

  detachSocket(code: string, managerId: string, ws: WebSocket): void {
    const roomSockets = this.sockets.get(code);
    if (!roomSockets) return;
    if (roomSockets.get(managerId) !== ws) return;

    roomSockets.delete(managerId);
    const room = this.rooms.get(code);
    if (room && room.managers[managerId]) {
      room.managers[managerId]!.connected = false;
      this.broadcastPatch(room, { managers: true });
    }
  }

  async handleMessage(
    code: string,
    managerId: string,
    msg: ClientMessage,
  ): Promise<void> {
    if (msg.type === 'ping') {
      const ws = this.sockets.get(code)?.get(managerId);
      if (ws) this.sendToSocket(ws, { type: 'pong' });
      return;
    }

    const room = await this.getOrLoadRoom(code);
    if (!room) return;
    const manager = room.managers[managerId];
    if (!manager) return;

    switch (msg.type) {
      case 'lobby:select_club': {
        if (room.phase !== 'LOBBY') {
          return this.sendError(code, managerId, 'INVALID_PHASE', 'Escolha de clube só ocorre no lobby.');
        }
        const club = room.world.clubs[msg.clubId];
        if (!club || club.isForeign) {
          return this.sendError(code, managerId, 'CLUB_NOT_FOUND', 'Clube brasileiro não encontrado.');
        }
        const takenBy = Object.values(room.managers).find(
          (m) => m.id !== managerId && m.clubId === msg.clubId,
        );
        if (takenBy) {
          return this.sendError(
            code,
            managerId,
            'CLUB_TAKEN',
            `O clube ${club.name} já foi escolhido por ${takenBy.name}.`,
          );
        }
        manager.clubId = msg.clubId;
        this.patchAndScheduleSave(room, { managers: true });
        break;
      }

      case 'lobby:start_game': {
        if (!manager.isHost) {
          return this.sendError(code, managerId, 'NOT_HOST', 'Apenas o criador da sala pode iniciar.');
        }
        if (room.phase !== 'LOBBY') return;
        const missing = Object.values(room.managers).filter((m) => !m.clubId);
        if (missing.length > 0) {
          return this.sendError(
            code,
            managerId,
            'MISSING_CLUB',
            `Aguardando escolha de clube: ${missing.map((m) => m.name).join(', ')}.`,
          );
        }
        room.phase = 'BETWEEN_ROUNDS';
        for (const m of Object.values(room.managers)) {
          m.ready = false;
          if (m.clubId && m.careerHistory.length === 0) {
            const c = room.world.clubs[m.clubId];
            if (c) {
              m.careerHistory.push({
                seasonYear: room.world.seasonYear,
                round: 1,
                text: `Iniciou a carreira no ${c.name} (Série ${c.division}).`,
              });
            }
          }
        }
        this.patchAndScheduleSave(room, { phase: true, managers: true });
        break;
      }

      case 'club:update_lineup': {
        if (!manager.clubId || room.phase !== 'BETWEEN_ROUNDS') return;
        const club = room.world.clubs[manager.clubId];
        if (!club) return;
        const validation = validateLineupChange(
          club,
          room.world.players,
          msg.lineup,
          msg.bench,
        );
        if (!validation.ok) {
          return this.sendError(code, managerId, 'INVALID_LINEUP', validation.reason);
        }
        club.lineup = [...msg.lineup];
        club.bench = [...msg.bench];
        manager.ready = false;
        this.patchAndScheduleSave(room, { clubIds: [club.id], managers: true });
        break;
      }

      case 'club:auto_lineup': {
        if (!manager.clubId || room.phase !== 'BETWEEN_ROUNDS') return;
        const club = room.world.clubs[manager.clubId];
        if (!club) return;
        const picked = autoPickLineup(club, room.world.players);
        club.lineup = picked.lineup;
        club.bench = picked.bench;
        this.patchAndScheduleSave(room, { clubIds: [club.id] });
        break;
      }

      case 'club:save_preset': {
        if (!manager.clubId || room.phase !== 'BETWEEN_ROUNDS') return;
        const club = room.world.clubs[manager.clubId];
        if (!club) return;
        club.savedPreset = {
          lineup: [...club.lineup],
          bench: [...club.bench],
          tactics: { ...club.tactics },
        };
        this.sendToast(
          code,
          managerId,
          'success',
          `⭐ Escalação predefinida salva (${club.tactics.formation})!`,
        );
        this.patchAndScheduleSave(room, { clubIds: [club.id] });
        break;
      }

      case 'club:load_preset': {
        if (!manager.clubId || room.phase !== 'BETWEEN_ROUNDS') return;
        const club = room.world.clubs[manager.clubId];
        if (!club) return;
        if (!club.savedPreset) {
          return this.sendError(
            code,
            managerId,
            'NO_PRESET',
            'Você ainda não salvou uma escalação predefinida.',
          );
        }
        const preset = club.savedPreset;
        club.tactics = { ...preset.tactics };

        const keptLineup = preset.lineup.filter((id) => {
          const p = room.world.players[id];
          return p && p.clubId === club.id;
        });
        const keptBench = preset.bench.filter((id) => {
          const p = room.world.players[id];
          return p && p.clubId === club.id && !keptLineup.includes(id);
        });

        if (keptLineup.length < 11) {
          const used = new Set([...keptLineup, ...keptBench]);
          const extras = Object.values(room.world.players)
            .filter(
              (p) =>
                p.clubId === club.id &&
                !used.has(p.id) &&
                p.suspendedMatches === 0 &&
                p.injuredMatches === 0,
            )
            .sort((a, b) => b.strength - a.strength);
          while (keptLineup.length < 11 && keptBench.length > 0) {
            keptLineup.push(keptBench.shift()!);
          }
          for (const ex of extras) {
            if (keptLineup.length >= 11) break;
            keptLineup.push(ex.id);
          }
        }

        club.lineup = keptLineup.slice(0, 11);
        club.bench = keptBench.slice(0, 8);
        manager.ready = false;
        this.sendToast(
          code,
          managerId,
          'success',
          `📋 Escalação predefinida carregada (${club.tactics.formation})!`,
        );
        this.patchAndScheduleSave(room, { clubIds: [club.id], managers: true });
        break;
      }

      case 'club:update_tactics': {
        if (!manager.clubId || room.phase !== 'BETWEEN_ROUNDS') return;
        const club = room.world.clubs[manager.clubId];
        if (!club) return;
        const formationChanged = club.tactics.formation !== msg.tactics.formation;
        club.tactics = { ...msg.tactics };
        if (formationChanged) {
          const picked = autoPickLineup(club, room.world.players);
          club.lineup = picked.lineup;
          club.bench = picked.bench;
        }
        this.patchAndScheduleSave(room, { clubIds: [club.id] });
        break;
      }

      case 'club:set_ticket_price': {
        if (!manager.clubId || room.phase !== 'BETWEEN_ROUNDS') return;
        const club = room.world.clubs[manager.clubId];
        if (!club) return;
        club.ticketPrice = Math.max(10, Math.min(300, Math.round(msg.ticketPrice)));
        this.patchAndScheduleSave(room, { clubIds: [club.id] });
        break;
      }

      case 'club:upgrade_stadium': {
        if (!manager.clubId || room.phase !== 'BETWEEN_ROUNDS') return;
        const res = startStadiumUpgrade(
          room.world,
          manager.clubId,
          msg.upgradeType,
          msg.seatsToAdd,
        );
        if (!res.ok) {
          return this.sendError(code, managerId, 'STADIUM_UPGRADE_FAILED', res.reason);
        }
        this.sendToast(
          code,
          managerId,
          'success',
          `Obra iniciada: ${res.description}!`,
        );
        this.patchAndScheduleSave(room, { clubIds: [manager.clubId], news: true });
        break;
      }

      case 'club:sign_sponsor': {
        if (!manager.clubId || room.phase !== 'BETWEEN_ROUNDS') return;
        const res = signSponsorOffer(room.world, manager.clubId, msg.sponsorOfferId);
        if (!res.ok) {
          return this.sendError(code, managerId, 'SPONSOR_FAILED', res.reason);
        }
        this.sendToast(
          code,
          managerId,
          'success',
          `Patrocínio assinado com ${res.sponsorName}! Luvas creditadas no caixa.`,
        );
        this.patchAndScheduleSave(room, { clubIds: [manager.clubId], news: true });
        break;
      }

      case 'club:cancel_sponsor': {
        if (!manager.clubId || room.phase !== 'BETWEEN_ROUNDS') return;
        const rng = createRng(
          room.world.seed + room.world.seasonYear * 997 + room.world.currentRound * 37 + Date.now() % 997,
        );
        const res = cancelActiveSponsor(room.world, manager.clubId, rng);
        if (!res.ok) {
          return this.sendError(code, managerId, 'SPONSOR_CANCEL_FAILED', res.reason);
        }
        this.sendToast(
          code,
          managerId,
          'info',
          'Contrato de patrocínio rescindido. Novas propostas recebidas.',
        );
        this.patchAndScheduleSave(room, { clubIds: [manager.clubId], news: true });
        break;
      }

      case 'club:upgrade_youth_academy': {
        if (!manager.clubId || room.phase !== 'BETWEEN_ROUNDS') return;
        const rng = createRng(
          room.world.seed + room.world.seasonYear * 311 + room.world.currentRound * 19 + (Date.now() % 1000),
        );
        const res = upgradeYouthAcademy(room.world, manager.clubId, rng);
        if (!res.ok) {
          return this.sendError(code, managerId, 'YOUTH_UPGRADE_FAILED', res.reason);
        }
        this.sendToast(
          code,
          managerId,
          'success',
          `Categorias de base evoluídas para Nível ${res.newLevel} (${res.label})!`,
        );
        this.patchAndScheduleSave(room, { clubIds: [manager.clubId], news: true });
        break;
      }

      case 'club:scout_youth': {
        if (!manager.clubId || room.phase !== 'BETWEEN_ROUNDS') return;
        const rng = createRng(
          room.world.seed + room.world.seasonYear * 733 + room.world.currentRound * 53 + (Date.now() % 1000),
        );
        const res = scoutYouthProspects(room.world, manager.clubId, rng);
        if (!res.ok) {
          return this.sendError(code, managerId, 'YOUTH_SCOUT_FAILED', res.reason);
        }
        this.sendToast(
          code,
          managerId,
          'success',
          `Peneira concluída! ${res.added.length} nova(s) promessa(s) chegaram à base.`,
        );
        this.patchAndScheduleSave(room, { clubIds: [manager.clubId] });
        break;
      }

      case 'club:promote_youth': {
        if (!manager.clubId || room.phase !== 'BETWEEN_ROUNDS') return;
        const res = promoteYouthProspect(room.world, manager.clubId, msg.prospectId);
        if (!res.ok) {
          return this.sendError(code, managerId, 'YOUTH_PROMOTE_FAILED', res.reason);
        }
        this.sendToast(
          code,
          managerId,
          'success',
          `${res.player.name} (${res.player.position}, Força ${res.player.strength}) promovido ao profissional!`,
        );
        this.patchAndScheduleSave(room, {
          clubIds: [manager.clubId],
          playerIds: [res.player.id],
          news: true,
        });
        break;
      }

      case 'club:release_youth': {
        if (!manager.clubId || room.phase !== 'BETWEEN_ROUNDS') return;
        const res = releaseYouthProspect(room.world, manager.clubId, msg.prospectId);
        if (!res.ok) {
          return this.sendError(code, managerId, 'YOUTH_RELEASE_FAILED', res.reason);
        }
        this.sendToast(code, managerId, 'info', 'Jovem dispensado das categorias de base.');
        this.patchAndScheduleSave(room, { clubIds: [manager.clubId] });
        break;
      }

      case 'club:set_training': {
        if (!manager.clubId || room.phase !== 'BETWEEN_ROUNDS') return;
        const club = room.world.clubs[manager.clubId];
        if (!club) return;
        const allowed = ['EQUILIBRADO', 'FISICO', 'ATAQUE', 'DEFESA', 'JOVENS'] as const;
        if (!allowed.includes(msg.focus)) return;
        club.trainingFocus = msg.focus;
        this.patchAndScheduleSave(room, { clubIds: [club.id] });
        break;
      }

      case 'club:set_roles': {
        if (!manager.clubId || room.phase !== 'BETWEEN_ROUNDS') return;
        const club = room.world.clubs[manager.clubId];
        if (!club) return;
        if (msg.captainId !== undefined) {
          if (msg.captainId === null) {
            club.captainId = null;
          } else {
            const cap = room.world.players[msg.captainId];
            if (!cap || cap.clubId !== club.id) {
              return this.sendError(code, managerId, 'INVALID_ROLE', 'Capitão inválido.');
            }
            club.captainId = cap.id;
          }
        }
        if (msg.penaltyTakerId !== undefined) {
          if (msg.penaltyTakerId === null) {
            club.penaltyTakerId = null;
          } else {
            const pen = room.world.players[msg.penaltyTakerId];
            if (!pen || pen.clubId !== club.id) {
              return this.sendError(code, managerId, 'INVALID_ROLE', 'Batedor de pênaltis inválido.');
            }
            club.penaltyTakerId = pen.id;
          }
        }
        this.patchAndScheduleSave(room, { clubIds: [club.id] });
        break;
      }

      case 'transfer:make_offer': {
        if (!manager.clubId || room.phase !== 'BETWEEN_ROUNDS') return;
        const res = submitTransferOffer(room.world, room.managers, {
          fromClubId: manager.clubId,
          playerId: msg.playerId,
          amount: msg.amount,
          offeredSalary: msg.offeredSalary,
          offerType: msg.offerType,
          loanRounds: msg.loanRounds,
          wageSharePct: msg.wageSharePct,
          swapPlayerIds: msg.swapPlayerIds,
        });
        if (!res.ok) {
          return this.sendError(code, managerId, 'OFFER_REJECTED', res.reason);
        }

        const isLoan = (res.offer.offerType ?? 'BUY') === 'LOAN';
        this.sendToast(
          code,
          managerId,
          'success',
          res.offer.targetType === 'HUMAN_CLUB'
            ? isLoan
              ? 'Proposta de empréstimo enviada ao clube do seu amigo!'
              : 'Proposta enviada ao clube do seu amigo!'
            : isLoan
              ? 'Proposta de empréstimo registrada! Será avaliada na virada da rodada.'
              : 'Proposta registrada! Será avaliada na virada da rodada.',
        );

        for (const uid of res.unreadyManagerIds) {
          this.sendToast(
            code,
            uid,
            'warning',
            isLoan
              ? 'Você recebeu uma proposta de empréstimo por um jogador seu! Seu "Pronto" foi desmarcado para você analisar.'
              : 'Você recebeu uma proposta por um jogador seu! Seu "Pronto" foi desmarcado para você analisar.',
          );
        }

        this.patchAndScheduleSave(room, {
          clubIds: [manager.clubId],
          offers: true,
          managers: res.unreadyManagerIds.length > 0,
        });
        break;
      }

      case 'transfer:cancel_offer': {
        if (!manager.clubId || room.phase !== 'BETWEEN_ROUNDS') return;
        const res = cancelTransferOffer(room.world, msg.offerId, manager.clubId);
        if (!res.ok) {
          return this.sendError(code, managerId, 'CANCEL_FAILED', res.reason);
        }
        this.sendToast(code, managerId, 'info', 'Proposta cancelada e saldo liberado.');
        this.patchAndScheduleSave(room, { clubIds: [manager.clubId], offers: true });
        break;
      }

      case 'transfer:counter_offer': {
        if (!manager.clubId || room.phase !== 'BETWEEN_ROUNDS') return;
        const res = counterHumanTransferOffer(
          room.world,
          room.managers,
          msg.offerId,
          manager.clubId,
          msg.amount,
        );
        if (!res.ok) {
          return this.sendError(code, managerId, 'COUNTER_FAILED', res.reason);
        }
        const offer = res.offer;
        this.sendToast(code, managerId, 'success', 'Contra-proposta enviada!');
        const otherClubId =
          offer.fromClubId === manager.clubId ? offer.toClubId : offer.fromClubId;
        const otherMgr = Object.values(room.managers).find(
          (m) => m.clubId === otherClubId,
        );
        if (otherMgr) {
          const playerName = room.world.players[offer.playerId]?.name ?? 'jogador';
          this.sendToast(
            code,
            otherMgr.id,
            'warning',
            `Você recebeu uma contra-proposta por ${playerName} (R$ ${offer.amount.toLocaleString('pt-BR')})!`,
          );
        }
        const affectedClubs = [offer.fromClubId];
        if (offer.toClubId) affectedClubs.push(offer.toClubId);
        this.patchAndScheduleSave(room, {
          clubIds: affectedClubs,
          offers: true,
          managers: res.unreadyManagerIds.length > 0,
        });
        break;
      }

      case 'transfer:respond_offer': {
        if (!manager.clubId || room.phase !== 'BETWEEN_ROUNDS') return;
        const targetOffer = room.world.offers[msg.offerId];
        const res = respondHumanTransferOffer(
          room.world,
          room.managers,
          msg.offerId,
          manager.clubId,
          msg.accept,
        );
        if (!res.ok) {
          return this.sendError(code, managerId, 'RESPOND_FAILED', res.reason);
        }
        const affectedClubs = new Set<string>([manager.clubId]);
        const affectedPlayers: string[] = [];
        if (targetOffer) {
          affectedClubs.add(targetOffer.fromClubId);
          if (targetOffer.toClubId) affectedClubs.add(targetOffer.toClubId);
          affectedPlayers.push(targetOffer.playerId);
          if (targetOffer.swapPlayerIds) {
            affectedPlayers.push(...targetOffer.swapPlayerIds);
          }
        }
        for (const cancelled of res.cancelledCompetingOffers) {
          affectedClubs.add(cancelled.fromClubId);
          const otherMgr = Object.values(room.managers).find(
            (m) => m.clubId === cancelled.fromClubId,
          );
          if (otherMgr) {
            this.sendToast(
              code,
              otherMgr.id,
              'warning',
              cancelled.resolutionNote ?? 'Outro clube fechou a contratação antes.',
            );
          }
        }
        for (const uid of res.unreadyManagerIds) {
          this.sendToast(
            code,
            uid,
            'warning',
            'Você negociou um titular! Seu "Pronto" foi desmarcado para ajustar a escalação.',
          );
        }
        this.patchAndScheduleSave(room, {
          clubIds: [...affectedClubs],
          playerIds: affectedPlayers,
          offers: true,
          managers: res.unreadyManagerIds.length > 0,
          news: true,
        });
        break;
      }

      case 'transfer:toggle_list': {
        if (!manager.clubId || room.phase !== 'BETWEEN_ROUNDS') return;
        const player = room.world.players[msg.playerId];
        if (!player || player.clubId !== manager.clubId) return;
        if (player.loan) {
          return this.sendError(
            code,
            managerId,
            'PLAYER_ON_LOAN',
            'Jogadores emprestados não podem ser colocados à venda.',
          );
        }
        player.listedForSale = msg.listed;
        player.listedSinceRound = msg.listed ? room.world.currentRound : undefined;
        this.patchAndScheduleSave(room, { playerIds: [player.id] });
        break;
      }

      case 'transfer:release_player': {
        if (!manager.clubId || room.phase !== 'BETWEEN_ROUNDS') return;
        const res = releasePlayerFromClub(
          room.world,
          room.managers,
          msg.playerId,
          manager.clubId,
        );
        if (!res.ok) {
          return this.sendError(code, managerId, 'RELEASE_FAILED', res.reason);
        }
        this.sendToast(
          code,
          managerId,
          'info',
          `${res.playerName} foi liberado do clube e agora está livre no mercado.`,
        );
        this.patchAndScheduleSave(room, {
          clubIds: [manager.clubId],
          playerIds: [msg.playerId],
          offers: true,
          managers: true,
          news: true,
        });
        break;
      }

      case 'transfer:return_loan': {
        if (!manager.clubId || room.phase !== 'BETWEEN_ROUNDS') return;
        const parentClubId = room.world.players[msg.playerId]?.loan?.parentClubId;
        const res = returnLoanPlayerEarly(
          room.world,
          room.managers,
          msg.playerId,
          manager.clubId,
        );
        if (!res.ok) {
          return this.sendError(code, managerId, 'LOAN_RETURN_FAILED', res.reason);
        }
        this.sendToast(
          code,
          managerId,
          'info',
          `Jogador devolvido antecipadamente ao ${res.parentClubName}.`,
        );
        this.patchAndScheduleSave(room, {
          clubIds: parentClubId ? [manager.clubId, parentClubId] : [manager.clubId],
          playerIds: [msg.playerId],
          managers: true,
          news: true,
        });
        break;
      }

      case 'career:respond_job_offer': {
        if (room.phase !== 'BETWEEN_ROUNDS' && room.phase !== 'POST_MATCH') return;
        const res = respondJobOffer(
          room.world,
          room.managers,
          managerId,
          msg.offerId,
          msg.accept,
        );
        if (!res.ok) {
          return this.sendError(code, managerId, 'JOB_OFFER_FAILED', res.reason);
        }
        this.sendToast(
          code,
          managerId,
          res.status === 'ACCEPTED'
            ? 'success'
            : res.status === 'ACCEPTED_PENDING'
              ? 'warning'
              : 'info',
          res.message,
        );
        this.patchAndScheduleSave(room, {
          managers: true,
          jobOffers: true,
          nationalTeamIds: Object.keys(room.world.nationalTeams),
          news: true,
        });
        break;
      }

      case 'career:resign_club': {
        if (room.phase !== 'BETWEEN_ROUNDS' && room.phase !== 'POST_MATCH') return;
        const oldClubId = manager.clubId;
        const rng = createRng(
          room.world.seed + room.world.seasonYear * 733 + room.world.currentRound * 29 + Date.now() % 1000,
        );
        const res = resignClub(room.world, room.managers, manager, rng);
        if (!res.ok) {
          return this.sendError(code, managerId, 'RESIGN_CLUB_FAILED', res.reason);
        }
        this.sendToast(
          code,
          managerId,
          'info',
          `Você rescindiu com o ${res.oldClubName}. ${res.offersCreated} novas propostas de clubes chegaram!`,
        );
        this.patchAndScheduleSave(room, {
          managers: true,
          clubIds: oldClubId ? [oldClubId] : [],
          jobOffers: true,
          news: true,
        });
        break;
      }

      case 'career:resign_national_team': {
        if (room.phase !== 'BETWEEN_ROUNDS') return;
        const oldNtId = manager.nationalTeamId;
        const res = resignNationalTeam(room.world, manager);
        if (!res.ok) {
          return this.sendError(code, managerId, 'RESIGN_FAILED', res.reason);
        }
        this.sendToast(code, managerId, 'info', 'Você deixou o comando da Seleção.');
        this.patchAndScheduleSave(room, {
          managers: true,
          nationalTeamIds: oldNtId ? [oldNtId] : [],
          news: true,
        });
        break;
      }

      case 'national:auto_call_up': {
        if (!manager.nationalTeamId || room.phase !== 'BETWEEN_ROUNDS') return;
        const nt = room.world.nationalTeams[manager.nationalTeamId];
        if (!nt) return;
        autoCallUpNationalTeam(nt, room.world.players);
        this.sendToast(code, managerId, 'success', 'Convocação automática atualizada!');
        this.patchAndScheduleSave(room, { nationalTeamIds: [nt.id] });
        break;
      }

      case 'national:call_up': {
        if (!manager.nationalTeamId || room.phase !== 'BETWEEN_ROUNDS') return;
        const nt = room.world.nationalTeams[manager.nationalTeamId];
        if (!nt) return;
        const check = validateNationalCallUp(nt, room.world.players, msg.squadPlayerIds);
        if (!check.ok) {
          return this.sendError(code, managerId, 'INVALID_CALLUP', check.reason);
        }
        nt.squadPlayerIds = [...msg.squadPlayerIds];
        const squadSet = new Set(nt.squadPlayerIds);
        if (!nt.lineup.every((id) => squadSet.has(id))) {
          autoCallUpNationalTeam(nt, room.world.players);
        }
        this.patchAndScheduleSave(room, { nationalTeamIds: [nt.id] });
        break;
      }

      case 'national:update_lineup': {
        if (!manager.nationalTeamId || room.phase !== 'BETWEEN_ROUNDS') return;
        const nt = room.world.nationalTeams[manager.nationalTeamId];
        if (!nt) return;
        const check = validateNationalLineupChange(
          nt,
          room.world.players,
          msg.lineup,
          msg.bench,
        );
        if (!check.ok) {
          return this.sendError(code, managerId, 'INVALID_LINEUP', check.reason);
        }
        nt.lineup = [...msg.lineup];
        nt.bench = [...msg.bench];
        this.patchAndScheduleSave(room, { nationalTeamIds: [nt.id] });
        break;
      }

      case 'national:update_tactics': {
        if (!manager.nationalTeamId || room.phase !== 'BETWEEN_ROUNDS') return;
        const nt = room.world.nationalTeams[manager.nationalTeamId];
        if (!nt) return;
        const formationChanged = nt.tactics.formation !== msg.tactics.formation;
        nt.tactics = { ...msg.tactics };
        if (formationChanged) {
          const picked = autoPickNationalLineup(nt, room.world.players);
          nt.lineup = picked.lineup;
          nt.bench = picked.bench;
        }
        this.patchAndScheduleSave(room, { nationalTeamIds: [nt.id] });
        break;
      }

      case 'round:toggle_ready': {
        if (room.phase !== 'BETWEEN_ROUNDS') return;
        if (msg.ready && manager.clubId) {
          const club = room.world.clubs[manager.clubId];
          if (club) {
            const invalidNames = [...club.lineup, ...club.bench]
              .map((id) => room.world.players[id])
              .filter((p): p is NonNullable<typeof p> => Boolean(p) && (p.suspendedMatches > 0 || p.injuredMatches > 0))
              .map((p) => p.name);
            if (invalidNames.length > 0) {
              manager.ready = false;
              this.patchAndScheduleSave(room, { managers: true });
              return this.sendError(
                code,
                managerId,
                'UNAVAILABLE_IN_LINEUP',
                `Substitua antes de jogar: ${invalidNames.join(', ')} (suspenso/lesionado).`,
              );
            }
          }
        }
        manager.ready = msg.ready;
        if (this.areAllActiveManagersReady(room)) {
          await this.startLiveMatchday(room);
        } else {
          this.patchAndScheduleSave(room, { managers: true });
        }
        break;
      }

      case 'round:force_advance': {
        if (!manager.isHost || room.phase !== 'BETWEEN_ROUNDS') return;
        await this.startLiveMatchday(room);
        break;
      }

      case 'round:quick_simulate': {
        if (!manager.isHost) {
          return this.sendError(
            code,
            managerId,
            'NOT_HOST',
            'Apenas o criador da sala pode simular rodadas ou campeonatos.',
          );
        }
        if (room.phase !== 'BETWEEN_ROUNDS') return;
        if (room.world.seasonEnded) {
          return this.sendError(
            code,
            managerId,
            'SEASON_ENDED',
            'A temporada já terminou.',
          );
        }

        const isEurope = room.world.worldMode === 'EUROPE';
        if (msg.mode === 'SKIP_STATE' && (isEurope || room.world.currentRound > 9)) {
          return this.sendError(
            code,
            managerId,
            'STATE_ALREADY_DONE',
            'Os campeonatos estaduais já foram concluídos nesta temporada.',
          );
        }

        const startRound = room.world.currentRound;
        let roundsSimulated = 0;
        let lastMatches: Record<string, import('@footbras/shared').MatchLiveState> = {};
        let lastRoundNum = startRound;

        const shouldContinue = (): boolean => {
          if (room.world.seasonEnded) return false;
          if (roundsSimulated >= 100) return false;
          switch (msg.mode) {
            case 'CURRENT_ROUND':
              return roundsSimulated < 1;
            case 'SKIP_STATE':
              return room.world.currentRound <= 9;
            case 'NEXT_5_ROUNDS':
              return roundsSimulated < 5;
            case 'REST_OF_SEASON':
              return true;
          }
        };

        while (shouldContinue()) {
          lastRoundNum = room.world.currentRound;
          const rng = createRng(
            room.world.seed + room.world.seasonYear * 10_000 + lastRoundNum * 37,
          );
          lastMatches = simulateFullRoundInstant(room.world, room.managers, rng);
          roundsSimulated++;
        }

        for (const m of Object.values(room.managers)) {
          m.ready = false;
        }

        if (room.world.seasonEnded) {
          room.live = {
            matches: lastMatches,
            pausedBy: [],
            halftimePaused: false,
            halftimeReadyManagerIds: [],
            effectiveSpeed: 'INSTANT',
            playerEnergies: {},
          };
          room.phase = 'POST_MATCH';
        } else {
          room.live = null;
          room.phase = 'BETWEEN_ROUNDS';
        }

        await this.persistAndBroadcast(room);

        // Send tailored toast to every manager
        for (const m of Object.values(room.managers)) {
          if (msg.mode === 'CURRENT_ROUND' && m.clubId) {
            const myMatch = Object.values(lastMatches).find(
              (mt) =>
                !mt.isNationalMatch &&
                (mt.home.clubId === m.clubId || mt.away.clubId === m.clubId),
            );
            if (myMatch) {
              const hName = room.world.clubs[myMatch.home.clubId]?.shortName ?? 'CAS';
              const aName = room.world.clubs[myMatch.away.clubId]?.shortName ?? 'FOR';
              this.sendToast(
                code,
                m.id,
                'info',
                `⚡ Rodada ${lastRoundNum} simulada! ${hName} ${myMatch.homeGoals} x ${myMatch.awayGoals} ${aName}`,
              );
              continue;
            }
          }
          const summaryMsg =
            msg.mode === 'SKIP_STATE'
              ? `⚡ Estaduais simulados (${roundsSimulated} rodadas)! Brasileirão pronto para começar.`
              : msg.mode === 'REST_OF_SEASON'
                ? `⚡ Restante da temporada simulado (${roundsSimulated} rodadas)! Confira os campeões.`
                : msg.mode === 'NEXT_5_ROUNDS'
                  ? `⚡ ${roundsSimulated} rodada(s) simulada(s) rapidamente!`
                  : `⚡ Rodada ${lastRoundNum} simulada instantaneamente!`;
          this.sendToast(code, m.id, 'info', summaryMsg);
        }
        break;
      }

      case 'manager:set_ai_takeover': {
        if (!manager.isHost) return;
        const target = room.managers[msg.targetManagerId];
        if (!target || target.isHost) return;
        target.aiTakeover = msg.enabled;
        if (msg.enabled) {
          target.ready = true;
        }
        if (room.phase === 'BETWEEN_ROUNDS' && this.areAllActiveManagersReady(room)) {
          await this.startLiveMatchday(room);
          return;
        }
        if (room.phase === 'MATCHDAY_LIVE' && room.live) {
          room.live.pausedBy = room.live.pausedBy.filter((id) => id !== target.id);
          if (msg.enabled && !room.live.halftimeReadyManagerIds.includes(target.id)) {
            room.live.halftimeReadyManagerIds.push(target.id);
          }
          this.checkHalftimeResume(room);
          this.restartLiveTimer(room);
        }
        await this.persistAndBroadcast(room);
        break;
      }

      case 'manager:remove': {
        if (!manager.isHost) {
          return this.sendError(
            code,
            managerId,
            'NOT_HOST',
            'Apenas o criador da sala pode excluir técnicos.',
          );
        }
        const target = room.managers[msg.targetManagerId];
        if (!target) {
          return this.sendError(
            code,
            managerId,
            'MANAGER_NOT_FOUND',
            'Técnico não encontrado na sala.',
          );
        }
        if (target.isHost) {
          return this.sendError(
            code,
            managerId,
            'CANNOT_REMOVE_HOST',
            'Não é possível excluir o criador da sala.',
          );
        }

        // Release national team if any
        if (target.nationalTeamId && room.world.nationalTeams?.[target.nationalTeamId]) {
          room.world.nationalTeams[target.nationalTeamId]!.managerId = null;
        }

        // Cancel open job offers for this manager
        for (const jo of Object.values(room.world.jobOffers ?? {})) {
          if (
            jo.managerId === target.id &&
            (jo.status === 'PENDING' || jo.status === 'ACCEPTED_PENDING')
          ) {
            jo.status = 'CANCELLED';
          }
        }

        // Cancel pending transfer offers sent by or targeted at target's human club and refund reservedFunds
        if (target.clubId) {
          for (const offer of Object.values(room.world.offers)) {
            if (
              offer.status === 'PENDING' &&
              (offer.fromClubId === target.clubId ||
                (offer.targetType === 'HUMAN_CLUB' && offer.toClubId === target.clubId))
            ) {
              const buyer = room.world.clubs[offer.fromClubId];
              if (buyer) {
                buyer.reservedFunds = Math.max(0, buyer.reservedFunds - offer.amount);
              }
              offer.status = 'CANCELLED';
              offer.resolvedRound = room.world.currentRound;
              offer.resolutionNote = `Cancelada porque ${target.name} foi removido da sala.`;
            }
          }
        }

        this.postMatchReady.get(room.code)?.delete(target.id);
        delete room.managers[target.id];

        // Invalidate all session tokens for removed manager
        for (const [tok, info] of this.sessions.entries()) {
          if (info.code === room.code && info.managerId === target.id) {
            this.sessions.delete(tok);
          }
        }

        // Disconnect target WebSocket cleanly with KICKED error
        const roomSockets = this.sockets.get(room.code);
        const targetWs = roomSockets?.get(target.id);
        if (targetWs) {
          roomSockets!.delete(target.id);
          if (targetWs.readyState === 1) {
            this.sendToSocket(targetWs, {
              type: 'error',
              code: 'KICKED',
              message: 'Você foi removido desta sala pelo criador.',
            });
            targetWs.close(4004, 'Removed by host');
          }
        }

        if (room.phase === 'MATCHDAY_LIVE' && room.live) {
          room.live.pausedBy = room.live.pausedBy.filter((id) => id !== target.id);
          room.live.halftimeReadyManagerIds =
            room.live.halftimeReadyManagerIds.filter((id) => id !== target.id);
          room.live.effectiveSpeed = this.computeEffectiveSpeed(room);
          this.checkHalftimeResume(room);
          this.restartLiveTimer(room);
        }

        this.sendToast(code, managerId, 'info', `${target.name} foi removido da sala.`);

        if (
          room.phase === 'BETWEEN_ROUNDS' &&
          Object.keys(room.managers).length > 0 &&
          this.areAllActiveManagersReady(room)
        ) {
          await this.startLiveMatchday(room);
          return;
        }

        await this.persistAndBroadcast(room);
        break;
      }

      case 'match:set_speed': {
        manager.preferredSpeed = msg.speed;
        if (room.phase === 'MATCHDAY_LIVE' && room.live) {
          room.live.effectiveSpeed = this.computeEffectiveSpeed(room);
          this.restartLiveTimer(room);
        }
        this.broadcastPatch(room, { managers: true, live: Boolean(room.live) });
        break;
      }

      case 'match:pause': {
        if (room.phase !== 'MATCHDAY_LIVE' || !room.live) return;
        if (!room.live.pausedBy.includes(managerId)) {
          room.live.pausedBy.push(managerId);
        }
        this.stopLiveTimer(room.code);
        this.broadcastLiveTick(room);
        break;
      }

      case 'match:resume': {
        if (room.phase !== 'MATCHDAY_LIVE' || !room.live) return;
        room.live.pausedBy = room.live.pausedBy.filter((id) => id !== managerId);
        this.broadcastLiveTick(room);
        if (room.live.pausedBy.length === 0 && !room.live.halftimePaused) {
          this.restartLiveTimer(room);
        }
        break;
      }

      case 'match:force_resume': {
        if (!manager.isHost || room.phase !== 'MATCHDAY_LIVE' || !room.live) return;
        room.live.pausedBy = [];
        room.live.halftimePaused = false;
        this.broadcastLiveTick(room);
        this.restartLiveTimer(room);
        break;
      }

      case 'match:halftime_ready': {
        if (room.phase !== 'MATCHDAY_LIVE' || !room.live || !room.live.halftimePaused) {
          return;
        }
        if (!room.live.halftimeReadyManagerIds.includes(managerId)) {
          room.live.halftimeReadyManagerIds.push(managerId);
        }
        this.checkHalftimeResume(room);
        this.broadcastLiveTick(room);
        break;
      }

      case 'match:substitute': {
        if (room.phase !== 'MATCHDAY_LIVE' || !room.live) return;
        const match = room.live.matches[msg.fixtureId];
        if (!match) return;
        const managedId = match.isNationalMatch
          ? manager.nationalTeamId
          : manager.clubId;
        if (!managedId) return;

        const side =
          match.home.clubId === managedId
            ? 'home'
            : match.away.clubId === managedId
              ? 'away'
              : null;
        if (!side) return;

        const team = match.isNationalMatch
          ? room.world.nationalTeams[managedId]
          : room.world.clubs[managedId];
        if (!team) return;

        const res = applyLiveSubstitution(
          match,
          side,
          msg.outPlayerId,
          msg.inPlayerId,
          team.name,
          room.world.players,
        );
        if (!res.ok) {
          return this.sendError(code, managerId, 'SUB_FAILED', res.reason);
        }
        this.broadcastLiveTick(room);
        break;
      }

      case 'match:change_tactics': {
        if (room.phase !== 'MATCHDAY_LIVE' || !room.live) return;
        const match = room.live.matches[msg.fixtureId];
        if (!match) return;
        const managedId = match.isNationalMatch
          ? manager.nationalTeamId
          : manager.clubId;
        if (!managedId) return;

        const side =
          match.home.clubId === managedId
            ? 'home'
            : match.away.clubId === managedId
              ? 'away'
              : null;
        if (!side) return;

        const team = match.isNationalMatch
          ? room.world.nationalTeams[managedId]
          : room.world.clubs[managedId];

        const res = applyLiveTactics(
          match,
          side,
          msg.tactics,
          team?.name,
          room.world.players,
        );
        if (!res.ok) {
          return this.sendError(code, managerId, 'TACTICS_FAILED', res.reason);
        }
        if (team) team.tactics = { ...msg.tactics };
        this.broadcastLiveTick(room);
        break;
      }

      case 'match:swap_positions': {
        if (room.phase !== 'MATCHDAY_LIVE' || !room.live) return;
        const match = room.live.matches[msg.fixtureId];
        if (!match) return;
        const managedId = match.isNationalMatch
          ? manager.nationalTeamId
          : manager.clubId;
        if (!managedId) return;

        const side =
          match.home.clubId === managedId
            ? 'home'
            : match.away.clubId === managedId
              ? 'away'
              : null;
        if (!side) return;

        const res = applyLiveSwapPositions(
          match,
          side,
          msg.playerAId,
          msg.playerBId,
        );
        if (!res.ok) {
          return this.sendError(code, managerId, 'SWAP_FAILED', res.reason);
        }
        this.broadcastLiveTick(room);
        break;
      }

      case 'match:move_to_slot': {
        if (room.phase !== 'MATCHDAY_LIVE' || !room.live) return;
        const match = room.live.matches[msg.fixtureId];
        if (!match) return;
        const managedId = match.isNationalMatch
          ? manager.nationalTeamId
          : manager.clubId;
        if (!managedId) return;

        const side =
          match.home.clubId === managedId
            ? 'home'
            : match.away.clubId === managedId
              ? 'away'
              : null;
        if (!side) return;

        const res = applyLiveMoveToSlot(
          match,
          side,
          msg.playerId,
          msg.targetSlotIndex,
        );
        if (!res.ok) {
          return this.sendError(code, managerId, 'MOVE_FAILED', res.reason);
        }
        this.broadcastLiveTick(room);
        break;
      }

      case 'round:continue_after_match': {
        if (room.phase !== 'POST_MATCH') return;
        if (room.world.seasonEnded) return;

        let readySet = this.postMatchReady.get(room.code);
        if (!readySet) {
          readySet = new Set();
          this.postMatchReady.set(room.code, readySet);
        }
        readySet.add(managerId);

        const activeManagers = Object.values(room.managers).filter(
          (m) => !m.aiTakeover && m.connected,
        );
        const everyoneReady =
          manager.isHost ||
          activeManagers.every((m) => readySet!.has(m.id));

        if (everyoneReady) {
          this.postMatchReady.delete(room.code);
          room.live = null;
          room.phase = 'BETWEEN_ROUNDS';
          for (const m of Object.values(room.managers)) {
            m.ready = false;
          }
          const skipped = this.autoSkipIdleRounds(room);
          if (skipped > 0) {
            await this.persistAndBroadcast(room);
            for (const m of Object.values(room.managers)) {
              this.sendToast(
                code,
                m.id,
                'info',
                `⚡ ${skipped} rodada(s) sem jogos dos técnicos simulada(s) automaticamente!`,
              );
            }
          } else {
            this.patchAndScheduleSave(room, { phase: true, live: true, managers: true });
          }
        } else {
          this.sendToast(
            code,
            managerId,
            'info',
            'Aguardando os outros técnicos ou o criador da sala continuar.',
          );
        }
        break;
      }

      case 'season:advance': {
        if (!manager.isHost || room.phase !== 'POST_MATCH' || !room.world.seasonEnded) {
          return;
        }
        const rng = createRng(room.world.seed + room.world.seasonYear * 997);
        const record = advanceToNextSeason(room.world, room.managers, rng);
        room.live = null;
        room.phase = 'BETWEEN_ROUNDS';
        for (const m of Object.values(room.managers)) {
          m.ready = false;
        }
        this.postMatchReady.delete(room.code);
        await this.persistAndBroadcast(room);
        for (const m of Object.values(room.managers)) {
          this.sendToast(
            code,
            m.id,
            'success',
            `Temporada ${record.seasonYear + 1} iniciada! Campeão Série A: ${record.serieA}`,
          );
        }
        break;
      }
    }
  }

  private areAllActiveManagersReady(room: RoomState): boolean {
    const active = Object.values(room.managers).filter((m) => !m.aiTakeover);
    if (active.length === 0) return true;
    return active.every((m) => m.ready);
  }

  private computeEffectiveSpeed(room: RoomState): MatchSpeed {
    const activeConnected = Object.values(room.managers).filter(
      (m) => !m.aiTakeover && m.connected,
    );
    const pool =
      activeConnected.length > 0
        ? activeConnected
        : Object.values(room.managers).filter((m) => !m.aiTakeover);
    if (pool.length === 0) return 2;

    let minSpeed: MatchSpeed = 'INSTANT';
    for (const m of pool) {
      if (SPEED_RANK[m.preferredSpeed] < SPEED_RANK[minSpeed]) {
        minSpeed = m.preferredSpeed;
      }
    }
    return minSpeed;
  }

  private hasAnyHumanMatchInRound(room: RoomState, roundNumber: number): boolean {
    const activeManagers = Object.values(room.managers).filter((m) => !m.aiTakeover);
    const humanClubIds = new Set(
      activeManagers.map((m) => m.clubId).filter((id): id is string => Boolean(id)),
    );
    const humanNtIds = new Set(
      activeManagers.map((m) => m.nationalTeamId).filter((id): id is string => Boolean(id)),
    );
    // If no active manager has a club or national team, do not auto-skip
    if (humanClubIds.size === 0 && humanNtIds.size === 0) return true;

    const fids = room.world.roundFixtureIds[roundNumber] ?? [];
    for (const fid of fids) {
      const f = room.world.fixtures[fid];
      if (!f || f.played) continue;
      if (f.isNationalMatch) {
        if (humanNtIds.has(f.homeClubId) || humanNtIds.has(f.awayClubId)) return true;
      } else {
        if (humanClubIds.has(f.homeClubId) || humanClubIds.has(f.awayClubId)) return true;
      }
    }
    return false;
  }

  private autoSkipIdleRounds(room: RoomState): number {
    let skipped = 0;
    let lastMatches: Record<string, import('@footbras/shared').MatchLiveState> = {};

    while (
      !room.world.seasonEnded &&
      skipped < 15 &&
      !this.hasAnyHumanMatchInRound(room, room.world.currentRound)
    ) {
      const roundNum = room.world.currentRound;
      const rng = createRng(
        room.world.seed + room.world.seasonYear * 10_000 + roundNum * 37,
      );
      lastMatches = simulateFullRoundInstant(room.world, room.managers, rng);
      skipped++;
    }

    if (skipped > 0) {
      for (const m of Object.values(room.managers)) {
        m.ready = false;
      }
      if (room.world.seasonEnded) {
        room.live = {
          matches: lastMatches,
          pausedBy: [],
          halftimePaused: false,
          halftimeReadyManagerIds: [],
          effectiveSpeed: 'INSTANT',
          playerEnergies: {},
        };
        room.phase = 'POST_MATCH';
      }
    }
    return skipped;
  }

  private async startLiveMatchday(room: RoomState): Promise<void> {
    if (!this.hasAnyHumanMatchInRound(room, room.world.currentRound)) {
      const skipped = this.autoSkipIdleRounds(room);
      if (skipped > 0) {
        await this.persistAndBroadcast(room);
        for (const m of Object.values(room.managers)) {
          this.sendToast(
            room.code,
            m.id,
            'info',
            `⚡ ${skipped} rodada(s) sem jogos dos técnicos simulada(s) automaticamente!`,
          );
        }
        return;
      }
    }

    const rng = createRng(
      room.world.seed + room.world.seasonYear * 101 + room.world.currentRound * 37,
    );
    const matches = startRoundLiveMatches(room.world, rng);
    room.phase = 'MATCHDAY_LIVE';
    room.live = {
      matches,
      pausedBy: [],
      halftimePaused: false,
      halftimeReadyManagerIds: [],
      effectiveSpeed: this.computeEffectiveSpeed(room),
      playerEnergies: {},
    };
    room.live.playerEnergies = this.collectLivePlayerEnergies(room);
    for (const m of Object.values(room.managers)) {
      m.ready = false;
    }

    this.patchAndScheduleSave(room, { phase: true, live: true, managers: true });
    this.restartLiveTimer(room);
  }

  private stopLiveTimer(code: string): void {
    const timer = this.liveTimers.get(code);
    if (timer) {
      clearTimeout(timer);
      this.liveTimers.delete(code);
    }
  }

  private restartLiveTimer(room: RoomState): void {
    this.stopLiveTimer(room.code);
    if (room.phase !== 'MATCHDAY_LIVE' || !room.live) return;
    if (room.live.pausedBy.length > 0 || room.live.halftimePaused) return;

    const speed = room.live.effectiveSpeed;
    const delay = speed === 'INSTANT' ? 20 : SPEED_INTERVAL_MS[speed];

    const timer = setTimeout(() => {
      void this.tickLiveRoom(room.code);
    }, delay);
    this.liveTimers.set(room.code, timer);
  }

  private async tickLiveRoom(code: string): Promise<void> {
    const room = this.rooms.get(code);
    if (!room || room.phase !== 'MATCHDAY_LIVE' || !room.live) return;
    if (room.live.pausedBy.length > 0 || room.live.halftimePaused) return;

    const rng = createRng(
      room.world.seed +
        room.world.seasonYear * 1009 +
        room.world.currentRound * 73 +
        (Object.values(room.live.matches)[0]?.minute ?? 0) * 13,
    );

    const humanClubIds = new Set(
      Object.values(room.managers)
        .filter((m) => !m.aiTakeover && m.clubId)
        .map((m) => m.clubId!),
    );
    const humanNtIds = new Set(
      Object.values(room.managers)
        .filter((m) => !m.aiTakeover && m.nationalTeamId)
        .map((m) => m.nationalTeamId!),
    );

    const isInstant = room.live.effectiveSpeed === 'INSTANT';
    const steps = isInstant ? 90 : 1;
    let reachedHalftime = false;
    let autoPaused = false;

    for (let s = 0; s < steps; s++) {
      let anyUnfinished = false;
      for (const match of Object.values(room.live.matches)) {
        if (match.finished) continue;
        anyUnfinished = true;
        const home = match.isNationalMatch
          ? room.world.nationalTeams[match.home.clubId]!
          : room.world.clubs[match.home.clubId]!;
        const away = match.isNationalMatch
          ? room.world.nationalTeams[match.away.clubId]!
          : room.world.clubs[match.away.clubId]!;
        const humanSet = match.isNationalMatch ? humanNtIds : humanClubIds;
        const prevEventsLen = match.events.length;
        stepMatchMinute(match, home, away, room.world.players, rng, {
          home: !humanSet.has(home.id),
          away: !humanSet.has(away.id),
        });

        // Auto-pause immediately if a human manager's player gets sent off or injured
        if (!isInstant && !match.finished && match.events.length > prevEventsLen) {
          const newEvents = match.events.slice(prevEventsLen);
          for (const ev of newEvents) {
            if (ev.type !== 'RED_CARD' && ev.type !== 'INJURY') continue;
            if (!ev.clubId) continue;
            const affectedMgr = Object.values(room.managers).find((m) => {
              if (m.aiTakeover || !m.connected) return false;
              const managedId = match.isNationalMatch ? m.nationalTeamId : m.clubId;
              return managedId === ev.clubId;
            });
            if (affectedMgr) {
              if (!room.live.pausedBy.includes(affectedMgr.id)) {
                room.live.pausedBy.push(affectedMgr.id);
              }
              autoPaused = true;
              this.sendToast(
                code,
                affectedMgr.id,
                'warning',
                ev.type === 'RED_CARD'
                  ? '🟥 Expulsão no seu time! Partida pausada para você ajustar o esquema.'
                  : '🚑 Jogador lesionado no seu time! Partida pausada para você fazer substituição.',
              );
            }
          }
        }
      }

      if (!anyUnfinished || autoPaused) break;

      const sample = Object.values(room.live.matches)[0];
      if (!isInstant && sample && sample.minute === 45) {
        const activeManagers = Object.values(room.managers).filter(
          (m) => !m.aiTakeover && m.connected,
        );
        if (activeManagers.length > 0) {
          room.live.halftimePaused = true;
          room.live.halftimeReadyManagerIds = [];
          reachedHalftime = true;
          break;
        }
      }
    }

    const allFinished = Object.values(room.live.matches).every((m) => m.finished);
    if (allFinished) {
      const completedRoundNum = room.world.currentRound;
      const completedMatches = room.live.matches;
      const prevFixtureCount = Object.keys(room.world.fixtures).length;
      const prevFixtureKeys = new Set(Object.keys(room.world.fixtures));
      finalizeRound(room.world, room.managers, completedMatches, rng);
      room.phase = 'POST_MATCH';
      this.stopLiveTimer(room.code);
      await this.broadcastRoundCompletedAndSave(
        room,
        completedRoundNum,
        completedMatches,
        prevFixtureCount !== Object.keys(room.world.fixtures).length ? prevFixtureKeys : null,
      );
      return;
    }

    this.broadcastLiveTick(room);
    if (!reachedHalftime && !autoPaused) {
      this.restartLiveTimer(room);
    }
  }

  private checkHalftimeResume(room: RoomState): void {
    if (!room.live || !room.live.halftimePaused) return;
    const active = Object.values(room.managers).filter(
      (m) => !m.aiTakeover && m.connected,
    );
    const allReady = active.every((m) =>
      room.live!.halftimeReadyManagerIds.includes(m.id),
    );
    if (allReady) {
      room.live.halftimePaused = false;
      this.restartLiveTimer(room);
    }
  }

  private normalizeLegacyRoom(room: RoomState): void {
    room.world.nationalTeams ??= {};
    room.world.jobOffers ??= {};
    room.world.roundLabels ??= {};
    for (const c of Object.values(room.world.clubs)) {
      c.country ??= 'BR';
    }
    for (const p of Object.values(room.world.players)) {
      p.nationality ??= 'BR';
    }
    for (const m of Object.values(room.managers)) {
      m.connected = false;
      m.nationalTeamId ??= null;
      m.careerHistory ??= [];
    }
    ensureWorldManagementInitialized(
      room.world,
      createRng(room.world.seed + room.world.seasonYear * 17 + room.world.currentRound),
    );
    if (room.phase === 'MATCHDAY_LIVE') {
      room.live ??= null;
      if (room.live) {
        room.live.halftimePaused = false;
      }
    }
  }

  private async getOrLoadRoom(code: string): Promise<RoomState | null> {
    const cached = this.rooms.get(code);
    if (cached) return cached;
    const loaded = await this.repo.load(code);
    if (!loaded) return null;

    this.normalizeLegacyRoom(loaded);
    this.rooms.set(code, loaded);
    return loaded;
  }

  private scheduleSave(room: RoomState): void {
    room.updatedAt = Date.now();
    const existing = this.saveTimers.get(room.code);
    if (existing) clearTimeout(existing);

    const timer = setTimeout(() => {
      this.saveTimers.delete(room.code);
      const current = this.rooms.get(room.code);
      if (current) {
        void this.repo.save(current);
      }
    }, 400);
    this.saveTimers.set(room.code, timer);
  }

  private patchAndScheduleSave(
    room: RoomState,
    opts: {
      phase?: boolean;
      managers?: boolean;
      clubIds?: string[];
      nationalTeamIds?: string[];
      playerIds?: string[];
      offers?: boolean;
      jobOffers?: boolean;
      news?: boolean;
      live?: boolean;
    },
  ): void {
    this.broadcastPatch(room, opts);
    this.scheduleSave(room);
  }

  private buildPublicManagers(room: RoomState): Record<string, PublicManager> {
    const publicManagers: Record<string, PublicManager> = {};
    for (const [id, m] of Object.entries(room.managers)) {
      const { pinHash: _pin, ...rest } = m;
      publicManagers[id] = rest;
    }
    return publicManagers;
  }

  private buildVisibleOffers(
    room: RoomState,
    viewerManagerId: string,
  ): Record<string, TransferOffer> {
    const viewerClubId = room.managers[viewerManagerId]?.clubId ?? null;
    const visibleOffers: Record<string, TransferOffer> = {};
    for (const [id, offer] of Object.entries(room.world.offers)) {
      const isOwn = viewerClubId && offer.fromClubId === viewerClubId;
      const isTargetToViewer =
        viewerClubId &&
        offer.toClubId === viewerClubId &&
        offer.targetType === 'HUMAN_CLUB';
      const isResolved = offer.status !== 'PENDING';
      if (isOwn || isTargetToViewer || isResolved) {
        visibleOffers[id] = offer;
      }
    }
    return visibleOffers;
  }

  private buildVisibleJobOffers(
    room: RoomState,
    viewerManagerId: string,
  ): Record<string, JobOffer> {
    const visibleJobOffers: Record<string, JobOffer> = {};
    for (const [id, jo] of Object.entries(room.world.jobOffers ?? {})) {
      if (jo.managerId === viewerManagerId) {
        visibleJobOffers[id] = jo;
      }
    }
    return visibleJobOffers;
  }

  private broadcastPatch(
    room: RoomState,
    opts: {
      phase?: boolean;
      managers?: boolean;
      clubIds?: string[];
      nationalTeamIds?: string[];
      playerIds?: string[];
      offers?: boolean;
      jobOffers?: boolean;
      news?: boolean;
      live?: boolean;
    },
  ): void {
    const roomSockets = this.sockets.get(room.code);
    if (!roomSockets || roomSockets.size === 0) return;

    const basePatch: ClientStatePatch = {};
    if (opts.phase) basePatch.phase = room.phase;
    if (opts.managers) basePatch.managers = this.buildPublicManagers(room);
    if (opts.clubIds && opts.clubIds.length > 0) {
      basePatch.clubs = {};
      for (const cid of opts.clubIds) {
        const c = room.world.clubs[cid];
        if (c) basePatch.clubs[cid] = c;
      }
    }
    if (opts.nationalTeamIds && opts.nationalTeamIds.length > 0) {
      basePatch.nationalTeams = {};
      for (const nid of opts.nationalTeamIds) {
        const nt = room.world.nationalTeams?.[nid];
        if (nt) basePatch.nationalTeams[nid] = nt;
      }
    }
    if (opts.playerIds && opts.playerIds.length > 0) {
      basePatch.players = {};
      for (const pid of opts.playerIds) {
        const p = room.world.players[pid];
        if (p) basePatch.players[pid] = p;
      }
    }
    if (opts.news) basePatch.news = room.world.news;
    if (opts.live) basePatch.live = this.buildCompactLiveForBroadcast(room);

    const needsPerViewerFilter = Boolean(opts.offers || opts.jobOffers);
    if (!needsPerViewerFilter) {
      const payload = JSON.stringify({
        type: 'state:patch',
        patch: basePatch,
      } satisfies ServerMessage);
      for (const ws of roomSockets.values()) {
        if (ws.readyState === 1) {
          ws.send(payload);
        }
      }
      return;
    }

    for (const [mgrId, ws] of roomSockets.entries()) {
      if (ws.readyState !== 1) continue;
      const patch: ClientStatePatch = { ...basePatch };
      if (opts.offers) patch.offers = this.buildVisibleOffers(room, mgrId);
      if (opts.jobOffers) patch.jobOffers = this.buildVisibleJobOffers(room, mgrId);
      this.sendToSocket(ws, { type: 'state:patch', patch });
    }
  }

  private async persistAndBroadcast(room: RoomState): Promise<void> {
    const existing = this.saveTimers.get(room.code);
    if (existing) {
      clearTimeout(existing);
      this.saveTimers.delete(room.code);
    }
    room.updatedAt = Date.now();
    // Broadcast immediately so UI updates without waiting on remote Postgres write!
    this.broadcastRoomState(room);
    await this.repo.save(room);
  }

  buildClientRoomState(room: RoomState, viewerManagerId: string): ClientRoomState {
    const publicManagers = this.buildPublicManagers(room);
    const visibleOffers = this.buildVisibleOffers(room, viewerManagerId);
    const visibleJobOffers = this.buildVisibleJobOffers(room, viewerManagerId);

    return {
      code: room.code,
      name: room.name,
      phase: room.phase,
      viewerManagerId,
      managers: publicManagers,
      world: {
        seasonYear: room.world.seasonYear,
        worldMode: room.world.worldMode ?? 'BRAZIL',
        primaryLeagueName: room.world.primaryLeagueName,
        currentRound: room.world.currentRound,
        totalRounds: room.world.totalRounds,
        seasonEnded: room.world.seasonEnded,
        clubs: room.world.clubs,
        nationalTeams: room.world.nationalTeams ?? {},
        players: room.world.players,
        competitions: room.world.competitions,
        fixtures: room.world.fixtures,
        roundFixtureIds: room.world.roundFixtureIds,
        roundLabels: room.world.roundLabels ?? {},
        offers: visibleOffers,
        jobOffers: visibleJobOffers,
        news: room.world.news,
        championsHistory: room.world.championsHistory,
      },
      live: this.buildCompactLiveForBroadcast(room),
    };
  }

  private buildCompactLiveForBroadcast(
    room: RoomState,
  ): import('@footbras/shared').LiveSessionState | null {
    if (!room.live) return null;
    const controlledClubIds = new Set<string>();
    const controlledNtIds = new Set<string>();
    const humanDivisions = new Set<string>();

    for (const m of Object.values(room.managers)) {
      if (m.clubId) {
        controlledClubIds.add(m.clubId);
        const c = room.world.clubs[m.clubId];
        if (c && c.division !== 'EXT') humanDivisions.add(`serie-${c.division.toLowerCase()}`);
      }
      if (m.nationalTeamId) {
        controlledNtIds.add(m.nationalTeamId);
      }
    }

    const compactMatches: Record<string, import('@footbras/shared').MatchLiveState> = {};
    const allMatches = Object.values(room.live.matches);
    const hasHumanMatch = allMatches.some((match) =>
      match.isNationalMatch
        ? controlledNtIds.has(match.home.clubId) || controlledNtIds.has(match.away.clubId)
        : controlledClubIds.has(match.home.clubId) || controlledClubIds.has(match.away.clubId),
    );

    for (const match of allMatches) {
      const isHumanMatch = match.isNationalMatch
        ? controlledNtIds.has(match.home.clubId) || controlledNtIds.has(match.away.clubId)
        : controlledClubIds.has(match.home.clubId) || controlledClubIds.has(match.away.clubId);

      // Keep full payload for human matches (or first match if no human is playing)
      if (isHumanMatch || (!hasHumanMatch && Object.keys(compactMatches).length === 0)) {
        compactMatches[match.fixtureId] = match;
        continue;
      }

      // For AI-only matches in a human's league division, send lightweight score-only summary for live standings
      if (humanDivisions.has(match.competitionId)) {
        compactMatches[match.fixtureId] = {
          ...match,
          events: [],
          home: {
            ...match.home,
            onPitch: [],
            bench: [],
            usedBench: [],
            sentOff: [],
            injuredOut: [],
            yellowCarded: [],
          },
          away: {
            ...match.away,
            onPitch: [],
            bench: [],
            usedBench: [],
            sentOff: [],
            injuredOut: [],
            yellowCarded: [],
          },
        };
      }
    }

    return {
      ...room.live,
      matches: compactMatches,
    };
  }

  private async broadcastRoundCompletedAndSave(
    room: RoomState,
    completedRoundNum: number,
    completedMatches: Record<string, import('@footbras/shared').MatchLiveState>,
    prevFixtureKeys: Set<string> | null,
  ): Promise<void> {
    const existing = this.saveTimers.get(room.code);
    if (existing) {
      clearTimeout(existing);
      this.saveTimers.delete(room.code);
    }
    room.updatedAt = Date.now();

    const roomSockets = this.sockets.get(room.code);
    if (roomSockets && roomSockets.size > 0) {
      const changedClubIds = new Set<string>();
      const changedPlayerIds = new Set<string>();
      const changedFixtures: Record<string, import('@footbras/shared').Fixture> = {};
      const changedRoundFixtureIds: Record<number, string[]> = {};

      // Always include human clubs & all their players (for energy, morale, suspensions, loans, youth)
      for (const m of Object.values(room.managers)) {
        if (m.clubId) changedClubIds.add(m.clubId);
      }

      // Include clubs, players and fixtures from completed matches
      for (const match of Object.values(completedMatches)) {
        const fix = room.world.fixtures[match.fixtureId];
        if (fix) changedFixtures[fix.id] = fix;
        if (!match.isNationalMatch) {
          changedClubIds.add(match.home.clubId);
          changedClubIds.add(match.away.clubId);
        }
        for (const team of [match.home, match.away]) {
          for (const pid of [
            ...team.onPitch,
            ...team.bench,
            ...team.usedBench,
            ...team.sentOff,
            ...team.injuredOut,
          ]) {
            if (pid) changedPlayerIds.add(pid);
          }
        }
      }

      // Include any newly seeded knockout fixtures (Copa / Continental / State)
      if (prevFixtureKeys) {
        for (const [fid, fix] of Object.entries(room.world.fixtures)) {
          if (!prevFixtureKeys.has(fid)) {
            changedFixtures[fid] = fix;
            changedRoundFixtureIds[fix.roundNumber] =
              room.world.roundFixtureIds[fix.roundNumber] ?? [];
          }
        }
      }
      if (room.world.roundFixtureIds[completedRoundNum]) {
        changedRoundFixtureIds[completedRoundNum] =
          room.world.roundFixtureIds[completedRoundNum]!;
      }

      // Include clubs & players involved in offers resolved/created this round
      for (const offer of Object.values(room.world.offers)) {
        if (
          offer.createdRound === completedRoundNum ||
          offer.resolvedRound === completedRoundNum
        ) {
          changedClubIds.add(offer.fromClubId);
          if (offer.toClubId) changedClubIds.add(offer.toClubId);
          changedPlayerIds.add(offer.playerId);
          for (const sid of offer.swapPlayerIds ?? []) changedPlayerIds.add(sid);
        }
      }

      // Include all players belonging to human clubs (energy recovery / training / youth / loans)
      const humanClubSet = new Set(
        Object.values(room.managers)
          .map((m) => m.clubId)
          .filter((id): id is string => Boolean(id)),
      );
      for (const p of Object.values(room.world.players)) {
        if (p.clubId && humanClubSet.has(p.clubId)) {
          changedPlayerIds.add(p.id);
        }
      }

      const clubsPatch: Record<string, import('@footbras/shared').Club> = {};
      for (const cid of changedClubIds) {
        const c = room.world.clubs[cid];
        if (c) clubsPatch[cid] = c;
      }
      const playersPatch: Record<string, import('@footbras/shared').Player> = {};
      for (const pid of changedPlayerIds) {
        const p = room.world.players[pid];
        if (p) playersPatch[pid] = p;
      }

      const basePatch: ClientStatePatch = {
        phase: room.phase,
        currentRound: room.world.currentRound,
        seasonEnded: room.world.seasonEnded,
        managers: this.buildPublicManagers(room),
        clubs: clubsPatch,
        players: playersPatch,
        competitions: room.world.competitions,
        fixtures: changedFixtures,
        roundFixtureIds: changedRoundFixtureIds,
        news: room.world.news,
        live: this.buildCompactLiveForBroadcast(room),
      };

      for (const [mgrId, ws] of roomSockets.entries()) {
        if (ws.readyState !== 1) continue;
        this.sendToSocket(ws, {
          type: 'state:patch',
          patch: {
            ...basePatch,
            offers: this.buildVisibleOffers(room, mgrId),
            jobOffers: this.buildVisibleJobOffers(room, mgrId),
          },
        });
      }
    }

    await this.repo.save(room);
  }

  private collectLivePlayerEnergies(room: RoomState): Record<string, number> {
    if (!room.live) return {};
    const controlledClubIds = new Set(
      Object.values(room.managers)
        .map((m) => m.clubId)
        .filter((id): id is string => Boolean(id)),
    );
    const controlledNtIds = new Set(
      Object.values(room.managers)
        .map((m) => m.nationalTeamId)
        .filter((id): id is string => Boolean(id)),
    );

    const energies: Record<string, number> = {};
    for (const match of Object.values(room.live.matches)) {
      const relevant = match.isNationalMatch
        ? controlledNtIds.has(match.home.clubId) || controlledNtIds.has(match.away.clubId)
        : controlledClubIds.has(match.home.clubId) || controlledClubIds.has(match.away.clubId);
      if (!relevant) continue;

      for (const team of [match.home, match.away]) {
        for (const pid of [...team.onPitch, ...team.bench]) {
          const p = room.world.players[pid];
          if (p) energies[pid] = Math.round(p.energy);
        }
      }
    }
    return energies;
  }

  private broadcastLiveTick(room: RoomState): void {
    if (!room.live) return;
    room.live.playerEnergies = this.collectLivePlayerEnergies(room);
    const roomSockets = this.sockets.get(room.code);
    if (!roomSockets || roomSockets.size === 0) return;
    const compactLive = this.buildCompactLiveForBroadcast(room);
    if (!compactLive) return;
    const payload = JSON.stringify({
      type: 'live:tick',
      live: compactLive,
    } satisfies ServerMessage);
    for (const ws of roomSockets.values()) {
      if (ws.readyState === 1) {
        ws.send(payload);
      }
    }
  }

  private broadcastRoomState(room: RoomState): void {
    const roomSockets = this.sockets.get(room.code);
    if (!roomSockets) return;
    for (const [mgrId, ws] of roomSockets.entries()) {
      if (ws.readyState === 1) {
        this.sendToSocket(ws, {
          type: 'state:sync',
          state: this.buildClientRoomState(room, mgrId),
        });
      }
    }
  }

  private sendError(
    code: string,
    managerId: string,
    errCode: string,
    message: string,
  ): void {
    const ws = this.sockets.get(code)?.get(managerId);
    if (ws) {
      this.sendToSocket(ws, { type: 'error', code: errCode, message });
    }
  }

  private sendToast(
    code: string,
    managerId: string,
    level: 'info' | 'success' | 'warning',
    message: string,
  ): void {
    const ws = this.sockets.get(code)?.get(managerId);
    if (ws) {
      this.sendToSocket(ws, { type: 'toast', level, message });
    }
  }

  private sendToSocket(ws: WebSocket, msg: ServerMessage): void {
    if (ws.readyState === 1) {
      ws.send(JSON.stringify(msg));
    }
  }

  async closeAll(): Promise<void> {
    for (const timer of this.liveTimers.values()) {
      clearTimeout(timer);
    }
    this.liveTimers.clear();

    const pendingSaves: Array<Promise<void>> = [];
    for (const [code, timer] of this.saveTimers.entries()) {
      clearTimeout(timer);
      const room = this.rooms.get(code);
      if (room) {
        pendingSaves.push(this.repo.save(room));
      }
    }
    this.saveTimers.clear();
    await Promise.all(pendingSaves);
  }
}
