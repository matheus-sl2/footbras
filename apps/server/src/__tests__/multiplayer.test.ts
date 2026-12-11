import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import WebSocket from 'ws';
import type { ClientRoomState, ServerMessage } from '@footbras/shared';
import { createFootbrasServer } from '../server.js';

class TestWsClient {
  ws: WebSocket;
  states: ClientRoomState[] = [];
  errors: Array<{ code: string; message: string }> = [];

  constructor(url: string) {
    this.ws = new WebSocket(url);
    this.ws.on('message', (data) => {
      const msg = JSON.parse(data.toString()) as ServerMessage;
      if (msg.type === 'state:sync') {
        this.states.push(msg.state);
      } else if (msg.type === 'state:patch' && this.latest) {
        const prev = this.latest;
        const p = msg.patch;
        this.states.push({
          ...prev,
          ...(p.phase !== undefined ? { phase: p.phase } : {}),
          ...(p.managers ? { managers: p.managers } : {}),
          ...(p.live !== undefined ? { live: p.live } : {}),
          world: {
            ...prev.world,
            ...(p.currentRound !== undefined ? { currentRound: p.currentRound } : {}),
            ...(p.seasonEnded !== undefined ? { seasonEnded: p.seasonEnded } : {}),
            ...(p.clubs ? { clubs: { ...prev.world.clubs, ...p.clubs } } : {}),
            ...(p.nationalTeams
              ? { nationalTeams: { ...prev.world.nationalTeams, ...p.nationalTeams } }
              : {}),
            ...(p.players ? { players: { ...prev.world.players, ...p.players } } : {}),
            ...(p.competitions
              ? { competitions: { ...prev.world.competitions, ...p.competitions } }
              : {}),
            ...(p.fixtures ? { fixtures: { ...prev.world.fixtures, ...p.fixtures } } : {}),
            ...(p.roundFixtureIds
              ? {
                  roundFixtureIds: {
                    ...prev.world.roundFixtureIds,
                    ...p.roundFixtureIds,
                  },
                }
              : {}),
            ...(p.offers ? { offers: p.offers } : {}),
            ...(p.jobOffers ? { jobOffers: p.jobOffers } : {}),
            ...(p.news ? { news: p.news } : {}),
          },
        });
      } else if (msg.type === 'live:tick' && this.latest) {
        const energies = msg.live.playerEnergies ?? {};
        const players = { ...this.latest.world.players };
        for (const [pid, energy] of Object.entries(energies)) {
          if (players[pid]) players[pid] = { ...players[pid]!, energy };
        }
        this.states.push({
          ...this.latest,
          live: msg.live,
          world: { ...this.latest.world, players },
        });
      } else if (msg.type === 'error') {
        this.errors.push({ code: msg.code, message: msg.message });
      }
    });
  }

  get latest(): ClientRoomState | undefined {
    return this.states[this.states.length - 1];
  }

  async waitFor(
    predicate: (s: ClientRoomState) => boolean,
    timeoutMs = 8000,
  ): Promise<ClientRoomState> {
    const start = Date.now();
    while (Date.now() - start < timeoutMs) {
      if (this.latest && predicate(this.latest)) {
        return this.latest;
      }
      await new Promise((r) => setTimeout(r, 25));
    }
    throw new Error('Timeout waiting for WS state condition');
  }

  async waitForError(code: string, timeoutMs = 4000): Promise<void> {
    const start = Date.now();
    while (Date.now() - start < timeoutMs) {
      if (this.errors.some((e) => e.code === code)) return;
      await new Promise((r) => setTimeout(r, 25));
    }
    throw new Error(`Timeout waiting for error ${code}`);
  }

  send(payload: unknown): void {
    this.ws.send(JSON.stringify(payload));
  }

  close(): void {
    this.ws.close();
  }
}

