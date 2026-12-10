import {
  ArrowRight,
  Check,
  FastForward,
  Pause,
  Play,
  RefreshCw,
  ShieldAlert,
  Trophy,
} from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import {
  computeDivisionStandings,
  computeGoldenBallRanking,
  computeTopScorers,
} from '@footbras/engine';
import type {
  ClientMessage,
  ClientRoomState,
  ClubTactics,
  MatchLiveState,
  MatchSpeed,
  WorldState,
} from '@footbras/shared';
import { ClubBadge } from '../components/ClubBadge';
import { FifaSquadBoard } from '../components/FifaSquadBoard';
import {
  playCardSound,
  playConcededGoalSound,
  playGoalSound,
  playWhistle,
} from '../lib/sfx';

interface LiveMatchScreenProps {
  room: ClientRoomState;
  onSend: (msg: ClientMessage) => void;
}

const SPEEDS: Array<{ value: MatchSpeed; label: string }> = [
  { value: 1, label: '1x' },
  { value: 2, label: '2x' },
  { value: 4, label: '4x' },
  { value: 'INSTANT', label: 'Pular' },
];

export function LiveMatchScreen({ room, onSend }: LiveMatchScreenProps) {
  const [showSubPanel, setShowSubPanel] = useState(false);
  const [selectedLiveId, setSelectedLiveId] = useState<string | null>(null);
  const [clickedContinue, setClickedContinue] = useState(false);

  useEffect(() => {
    setClickedContinue(false);
  }, [room.phase, room.world.currentRound]);

  const viewer = room.managers[room.viewerManagerId];
  const myClubId = viewer?.clubId ?? null;
  const myNtId = viewer?.nationalTeamId ?? null;
  const live = room.live;

  const matchesList = useMemo(
    () => (live ? Object.values(live.matches) : []),
    [live],
  );

  const myMatch: MatchLiveState | undefined = useMemo(() => {
    const clubMatch = myClubId
      ? matchesList.find(
          (m) => !m.isNationalMatch && (m.home.clubId === myClubId || m.away.clubId === myClubId),
        )
      : undefined;
    if (clubMatch) return clubMatch;

    const ntMatch = myNtId
      ? matchesList.find(
          (m) => m.isNationalMatch && (m.home.clubId === myNtId || m.away.clubId === myNtId),
        )
      : undefined;
    return ntMatch ?? matchesList[0];
  }, [matchesList, myClubId, myNtId]);

  const activeControlledId = myMatch
    ? myMatch.isNationalMatch
      ? myNtId
      : myClubId
    : null;
  const mySide =
    myMatch && activeControlledId && myMatch.home.clubId === activeControlledId
      ? 'home'
      : myMatch && activeControlledId && myMatch.away.clubId === activeControlledId
        ? 'away'
        : null;
  const myTeamLive =
    myMatch && mySide === 'home'
      ? myMatch.home
      : myMatch && mySide === 'away'
        ? myMatch.away
        : null;

  // Optimistic local tactics so clicks respond immediately even during fast ticks
  const [localLiveTactics, setLocalLiveTactics] = useState<ClubTactics>(
    myTeamLive?.tactics ?? { formation: '4-4-2', style: 'EQUILIBRADO', marking: 'NORMAL' },
  );

  useEffect(() => {
    if (myTeamLive?.tactics) {
      setLocalLiveTactics(myTeamLive.tactics);
    }
  }, [
    myMatch?.fixtureId,
    myTeamLive?.tactics.formation,
    myTeamLive?.tactics.style,
    myTeamLive?.tactics.marking,
  ]);

  // Automatically open the FIFA tactical board at halftime or when auto-paused (red card / injury)
  useEffect(() => {
    if (live?.halftimePaused && myTeamLive) {
      setShowSubPanel(true);
    }
  }, [live?.halftimePaused, Boolean(myTeamLive)]);

  const pausedByMeNow = Boolean(viewer && live?.pausedBy.includes(viewer.id));
  useEffect(() => {
    if (pausedByMeNow && myTeamLive) {
      setShowSubPanel(true);
    }
  }, [pausedByMeNow, Boolean(myTeamLive)]);

  // Trigger lightweight Web Audio match SFX (whistle, goal, red card) on new live events
  const lastFixtureRef = useRef<string | null>(null);
  const lastEventCountRef = useRef<number>(0);

  useEffect(() => {
    if (!myMatch) return;
    if (lastFixtureRef.current !== myMatch.fixtureId) {
      lastFixtureRef.current = myMatch.fixtureId;
      lastEventCountRef.current = myMatch.events.length;
      if (room.phase === 'MATCHDAY_LIVE' && myMatch.minute <= 2) {
        playWhistle('START');
      }
      return;
    }

    if (myMatch.events.length > lastEventCountRef.current) {
      const newEvents = myMatch.events.slice(lastEventCountRef.current);
      lastEventCountRef.current = myMatch.events.length;
      for (const ev of newEvents) {
        if (ev.type === 'GOAL') {
          if (activeControlledId && ev.clubId && ev.clubId !== activeControlledId) {
            playConcededGoalSound();
          } else {
            playGoalSound();
          }
          break;
        } else if (ev.type === 'FULLTIME') {
          playWhistle('FULLTIME');
          break;
        } else if (ev.type === 'HALFTIME') {
          playWhistle('HALFTIME');
          break;
        } else if (ev.type === 'RED_CARD') {
          playCardSound();
          break;
        }
      }
    }
  }, [myMatch?.fixtureId, myMatch?.events.length, myMatch?.minute, room.phase]);

  const friendMatches = useMemo(() => {
    const humanClubs = new Set(
      Object.values(room.managers)
        .map((m) => m.clubId)
        .filter((id): id is string => Boolean(id)),
    );
    const humanNts = new Set(
      Object.values(room.managers)
        .map((m) => m.nationalTeamId)
        .filter((id): id is string => Boolean(id)),
    );
    return matchesList.filter(
      (m) =>
        m.fixtureId !== myMatch?.fixtureId &&
        (m.isNationalMatch
          ? humanNts.has(m.home.clubId) || humanNts.has(m.away.clubId)
          : humanClubs.has(m.home.clubId) || humanClubs.has(m.away.clubId)),
    );
  }, [matchesList, myMatch, room.managers]);

  const myClub = myClubId ? room.world.clubs[myClubId] : undefined;
  const liveStandings = useMemo(() => {
    if (!myClub || myClub.division === 'EXT') return [];
    return computeDivisionStandings(
      room.world as unknown as WorldState,
      myClub.division,
      room.phase === 'MATCHDAY_LIVE' && live ? live.matches : undefined,
    );
  }, [myClub, room.world, room.phase, live]);

  if (!live || !myMatch) {
    return (
      <div className="mx-auto max-w-4xl px-4 py-12 text-center text-slate-300">
        Preparando partidas da rodada...
      </div>
    );
  }

  const getTeamEntity = (id: string, isNational?: boolean) =>
    isNational
      ? room.world.nationalTeams?.[id]
      : room.world.clubs[id] ?? room.world.nationalTeams?.[id];

  const homeClub = getTeamEntity(myMatch.home.clubId, myMatch.isNationalMatch)!;
  const awayClub = getTeamEntity(myMatch.away.clubId, myMatch.isNationalMatch)!;
  const myControlledEntity = activeControlledId
    ? getTeamEntity(activeControlledId, myMatch.isNationalMatch)
    : undefined;

  const isPausedByMe = Boolean(viewer && live.pausedBy.includes(viewer.id));
  const pausedNames = live.pausedBy
    .map((id) => room.managers[id]?.name)
    .filter(Boolean)
    .join(', ');
  const isHalftimeReady = Boolean(
    viewer && live.halftimeReadyManagerIds.includes(viewer.id),
  );

  const handleTogglePause = () => {
    if (isPausedByMe) {
      setShowSubPanel(false);
      setSelectedLiveId(null);
      onSend({ type: 'match:resume' });
    } else {
      setShowSubPanel(true);
      onSend({ type: 'match:pause' });
    }
  };

  const handleTacticsChange = (partial: Partial<ClubTactics>) => {
    if (!myTeamLive || !myMatch) return;
    const next: ClubTactics = { ...localLiveTactics, ...partial };
    setLocalLiveTactics(next);
    setSelectedLiveId(null);
    onSend({
      type: 'match:change_tactics',
      fixtureId: myMatch.fixtureId,
      tactics: next,
    });
  };

  const handleLiveMoveToSlot = (playerId: string, targetSlotIndex: number) => {
    if (!myTeamLive || !myMatch) return;
    if (!myTeamLive.onPitch.includes(playerId)) return;
    onSend({
      type: 'match:move_to_slot',
      fixtureId: myMatch.fixtureId,
      playerId,
      targetSlotIndex,
    });
    setSelectedLiveId(null);
  };

  // Unified live interaction:
  // - OnPitch <-> OnPitch: swap positions on the pitch (free, 0 subs used)
  // - OnPitch <-> Bench (either order): substitute directly into that pitch slot
  const handleLiveSwapOrSub = (idA: string, idB: string) => {
    if (!myTeamLive || !myMatch || idA === idB) {
      setSelectedLiveId(null);
      return;
    }
    const aOnPitch = myTeamLive.onPitch.includes(idA);
    const bOnPitch = myTeamLive.onPitch.includes(idB);
    const aOnBench = myTeamLive.bench.includes(idA);
    const bOnBench = myTeamLive.bench.includes(idB);

    if (aOnPitch && bOnPitch) {
      onSend({
        type: 'match:swap_positions',
        fixtureId: myMatch.fixtureId,
        playerAId: idA,
        playerBId: idB,
      });
      setSelectedLiveId(null);
      return;
    }

    if (aOnPitch && bOnBench) {
      if (myTeamLive.substitutionsMade < 5) {
        onSend({
          type: 'match:substitute',
          fixtureId: myMatch.fixtureId,
          outPlayerId: idA,
          inPlayerId: idB,
        });
      }
      setSelectedLiveId(null);
      return;
    }

    if (aOnBench && bOnPitch) {
      if (myTeamLive.substitutionsMade < 5) {
        onSend({
          type: 'match:substitute',
          fixtureId: myMatch.fixtureId,
          outPlayerId: idB,
          inPlayerId: idA,
        });
      }
      setSelectedLiveId(null);
      return;
    }

    setSelectedLiveId(idB);
  };

  return (
    <div className="mx-auto max-w-7xl px-4 py-6 space-y-6">
      {/* Control Bar */}
      <section className="rounded-2xl border border-slate-800 bg-slate-900/90 p-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3 flex-wrap">
          {room.phase === 'MATCHDAY_LIVE' ? (
            <>
              <button
                type="button"
                onClick={handleTogglePause}
                className={`inline-flex min-h-[44px] items-center gap-2 rounded-xl px-4 py-2 text-xs font-black transition cursor-pointer ${
                  isPausedByMe
                    ? 'bg-emerald-500 text-slate-950 hover:bg-emerald-400'
                    : 'bg-amber-400 text-slate-950 hover:bg-amber-300'
                }`}
              >
                {isPausedByMe ? (
                  <>
                    <Play className="h-4 w-4" /> Retomar Jogo
                  </>
                ) : (
                  <>
                    <Pause className="h-4 w-4" /> Pausar e Mexer
                  </>
                )}
              </button>

              {myTeamLive && (
                <button
                  type="button"
                  onClick={() => setShowSubPanel((v) => !v)}
                  className={`inline-flex min-h-[44px] items-center gap-1.5 rounded-xl border px-3 py-2 text-xs font-bold transition cursor-pointer ${
                    showSubPanel
                      ? 'border-lime-300 bg-lime-300/15 text-lime-200'
                      : 'border-slate-700 bg-slate-800 text-slate-200 hover:bg-slate-700'
                  }`}
                >
                  <RefreshCw className="h-3.5 w-3.5" />
                  {showSubPanel ? 'Ocultar Campo' : 'Campo & Substituições'} ({myTeamLive.substitutionsMade}/5)
                </button>
              )}

              {live.pausedBy.length > 0 && (
                <span className="rounded-lg border border-amber-500/40 bg-amber-500/15 px-3 py-1.5 text-xs font-bold text-amber-200">
                  Pausado por: {pausedNames}
                </span>
              )}

              {viewer?.isHost && (live.pausedBy.length > 0 || live.halftimePaused) && (
                <button
                  type="button"
                  onClick={() => onSend({ type: 'match:force_resume' })}
                  className="inline-flex items-center gap-1 rounded-lg border border-rose-500/40 bg-rose-500/15 px-2.5 py-1.5 text-[11px] font-bold text-rose-200 hover:bg-rose-500/25 cursor-pointer"
                >
                  <ShieldAlert className="h-3.5 w-3.5" />
                  Forçar retomada
                </button>
              )}
            </>
          ) : (
            <div className="flex flex-wrap items-center gap-3">
              <span className="rounded-lg bg-emerald-500/20 px-3 py-1.5 text-xs font-black text-emerald-300 uppercase">
                Rodada Finalizada
              </span>
              {!room.world.seasonEnded ? (
                <button
                  type="button"
                  disabled={clickedContinue}
                  onClick={() => {
                    setClickedContinue(true);
                    onSend({ type: 'round:continue_after_match' });
                  }}
                  className={`inline-flex min-h-[44px] items-center gap-2 rounded-xl px-5 py-2 text-sm font-black transition ${
                    clickedContinue
                      ? 'bg-sky-500/25 border border-sky-400/60 text-sky-200 cursor-default'
                      : 'bg-emerald-500 text-slate-950 hover:bg-emerald-400 cursor-pointer active:scale-95'
                  }`}
                >
                  {clickedContinue ? (
                    <>
                      <Check className="h-4 w-4 stroke-[3]" />
                      {viewer?.isHost ? 'Avançando...' : 'Pronto! Aguardando amigos...'}
                    </>
                  ) : (
                    <>
                      Continuar para Próxima Rodada
                      <ArrowRight className="h-4 w-4" />
                    </>
                  )}
                </button>
              ) : viewer?.isHost ? (
                <button
                  type="button"
                  onClick={() => onSend({ type: 'season:advance' })}
                  className="inline-flex min-h-[44px] items-center gap-2 rounded-xl bg-amber-400 px-5 py-2 text-sm font-black text-slate-950 hover:bg-amber-300 cursor-pointer"
                >
                  <Trophy className="h-4 w-4" />
                  Encerrar Temporada e Iniciar {room.world.seasonYear + 1}
                </button>
              ) : (
                <span className="text-xs text-amber-300 font-bold">
                  Temporada encerrada! Aguardando o criador avançar para {room.world.seasonYear + 1}.
                </span>
              )}
            </div>
          )}
        </div>

        {room.phase === 'MATCHDAY_LIVE' && (
          <div className="flex items-center gap-1.5">
            <FastForward className="h-3.5 w-3.5 text-slate-400 mr-1" />
            {SPEEDS.map((s) => (
              <button
                key={String(s.value)}
                type="button"
                onClick={() => onSend({ type: 'match:set_speed', speed: s.value })}
                className={`min-h-[36px] rounded-lg px-2.5 py-1 text-xs font-black cursor-pointer ${
                  viewer?.preferredSpeed === s.value
                    ? 'bg-emerald-500 text-slate-950'
                    : 'bg-slate-800 text-slate-300 hover:bg-slate-700'
                }`}
              >
                {s.label}
              </button>
            ))}
            <span className="ml-1 text-[11px] text-slate-400">
              (Sala: {live.effectiveSpeed === 'INSTANT' ? 'Pular' : `${live.effectiveSpeed}x`})
            </span>
          </div>
        )}
      </section>

      {/* Halftime Banner */}
      {room.phase === 'MATCHDAY_LIVE' && live.halftimePaused && (
        <div className="rounded-2xl border border-amber-400/50 bg-amber-950/40 p-4 flex flex-wrap items-center justify-between gap-4">
          <div>
            <p className="text-sm font-black text-amber-300">
              INTERVALO (45&apos;) — Hora de ajustar o esquema no campo ou fazer substituições!
            </p>
            <p className="text-xs text-slate-300">
              O 2º tempo começará assim que todos os técnicos clicarem em Continuar.
            </p>
          </div>
          <button
            type="button"
            disabled={isHalftimeReady}
            onClick={() => onSend({ type: 'match:halftime_ready' })}
            className="min-h-[44px] rounded-xl bg-amber-400 px-5 py-2 text-sm font-black text-slate-950 hover:bg-amber-300 disabled:opacity-60 cursor-pointer"
          >
            {isHalftimeReady ? 'Aguardando amigo...' : 'Continuar 2º Tempo'}
          </button>
        </div>
      )}

      {/* Full-width FIFA Tactical Board during live match (when open) */}
      {showSubPanel && myTeamLive && room.phase === 'MATCHDAY_LIVE' && (
        <FifaSquadBoard
          mode="LIVE"
          tactics={localLiveTactics}
          lineupIds={myTeamLive.onPitch}
          benchIds={myTeamLive.bench}
          players={room.world.players}
          clubsMap={room.world.clubs}
          primaryColor={myControlledEntity?.primaryColor ?? '#10B981'}
          secondaryColor={myControlledEntity?.secondaryColor ?? '#FFFFFF'}
          selectedPlayerId={selectedLiveId}
          yellowCardedIds={myTeamLive.yellowCarded}
          injuredIds={myTeamLive.injuredOut}
          sentOffCount={myTeamLive.sentOff.length}
          substitutionsMade={myTeamLive.substitutionsMade}
          maxSubstitutions={5}
          onSelectPlayer={setSelectedLiveId}
          onSwapOrSub={handleLiveSwapOrSub}
          onMoveToSlot={handleLiveMoveToSlot}
          onUpdateTactics={handleTacticsChange}
        />
      )}

      {/* End of season summary with all champions */}
      {room.phase === 'POST_MATCH' && room.world.seasonEnded && (() => {
        const wFull = room.world as unknown as WorldState;
        const isEu = room.world.worldMode === 'EUROPE';
        const champA = computeDivisionStandings(wFull, 'A')[0]?.clubName ?? 'N/D';
        const champB = !isEu ? computeDivisionStandings(wFull, 'B')[0]?.clubName : undefined;
        const champC = !isEu ? computeDivisionStandings(wFull, 'C')[0]?.clubName : undefined;
        const champD = !isEu ? computeDivisionStandings(wFull, 'D')[0]?.clubName : undefined;
        const cupComp = room.world.competitions['copa-do-brasil'];
        const cupChamp = cupComp?.championClubId ? room.world.clubs[cupComp.championClubId]?.name : undefined;
        const priContComp = room.world.competitions[isEu ? 'champions-league' : 'libertadores'];
        const priContChamp = priContComp?.championClubId ? room.world.clubs[priContComp.championClubId]?.name : undefined;
        const secContComp = room.world.competitions[isEu ? 'europa-league' : 'sul-americana'];
        const secContChamp = secContComp?.championClubId ? room.world.clubs[secContComp.championClubId]?.name : undefined;
        const caComp = room.world.competitions['copa-america'];
        const caChamp = caComp?.championClubId ? room.world.nationalTeams?.[caComp.championClubId]?.name : undefined;
        const topScorer = computeTopScorers(wFull, 1)[0];
        const goldenBall = computeGoldenBallRanking(wFull, 1)[0];

        return (
          <div className="rounded-2xl border border-amber-400/40 bg-gradient-to-r from-amber-950/50 to-emerald-950/40 p-5 space-y-4">
            <div>
              <h2 className="text-lg font-black text-amber-300 flex items-center gap-2">
                <Trophy className="h-5 w-5" />
                Fim da Temporada {room.world.seasonYear} — Quadro de Campeões!
              </h2>
              <p className="text-xs text-slate-200 mt-0.5">
                Todas as competições foram concluídas! Os títulos e prêmios abaixo ficarão salvos na Galeria de Campeões.
              </p>
            </div>
            <div className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-4 text-xs">
              <div className="rounded-xl border border-emerald-500/30 bg-slate-950/70 p-3">
                <span className="text-[10px] font-bold uppercase text-emerald-400">
                  {isEu ? (room.world.primaryLeagueName ?? 'Liga') : 'Brasileirão Série A'}
                </span>
                <p className="mt-0.5 text-sm font-black text-white">🏆 {champA}</p>
              </div>
              {cupChamp && (
                <div className="rounded-xl border border-amber-500/30 bg-slate-950/70 p-3">
                  <span className="text-[10px] font-bold uppercase text-amber-300">
                    {cupComp?.name ?? 'Copa'}
                  </span>
                  <p className="mt-0.5 text-sm font-black text-white">🏆 {cupChamp}</p>
                </div>
              )}
              {priContChamp && (
                <div className="rounded-xl border border-sky-500/30 bg-slate-950/70 p-3">
                  <span className="text-[10px] font-bold uppercase text-sky-300">
                    {priContComp?.name}
                  </span>
                  <p className="mt-0.5 text-sm font-black text-white">🏆 {priContChamp}</p>
                </div>
              )}
              {secContChamp && (
                <div className="rounded-xl border border-indigo-500/30 bg-slate-950/70 p-3">
                  <span className="text-[10px] font-bold uppercase text-indigo-300">
                    {secContComp?.name}
                  </span>
                  <p className="mt-0.5 text-sm font-black text-white">🏆 {secContChamp}</p>
                </div>
              )}
              {champB && (
                <div className="rounded-xl border border-slate-800 bg-slate-950/70 p-3">
                  <span className="text-[10px] font-bold uppercase text-slate-400">Série B</span>
                  <p className="mt-0.5 font-extrabold text-white">{champB}</p>
                </div>
              )}
              {champC && (
                <div className="rounded-xl border border-slate-800 bg-slate-950/70 p-3">
                  <span className="text-[10px] font-bold uppercase text-slate-400">Série C</span>
                  <p className="mt-0.5 font-extrabold text-white">{champC}</p>
                </div>
              )}
              {champD && (
                <div className="rounded-xl border border-slate-800 bg-slate-950/70 p-3">
                  <span className="text-[10px] font-bold uppercase text-slate-400">Série D</span>
                  <p className="mt-0.5 font-extrabold text-white">{champD}</p>
                </div>
              )}
              {caChamp && (
                <div className="rounded-xl border border-emerald-500/30 bg-slate-950/70 p-3">
                  <span className="text-[10px] font-bold uppercase text-emerald-300">Copa América</span>
                  <p className="mt-0.5 font-extrabold text-white">{caChamp}</p>
                </div>
              )}
              {goldenBall && (
                <div className="rounded-xl border border-yellow-500/30 bg-slate-950/70 p-3">
                  <span className="text-[10px] font-bold uppercase text-yellow-300">🏅 Bola de Ouro</span>
                  <p className="mt-0.5 font-extrabold text-white">
                    {goldenBall.playerName} <span className="text-slate-400">({goldenBall.clubShortName})</span>
                  </p>
                </div>
              )}
              {topScorer && (
                <div className="rounded-xl border border-emerald-500/30 bg-slate-950/70 p-3">
                  <span className="text-[10px] font-bold uppercase text-emerald-300">⚽ Artilheiro</span>
                  <p className="mt-0.5 font-extrabold text-white">
                    {topScorer.playerName} ({topScorer.goals}G)
                  </p>
                </div>
              )}
            </div>
          </div>
        );
      })()}

      <div className="grid gap-6 lg:grid-cols-3">
        {/* Main Match Scoreboard + Narration */}
        <div className="lg:col-span-2 space-y-4">
          <section className="rounded-2xl border border-slate-800 bg-slate-900/80 p-5 space-y-4">
            <div className="flex items-center justify-between text-xs text-slate-400">
              <span className="font-bold uppercase tracking-wider text-emerald-400">
                {room.world.competitions[myMatch.competitionId]?.name}
              </span>
              <span className="font-mono font-bold tabular-nums">
                Público: {myMatch.attendance.toLocaleString('pt-BR')}
              </span>
            </div>

            <div className="grid grid-cols-[1fr_auto_1fr] items-center gap-4 py-2">
              <div className="flex items-center justify-end gap-3 text-right min-w-0">
                <span className="truncate text-base sm:text-xl font-black text-white">
                  {homeClub.name}
                </span>
                <ClubBadge
                  shortName={homeClub.shortName}
                  primaryColor={homeClub.primaryColor}
                  secondaryColor={homeClub.secondaryColor}
                  size="lg"
                />
              </div>

              <div className="text-center px-3">
                <div className="text-3xl sm:text-5xl font-black tracking-tight text-white tabular-nums">
                  {myMatch.homeGoals} <span className="text-slate-500">x</span> {myMatch.awayGoals}
                </div>
                <div className="mt-1 inline-block rounded-full bg-emerald-500/20 px-3 py-0.5 font-mono text-xs font-black text-emerald-300 tabular-nums">
                  {myMatch.finished ? 'FINAL' : `${myMatch.minute}'`}
                </div>
              </div>

              <div className="flex items-center gap-3 min-w-0">
                <ClubBadge
                  shortName={awayClub.shortName}
                  primaryColor={awayClub.primaryColor}
                  secondaryColor={awayClub.secondaryColor}
                  size="lg"
                />
                <span className="truncate text-base sm:text-xl font-black text-white">
                  {awayClub.name}
                </span>
              </div>
            </div>

            {myMatch.penaltyShootout && (
              <div className="rounded-xl border border-amber-500/40 bg-amber-950/30 p-3 text-center text-xs font-bold text-amber-200">
                Pênaltis: {homeClub.shortName} {myMatch.penaltyShootout.homeScore} x{' '}
                {myMatch.penaltyShootout.awayScore} {awayClub.shortName} — Classificado:{' '}
                {getTeamEntity(myMatch.penaltyShootout.winnerClubId, myMatch.isNationalMatch)?.name}
              </div>
            )}

            {/* Progress bar */}
            <div className="h-2 w-full rounded-full bg-slate-800 overflow-hidden">
              <div
                className="h-full bg-emerald-500 transition-all duration-150"
                style={{ width: `${Math.min(100, (myMatch.minute / 90) * 100)}%` }}
              />
            </div>

            {/* Live Events Feed */}
            <div className="rounded-xl border border-slate-800 bg-slate-950/70 p-3 max-h-[300px] overflow-y-auto space-y-1.5">
              {myMatch.events.length === 0 ? (
                <p className="text-xs text-slate-400 text-center py-4">
                  Bola rolando! Aguardando os primeiros lances...
                </p>
              ) : (
                [...myMatch.events].reverse().map((ev, idx) => (
                  <div
                    key={`${ev.minute}-${idx}`}
                    className={`flex items-start gap-2.5 rounded-lg px-2.5 py-1.5 text-xs ${
                      ev.type === 'GOAL'
                        ? 'bg-emerald-500/15 text-emerald-200 font-bold'
                        : ev.type === 'RED_CARD'
                          ? 'bg-rose-500/15 text-rose-200 font-semibold'
                          : 'text-slate-300'
                    }`}
                  >
                    <span className="font-mono font-black text-slate-400 w-8 shrink-0 tabular-nums">
                      {ev.minute}&apos;
                    </span>
                    <span>{ev.text}</span>
                  </div>
                ))
              )}
            </div>
          </section>
        </div>

        {/* Sidebar: Friend Matches + Live Standings */}
        <aside className="space-y-4">
          {friendMatches.length > 0 && (
            <section className="rounded-2xl border border-slate-800 bg-slate-900/80 p-4 space-y-2.5">
              <h3 className="text-xs font-black uppercase tracking-wider text-amber-300">
                Jogos dos Amigos
              </h3>
              {friendMatches.map((m) => {
                const h = getTeamEntity(m.home.clubId, m.isNationalMatch);
                const a = getTeamEntity(m.away.clubId, m.isNationalMatch);
                if (!h || !a) return null;
                return (
                  <div
                    key={m.fixtureId}
                    className="flex items-center justify-between rounded-xl border border-slate-800 bg-slate-950/60 px-3 py-2 text-xs"
                  >
                    <span className="font-bold text-white">
                      {h.shortName} x {a.shortName}
                    </span>
                    <span className="font-mono font-black text-emerald-400 tabular-nums">
                      {m.homeGoals} - {m.awayGoals} ({m.finished ? 'Fim' : `${m.minute}'`})
                    </span>
                  </div>
                );
              })}
            </section>
          )}

          {liveStandings.length > 0 && myClub && (
            <section className="rounded-2xl border border-slate-800 bg-slate-900/80 overflow-hidden">
              <div className="border-b border-slate-800 px-4 py-2.5">
                <h3 className="text-xs font-black uppercase tracking-wider text-emerald-400">
                  Tabela Ao Vivo — Série {myClub.division}
                </h3>
              </div>
              <div className="max-h-[380px] overflow-y-auto">
                <table className="w-full text-left text-xs">
                  <thead className="sticky top-0 bg-slate-950 text-[10px] uppercase text-slate-400">
                    <tr>
                      <th className="py-1.5 px-2.5">#</th>
                      <th className="py-1.5 px-2">Clube</th>
                      <th className="py-1.5 px-2 text-right">P</th>
                      <th className="py-1.5 px-2.5 text-right">SG</th>
                    </tr>
                  </thead>
                  <tbody>
                    {liveStandings.map((row, idx) => (
                      <tr
                        key={row.clubId}
                        className={`border-b border-slate-800/60 ${
                          row.clubId === myClub.id ? 'bg-emerald-500/15 font-bold' : ''
                        }`}
                      >
                        <td className="py-1.5 px-2.5 font-mono text-slate-400 tabular-nums">
                          {idx + 1}
                        </td>
                        <td className="py-1.5 px-2 truncate text-white">{row.clubName}</td>
                        <td className="py-1.5 px-2 text-right font-black text-white tabular-nums">
                          {row.points}
                        </td>
                        <td className="py-1.5 px-2.5 text-right font-mono text-slate-300 tabular-nums">
                          {row.goalDifference > 0 ? `+${row.goalDifference}` : row.goalDifference}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>
          )}
        </aside>
      </div>
    </div>
  );
}
