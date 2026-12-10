import { Sparkles } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import type {
  ClientMessage,
  ClientRoomState,
  ClubTactics,
} from '@footbras/shared';
import { ClubBadge } from '../components/ClubBadge';
import { FifaSquadBoard } from '../components/FifaSquadBoard';

interface SquadTabProps {
  room: ClientRoomState;
  onSend: (msg: ClientMessage) => void;
}

export function SquadTab({ room, onSend }: SquadTabProps) {
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [localError, setLocalError] = useState<string | null>(null);

  const viewer = room.managers[room.viewerManagerId];
  const club = viewer?.clubId ? room.world.clubs[viewer.clubId] : undefined;

  const [localTactics, setLocalTactics] = useState<ClubTactics>(
    club?.tactics ?? { formation: '4-4-2', style: 'EQUILIBRADO', marking: 'NORMAL' },
  );

  useEffect(() => {
    if (club?.tactics) {
      setLocalTactics(club.tactics);
    }
  }, [club?.tactics.formation, club?.tactics.style, club?.tactics.marking]);

  const squad = useMemo(() => {
    if (!club) return [];
    return Object.values(room.world.players).filter((p) => p.clubId === club.id);
  }, [club, room.world.players]);

  const nextFixture = useMemo(() => {
    if (!club) return undefined;
    const ids = room.world.roundFixtureIds[room.world.currentRound] ?? [];
    for (const fid of ids) {
      const f = room.world.fixtures[fid];
      if (f && !f.isNationalMatch && (f.homeClubId === club.id || f.awayClubId === club.id)) {
        return f;
      }
    }
    return undefined;
  }, [club, room.world]);

  if (!club) {
    return (
      <div className="rounded-2xl border border-amber-500/40 bg-amber-950/20 p-6 text-center text-sm text-amber-200">
        Você está sem clube no momento. Acesse a aba <strong>Carreira &amp; Seleção</strong> para escolher uma nova proposta!
      </div>
    );
  }

  const usedIds = new Set([...club.lineup, ...club.bench]);
  const reserveIds = squad
    .filter((p) => !usedIds.has(p.id))
    .sort((a, b) => b.strength - a.strength)
    .map((p) => p.id);

  const commitLineup = (newLineup: string[], newBench: string[]) => {
    const gkCount = newLineup.filter(
      (id) => room.world.players[id]?.position === 'GOL',
    ).length;
    if (newLineup.length === 11 && gkCount < 1) {
      setLocalError(
        'Você precisa manter pelo menos 1 goleiro (GOL) entre os titulares. Troque goleiro por goleiro.',
      );
      setSelectedId(null);
      return;
    }
    if (newLineup.length !== 11) {
      setLocalError(
        `Os titulares precisam ter 11 jogadores (atual: ${newLineup.length}). Adicione mais jogadores ou use Auto-escalar.`,
      );
      return;
    }
    setLocalError(null);
    onSend({
      type: 'club:update_lineup',
      lineup: newLineup,
      bench: newBench.slice(0, 8),
    });
    setSelectedId(null);
  };

  const handleSwapTwoPlayers = (idA: string, idB: string) => {
    if (idA === idB) {
      setSelectedId(null);
      return;
    }
    const pA = room.world.players[idA];
    const pB = room.world.players[idB];
    if (!pA || !pB) return;

    const newLineup = [...club.lineup];
    const newBench = [...club.bench];

    const idxLineupA = newLineup.indexOf(idA);
    const idxBenchA = newBench.indexOf(idA);
    const idxLineupB = newLineup.indexOf(idB);
    const idxBenchB = newBench.indexOf(idB);

    const aIsOther = idxLineupA === -1 && idxBenchA === -1;
    const bIsOther = idxLineupB === -1 && idxBenchB === -1;

    const aUnavail = pA.suspendedMatches > 0 || pA.injuredMatches > 0;
    const bUnavail = pB.suspendedMatches > 0 || pB.injuredMatches > 0;

    // Allow swapping an unavailable player OUT of lineup/bench, but never INTO lineup/bench
    if ((aIsOther && aUnavail) || (bIsOther && bUnavail)) {
      setLocalError('Jogador suspenso ou lesionado não pode ser escalado.');
      return;
    }
    if ((idxLineupA !== -1 && bUnavail) || (idxLineupB !== -1 && aUnavail)) {
      // Allow moving unavailable starter to bench? No — must swap with an available non-listed or available bench player
      if (!(aIsOther || bIsOther)) {
        setLocalError('Troque o jogador suspenso/lesionado por um atleta disponível dos Não Relacionados (ou do banco).');
        return;
      }
    }

    if (aIsOther && bIsOther) {
      setSelectedId(idB);
      return;
    }

    if (idxLineupA !== -1 && idxLineupB !== -1) {
      newLineup[idxLineupA] = idB;
      newLineup[idxLineupB] = idA;
    } else if (idxLineupA !== -1 && idxBenchB !== -1) {
      newLineup[idxLineupA] = idB;
      newBench[idxBenchB] = idA;
    } else if (idxBenchA !== -1 && idxLineupB !== -1) {
      newBench[idxBenchA] = idB;
      newLineup[idxLineupB] = idA;
    } else if (idxBenchA !== -1 && idxBenchB !== -1) {
      newBench[idxBenchA] = idB;
      newBench[idxBenchB] = idA;
    } else if (idxLineupA !== -1 && bIsOther) {
      newLineup[idxLineupA] = idB;
    } else if (idxLineupB !== -1 && aIsOther) {
      newLineup[idxLineupB] = idA;
    } else if (idxBenchA !== -1 && bIsOther) {
      newBench[idxBenchA] = idB;
    } else if (idxBenchB !== -1 && aIsOther) {
      newBench[idxBenchB] = idA;
    }

    commitLineup(newLineup, newBench);
  };

  const handlePromoteToOpenSlot = (playerId: string, target: 'LINEUP' | 'BENCH') => {
    const player = room.world.players[playerId];
    if (!player || player.suspendedMatches > 0 || player.injuredMatches > 0) return;
    setLocalError(null);
    const newLineup = club.lineup.filter((id) => id !== player.id);
    const newBench = club.bench.filter((id) => id !== player.id);
    if (target === 'LINEUP' && newLineup.length < 11) {
      newLineup.push(player.id);
    } else if (target === 'BENCH' && newBench.length < 8) {
      newBench.push(player.id);
    }
    commitLineup(newLineup, newBench);
  };

  const handleUpdateTactics = (partial: Partial<ClubTactics>) => {
    const next: ClubTactics = { ...localTactics, ...partial };
    setLocalTactics(next);
    setSelectedId(null);
    setLocalError(null);
    onSend({
      type: 'club:update_tactics',
      tactics: next,
    });
  };

  const oppId = nextFixture
    ? nextFixture.homeClubId === club.id
      ? nextFixture.awayClubId
      : nextFixture.homeClubId
    : null;
  const oppClub = oppId ? room.world.clubs[oppId] : undefined;
  const oppHuman = oppClub
    ? Object.values(room.managers).find((m) => m.clubId === oppClub.id)
    : undefined;

  const unavailableInSquad = [...club.lineup, ...club.bench]
    .map((id) => room.world.players[id])
    .filter((p): p is NonNullable<typeof p> => Boolean(p) && (p.suspendedMatches > 0 || p.injuredMatches > 0));

  return (
    <div className="space-y-4">
      {unavailableInSquad.length > 0 && (
        <div className="rounded-xl border border-rose-500/50 bg-rose-950/40 px-4 py-2.5 text-xs font-bold text-rose-200 flex flex-wrap items-center justify-between gap-2">
          <span>
            ⚠️ Atenção: você tem {unavailableInSquad.length} jogador(es) suspenso(s)/lesionado(s) na escalação (
            {unavailableInSquad.map((p) => `${p.name} — ${p.suspendedMatches > 0 ? 'Suspenso' : 'Lesionado'}`).join(', ')}
            ). Clique nele para substituir antes de ficar pronto!
          </span>
        </div>
      )}

      {/* Compact Next Match Strip */}
      {nextFixture && oppClub && (
        <section className="rounded-xl border border-[#1f3560] bg-[#091630]/90 px-4 py-2.5 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <span className="rounded bg-lime-300/15 border border-lime-300/30 px-2 py-0.5 text-[10px] font-black uppercase tracking-wider text-lime-300">
              Próximo Jogo
            </span>
            <ClubBadge
              shortName={club.shortName}
              primaryColor={club.primaryColor}
              secondaryColor={club.secondaryColor}
              size="sm"
            />
            <span className="text-xs sm:text-sm font-black text-white truncate">
              {nextFixture.homeClubId === club.id ? 'Em Casa vs' : 'Fora vs'} {oppClub.name}
            </span>
            <ClubBadge
              shortName={oppClub.shortName}
              primaryColor={oppClub.primaryColor}
              secondaryColor={oppClub.secondaryColor}
              size="sm"
            />
            <span className="hidden sm:inline text-xs text-slate-400">
              • Força {oppClub.reputation}
            </span>
          </div>

          <div className="flex items-center gap-2">
            {oppHuman && (
              <span className="inline-flex items-center gap-1 rounded-lg border border-amber-500/40 bg-amber-500/15 px-2.5 py-1 text-[11px] font-bold text-amber-200">
                <Sparkles className="h-3.5 w-3.5" />
                Clássico vs {oppHuman.name}
              </span>
            )}
            <span className="rounded bg-[#11244a] px-2.5 py-1 text-[11px] font-bold text-slate-300">
              {room.world.competitions[nextFixture.competitionId]?.name}
            </span>
          </div>
        </section>
      )}

      {/* FIFA-Style Squad & Tactical Pitch Board */}
      <FifaSquadBoard
        mode="PREMATCH"
        tactics={localTactics}
        lineupIds={club.lineup}
        benchIds={club.bench}
        reserveIds={reserveIds}
        players={room.world.players}
        clubsMap={room.world.clubs}
        primaryColor={club.primaryColor}
        secondaryColor={club.secondaryColor}
        selectedPlayerId={selectedId}
        errorMessage={localError}
        onSelectPlayer={setSelectedId}
        onSwapOrSub={handleSwapTwoPlayers}
        onPromoteToOpenSlot={handlePromoteToOpenSlot}
        onUpdateTactics={handleUpdateTactics}
        trainingFocus={club.trainingFocus ?? 'EQUILIBRADO'}
        captainId={club.captainId ?? null}
        penaltyTakerId={club.penaltyTakerId ?? null}
        onSetTraining={(focus) => onSend({ type: 'club:set_training', focus })}
        onSetRoles={(roles) =>
          onSend({
            type: 'club:set_roles',
            captainId: roles.captainId !== undefined ? roles.captainId : (club.captainId ?? null),
            penaltyTakerId:
              roles.penaltyTakerId !== undefined
                ? roles.penaltyTakerId
                : (club.penaltyTakerId ?? null),
          })
        }
        onAutoLineup={() => {
          setLocalError(null);
          onSend({ type: 'club:auto_lineup' });
        }}
        hasSavedPreset={Boolean(club.savedPreset)}
        onSavePreset={() => {
          setLocalError(null);
          onSend({ type: 'club:save_preset' });
        }}
        onLoadPreset={() => {
          setLocalError(null);
          onSend({ type: 'club:load_preset' });
        }}
      />
    </div>
  );
}