describe('Integração Multiplayer WebSocket + Persistência SQLite', () => {
  const tempDirs: string[] = [];

  afterEach(() => {
    for (const dir of tempDirs) {
      rmSync(dir, { recursive: true, force: true });
    }
    tempDirs.length = 0;
  });

  it('cobre Lobby (C3), sigilo de oferta (C1), Pronto (C7), pausa dupla (C4) e reconexão PIN (C8)', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'footbras-test-'));
    tempDirs.push(dir);
    const dbPath = join(dir, 'test.sqlite');

    const { app } = await createFootbrasServer({ sqlitePath: dbPath });
    let closedApp1 = false;
    let app2ToClose: Awaited<ReturnType<typeof createFootbrasServer>>['app'] | null = null;
    const clients: TestWsClient[] = [];

    try {
      const address = await app.listen({ port: 0, host: '127.0.0.1' });
      const baseHttp = address;
      const baseWs = address.replace('http://', 'ws://');

      // 1. Create room & join second friend
      const createRes = await fetch(`${baseHttp}/api/rooms`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          roomName: 'Liga Teste',
          hostName: 'Matheus',
          hostPin: '1234',
          seed: 555,
        }),
      });
      expect(createRes.status).toBe(201);
      const hostAuth = (await createRes.json()) as {
        code: string;
        managerId: string;
        token: string;
      };

      const joinRes = await fetch(`${baseHttp}/api/rooms/${hostAuth.code}/join`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ managerName: 'Joao', pin: '4321' }),
      });
      expect(joinRes.status).toBe(200);
      const friendAuth = (await joinRes.json()) as {
        code: string;
        managerId: string;
        token: string;
      };

      // Wrong PIN rejection (C8)
      const badPinRes = await fetch(`${baseHttp}/api/rooms/${hostAuth.code}/join`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ managerName: 'Joao', pin: '9999' }),
      });
      expect(badPinRes.status).toBe(400);

      const cHost = new TestWsClient(
        `${baseWs}/ws?code=${hostAuth.code}&token=${hostAuth.token}`,
      );
      const cFriend = new TestWsClient(
        `${baseWs}/ws?code=${hostAuth.code}&token=${friendAuth.token}`,
      );
      clients.push(cHost, cFriend);

      await cHost.waitFor((s) => Object.keys(s.managers).length === 2);
      await cFriend.waitFor((s) => Object.keys(s.managers).length === 2);

      // 2. Lobby club lock (C3)
      cHost.send({ type: 'lobby:select_club', clubId: 'flamengo' });
      await cFriend.waitFor(
        (s) => s.managers[hostAuth.managerId]?.clubId === 'flamengo',
      );
      cFriend.send({ type: 'lobby:select_club', clubId: 'flamengo' });
      await cFriend.waitForError('CLUB_TAKEN');

      cFriend.send({ type: 'lobby:select_club', clubId: 'palmeiras' });
      await cHost.waitFor(
        (s) => s.managers[friendAuth.managerId]?.clubId === 'palmeiras',
      );

      cHost.send({ type: 'lobby:start_game' });
      await cHost.waitFor((s) => s.phase === 'BETWEEN_ROUNDS');
      await cFriend.waitFor((s) => s.phase === 'BETWEEN_ROUNDS');

      // 3. C1 Secret AI offer + C7 human offer unready
      const aiTarget = Object.values(cHost.latest!.world.players).find(
        (p) => p.clubId === 'coritiba',
      )!;
      cHost.send({
        type: 'transfer:make_offer',
        playerId: aiTarget.id,
        amount: aiTarget.marketValue + 500_000,
        offeredSalary: aiTarget.salary + 5_000,
      });
      const hostAfterOffer = await cHost.waitFor(
        (s) => Object.keys(s.world.offers).length === 1,
      );
      // Friend must NOT see Host's pending AI offer before round turn!
      expect(Object.keys(cFriend.latest!.world.offers)).toHaveLength(0);
      expect(hostAfterOffer.world.clubs['flamengo']!.reservedFunds).toBeGreaterThan(0);

      // Friend marks ready, then receives a human offer from Host -> Friend becomes unready (C7)
      cFriend.send({ type: 'round:toggle_ready', ready: true });
      await cFriend.waitFor(
        (s) => s.managers[friendAuth.managerId]?.ready === true,
      );
      const palTarget = cFriend.latest!.world.clubs['palmeiras']!.lineup[1]!;
      cHost.send({
        type: 'transfer:make_offer',
        playerId: palTarget,
        amount: 1_000_000,
        offeredSalary: 20_000,
      });
      await cFriend.waitFor(
        (s) => s.managers[friendAuth.managerId]?.ready === false,
      );

      // 4. Live matchday with simultaneous pause (C4) and speed 4x
      cHost.send({ type: 'match:set_speed', speed: 4 });
      cFriend.send({ type: 'match:set_speed', speed: 4 });
      cHost.send({ type: 'round:toggle_ready', ready: true });
      cFriend.send({ type: 'round:toggle_ready', ready: true });

      await cHost.waitFor((s) => s.phase === 'MATCHDAY_LIVE');

      // Both pause simultaneously (C4)
      cHost.send({ type: 'match:pause' });
      cFriend.send({ type: 'match:pause' });
      await cHost.waitFor((s) => (s.live?.pausedBy.length ?? 0) === 2);

      // Host resumes, but Friend is still paused -> must remain paused!
      cHost.send({ type: 'match:resume' });
      await cHost.waitFor((s) => s.live?.pausedBy.length === 1);
      expect(cHost.latest!.live?.pausedBy).toContain(friendAuth.managerId);

      // Test live formation change + live position swap while match is paused
      const flaMatch = Object.values(cHost.latest!.live!.matches).find(
        (m) => m.home.clubId === 'flamengo' || m.away.clubId === 'flamengo',
      )!;
      const flaSide = flaMatch.home.clubId === 'flamengo' ? 'home' : 'away';
      cHost.send({
        type: 'match:change_tactics',
        fixtureId: flaMatch.fixtureId,
        tactics: { formation: '3-5-2', style: 'OFENSIVO', marking: 'NORMAL' },
      });
      const afterLiveTactics = await cHost.waitFor(
        (s) => s.live?.matches[flaMatch.fixtureId]?.[flaSide].tactics.formation === '3-5-2',
      );
      const livePitch = afterLiveTactics.live!.matches[flaMatch.fixtureId]![flaSide].onPitch;
      const swapA = livePitch[9]!;
      const swapB = livePitch[10]!;
      cHost.send({
        type: 'match:swap_positions',
        fixtureId: flaMatch.fixtureId,
        playerAId: swapA,
        playerBId: swapB,
      });
      await cHost.waitFor(
        (s) => s.live?.matches[flaMatch.fixtureId]?.[flaSide].onPitch[9] === swapB,
      );

      // Friend resumes -> match advances to halftime or end; set INSTANT to finish fast
      cHost.send({ type: 'match:set_speed', speed: 'INSTANT' });
      cFriend.send({ type: 'match:set_speed', speed: 'INSTANT' });
      cFriend.send({ type: 'match:resume' });

      const postMatch = await cHost.waitFor(
        (s) => s.phase === 'POST_MATCH',
        12000,
      );
      expect(postMatch.world.currentRound).toBe(2);
      // Verify stamina dropped on outfield starters who played 90 minutes (didn't stay stuck at 100%)
      const flaStarterPlayed = postMatch.world.clubs['flamengo']!.lineup.find(
        (id) => postMatch.world.players[id]?.position !== 'GOL',
      )!;
      expect(postMatch.world.players[flaStarterPlayed]!.energy).toBeLessThan(100);
      expect(Object.keys(postMatch.world.nationalTeams)).toHaveLength(8);
      expect(postMatch.world.roundLabels[2]).toContain('Estaduais');

      // Continue to BETWEEN_ROUNDS and test tactics/lineup/ticket price updates
      cHost.send({ type: 'round:continue_after_match' });
      await cHost.waitFor((s) => s.phase === 'BETWEEN_ROUNDS');

      // Change formation to 4-3-3 -> auto-adjusts starters to 3 forwards
      cHost.send({
        type: 'club:update_tactics',
        tactics: { formation: '4-3-3', style: 'OFENSIVO', marking: 'NORMAL' },
      });
      const afterTactics = await cHost.waitFor(
        (s) => s.world.clubs['flamengo']?.tactics.formation === '4-3-3',
      );
      const flaStarters = afterTactics.world.clubs['flamengo']!.lineup;
      const ataCount = flaStarters.filter(
        (id) => afterTactics.world.players[id]?.position === 'ATA',
      ).length;
      expect(ataCount).toBe(3);

      // Swap starter and bench player
      const flaClub = afterTactics.world.clubs['flamengo']!;
      const starterSwapIdx = flaClub.lineup.findIndex(
        (id) => afterTactics.world.players[id]?.position !== 'GOL',
      );
      const benchIn = flaClub.bench[0]!;
      const swappedLineup = [...flaClub.lineup];
      const swappedBench = [...flaClub.bench];
      const oldStarter = swappedLineup[starterSwapIdx]!;
      swappedLineup[starterSwapIdx] = benchIn;
      swappedBench[0] = oldStarter;
      cHost.send({
        type: 'club:update_lineup',
        lineup: swappedLineup,
        bench: swappedBench,
      });
      await cHost.waitFor((s) =>
        s.world.clubs['flamengo']!.lineup.includes(benchIn),
      );

      // Set ticket price
      cHost.send({ type: 'club:set_ticket_price', ticketPrice: 95 });
      await cHost.waitFor(
        (s) => s.world.clubs['flamengo']?.ticketPrice === 95,
      );

      cHost.close();
      cFriend.close();
      await app.close();
      closedApp1 = true;

      // 5. Reopen server from SQLite file and verify save persistence + PIN reconnection
      const { app: app2 } = await createFootbrasServer({ sqlitePath: dbPath });
      app2ToClose = app2;
      const addr2 = await app2.listen({ port: 0, host: '127.0.0.1' });
      const rejoinRes = await fetch(`${addr2}/api/rooms/${hostAuth.code}/join`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ managerName: 'Joao', pin: '4321' }),
      });
      expect(rejoinRes.status).toBe(200);
      const rejoinAuth = (await rejoinRes.json()) as { token: string };

      const cRejoin = new TestWsClient(
        `${addr2.replace('http://', 'ws://')}/ws?code=${hostAuth.code}&token=${rejoinAuth.token}`,
      );
      clients.push(cRejoin);
      const restored = await cRejoin.waitFor((s) => s.phase === 'BETWEEN_ROUNDS');
      expect(restored.world.currentRound).toBe(2);
      expect(restored.managers[friendAuth.managerId]?.clubId).toBe('palmeiras');
      expect(restored.world.clubs['flamengo']?.tactics.formation).toBe('4-3-3');
      expect(restored.world.clubs['flamengo']?.ticketPrice).toBe(95);

      // 6. Test manager:remove (non-host rejected, host kicks friend cleanly)
      const cHostRejoin = await fetch(`${addr2}/api/rooms/${hostAuth.code}/join`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ managerName: 'Matheus', pin: '1234' }),
      });
      const hostRejoinAuth = (await cHostRejoin.json()) as { token: string };
      const cHost2 = new TestWsClient(
        `${addr2.replace('http://', 'ws://')}/ws?code=${hostAuth.code}&token=${hostRejoinAuth.token}`,
      );
      clients.push(cHost2);
      await cHost2.waitFor((s) => s.managers[hostAuth.managerId]?.connected === true);

      // Non-host cannot remove host
      cRejoin.send({ type: 'manager:remove', targetManagerId: hostAuth.managerId });
      await cRejoin.waitForError('NOT_HOST');

      // Host removes friend -> friend receives KICKED and is removed from managers
      cHost2.send({ type: 'manager:remove', targetManagerId: friendAuth.managerId });
      await cRejoin.waitForError('KICKED');
      const afterKick = await cHost2.waitFor(
        (s) => Object.keys(s.managers).length === 1,
      );
      expect(afterKick.managers[friendAuth.managerId]).toBeUndefined();

      // 7. Marco 3 WS flows: Sponsor, Stadium Upgrade, Youth Academy Promotion & Custom Pack API
      const flaState = afterKick.world.clubs['flamengo']!;
      const sponsorOffer = flaState.availableSponsors?.[0];
      expect(sponsorOffer).toBeDefined();
      cHost2.send({ type: 'club:sign_sponsor', sponsorOfferId: sponsorOffer!.id });
      const afterSponsor = await cHost2.waitFor(
        (s) => s.world.clubs['flamengo']?.sponsor?.id === sponsorOffer!.id,
      );
      expect(afterSponsor.world.clubs['flamengo']?.sponsor?.name).toBe(sponsorOffer!.name);

      cHost2.send({
        type: 'club:upgrade_stadium',
        upgradeType: 'CAPACITY',
        seatsToAdd: 5_000,
      });
      await cHost2.waitFor((s) => Boolean(s.world.clubs['flamengo']?.stadiumUpgrade));

      const firstProspect = afterSponsor.world.clubs['flamengo']?.youthSquad?.[0];
      expect(firstProspect).toBeDefined();
      cHost2.send({ type: 'club:promote_youth', prospectId: firstProspect!.id });
      const afterPromote = await cHost2.waitFor((s) =>
        Boolean(s.world.players[firstProspect!.id]),
      );
      expect(afterPromote.world.players[firstProspect!.id]?.isYouthAcademy).toBe(true);

      // Custom Pack validation & room creation with customPack
      const defaultPackRes = await fetch(`${addr2}/api/packs/default`);
      expect(defaultPackRes.status).toBe(200);
      const customPack = (await defaultPackRes.json()) as {
        name: string;
        version: string;
        clubs: Array<{ id: string; name: string }>;
      };
      customPack.name = 'Pack Personalizado Amigos';
      customPack.clubs[0]!.name = 'Flamengo Custom FC';

      const valRes = await fetch(`${addr2}/api/packs/validate`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(customPack),
      });
      expect(valRes.status).toBe(200);

      const customRoomRes = await fetch(`${addr2}/api/rooms`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          roomName: 'Liga Custom',
          hostName: 'EditorHost',
          hostPin: '9999',
          seed: 777,
          customPack,
        }),
      });
      expect(customRoomRes.status).toBe(201);
      const customAuth = (await customRoomRes.json()) as { code: string; token: string };
      const cCustom = new TestWsClient(
        `${addr2.replace('http://', 'ws://')}/ws?code=${customAuth.code}&token=${customAuth.token}`,
      );
      clients.push(cCustom);
      const customSync = await cCustom.waitFor((s) => s.phase === 'LOBBY');
      expect(customSync.world.clubs[customPack.clubs[0]!.id]?.name).toBe('Flamengo Custom FC');
    } finally {
      for (const c of clients) {
        c.close();
      }
      if (!closedApp1) {
        await app.close();
      }
      if (app2ToClose) {
        await app2ToClose.close();
      }
    }
  });
});
