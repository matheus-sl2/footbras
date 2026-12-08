import { ArrowLeftRight, Sparkles, Wand2 } from 'lucide-react';
import { useMemo, useState } from 'react';
import type {
  ClientMessage,
  ClientRoomState,
  ClubTactics,
  Formation,
  MarkingStyle,
  Player,
  TacticalStyle,
} from '@footbras/shared';
import { ClubBadge } from '../components/ClubBadge';
import {
  formatCurrency,
  POSITION_BADGE_CLASSES,
  TRAIT_LABELS,
} from '../lib/format';

interface SquadTabProps {
  room: ClientRoomState;
  onSend: (msg: ClientMessage) => void;
}

const FORMATIONS: Formation[] = [
  '4-4-2',
  '4-3-3',
  '3-5-2',
  '4-5-1',
  '5-3-2',
  '4-2-3-1',
];

const STYLES: Array<{ value: TacticalStyle; label: string }> = [
  { value: 'DEFENSIVO', label: 'Defensivo' },
  { value: 'EQUILIBRADO', label: 'Equilibrado' },
  { value: 'OFENSIVO', label: 'Ofensivo' },
];

const MARKINGS: Array<{ value: MarkingStyle; label: string }> = [
  { value: 'LEVE', label: 'Leve' },
  { value: 'NORMAL', label: 'Normal' },
  { value: 'PESADA', label: 'Pesada' },
];

export function SquadTab({ room, onSend }: SquadTabProps) {
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const viewer = room.managers[room.viewerManagerId];
  const club = viewer?.clubId ? room.world.clubs[viewer.clubId] : undefined;

  const squad = useMemo(() => {
    if (!club) return [];
    return Object.values(room.world.players).filter((p) => p.clubId === club.id);
  }, [club, room.world.players]);

  const nextFixture = useMemo(() => {
    if (!club) return undefined;
    const ids = room.world.roundFixtureIds[room.world.currentRound] ?? [];
    for (const fid of ids) {
      const f = room.world.fixtures[fid];
      if (f && (f.homeClubId === club.id || f.awayClubId === club.id)) {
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

  const lineupPlayers = club.lineup
    .map((id) => room.world.players[id])
    .filter((p): p is Player => Boolean(p));
  const benchPlayers = club.bench
    .map((id) => room.world.players[id])
    .filter((p): p is Player => Boolean(p));
  const usedIds = new Set([...club.lineup, ...club.bench]);
  const otherPlayers = squad
    .filter((p) => !usedIds.has(p.id))
    .sort((a, b) => b.strength - a.strength);

  const handlePlayerClick = (player: Player) => {
    if (player.suspendedMatches > 0 || player.injuredMatches > 0) return;

    if (!selectedId) {
      setSelectedId(player.id);
      return;
    }
    if (selectedId === player.id) {
      setSelectedId(null);
      return;
    }

    const newLineup = [...club.lineup];
    const newBench = [...club.bench];

    const idxLineupA = newLineup.indexOf(selectedId);
    const idxBenchA = newBench.indexOf(selectedId);
    const idxLineupB = newLineup.indexOf(player.id);
    const idxBenchB = newBench.indexOf(player.id);

    if (idxLineupA !== -1 && idxLineupB !== -1) {
      newLineup[idxLineupA] = player.id;
      newLineup[idxLineupB] = selectedId;
    } else if (idxLineupA !== -1 && idxBenchB !== -1) {
      newLineup[idxLineupA] = player.id;
      newBench[idxBenchB] = selectedId;
    } else if (idxBenchA !== -1 && idxLineupB !== -1) {
      newBench[idxBenchA] = player.id;
      newLineup[idxLineupB] = selectedId;
    } else if (idxLineupA !== -1 && idxBenchB === -1 && idxLineupB === -1) {
      newLineup[idxLineupA] = player.id;
    } else if (idxLineupB !== -1 && idxBenchA === -1 && idxLineupA === -1) {
      newLineup[idxLineupB] = selectedId;
    } else if (idxBenchA !== -1 && idxBenchB === -1 && idxLineupB === -1) {
      newBench[idxBenchA] = player.id;
    } else if (idxBenchB !== -1 && idxBenchA === -1 && idxLineupA === -1) {
      newBench[idxBenchB] = selectedId;
    }

    onSend({ type: 'club:update_lineup', lineup: newLineup, bench: newBench });
    setSelectedId(null);
  };

  const updateTactics = (partial: Partial<ClubTactics>) => {
    onSend({
      type: 'club:update_tactics',
      tactics: { ...club.tactics, ...partial },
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

  const avgStrength =
    lineupPlayers.length > 0
      ? Math.round(
          lineupPlayers.reduce((sum, p) => sum + p.strength, 0) /
            lineupPlayers.length,
        )
      : 0;

  const renderPlayerRow = (p: Player, groupLabel: string) => {
    const unavailable = p.suspendedMatches > 0 || p.injuredMatches > 0;
    const isSelected = selectedId === p.id;
    return (
      <tr
        key={p.id}
        onClick={() => handlePlayerClick(p)}
        className={`border-b border-slate-800/80 transition ${
          unavailable
            ? 'opacity-50 cursor-not-allowed bg-rose-950/15'
            : isSelected
              ? 'bg-emerald-500/20 cursor-pointer'
              : 'hover:bg-slate-800/60 cursor-pointer'
        }`}
      >
        <td className="py-2 px-2.5">
          <span
            className={`inline-block rounded border px-1.5 py-0.5 text-[10px] font-black ${POSITION_BADGE_CLASSES[p.position]}`}
          >
            {p.position}
          </span>
        </td>
        <td className="py-2 px-2.5">
          <div className="flex items-center gap-2">
            <span className="font-bold text-white text-sm">{p.name}</span>
            {p.listedForSale && (
              <span className="rounded bg-amber-500/20 px-1.5 py-0.5 text-[10px] font-bold text-amber-300">
                À venda
              </span>
            )}
            {p.suspendedMatches > 0 && (
              <span className="rounded bg-rose-500/20 px-1.5 py-0.5 text-[10px] font-bold text-rose-300">
                Suspenso ({p.suspendedMatches})
              </span>
            )}
            {p.injuredMatches > 0 && (
              <span className="rounded bg-rose-500/20 px-1.5 py-0.5 text-[10px] font-bold text-rose-300">
                Lesionado ({p.injuredMatches})
              </span>
            )}
          </div>
          <div className="text-[11px] text-slate-400">
            {p.traits.map((t) => TRAIT_LABELS[t]).join(' • ')}
          </div>
        </td>
        <td className="py-2 px-2 text-right font-mono text-xs text-slate-300 tabular-nums">
          {p.age}a
        </td>
        <td className="py-2 px-2 text-right font-black text-emerald-400 tabular-nums">
          {p.strength}
        </td>
        <td className="py-2 px-2 text-right tabular-nums">
          <span
            className={`text-xs font-bold ${
              p.energy >= 75
                ? 'text-emerald-300'
                : p.energy >= 50
                  ? 'text-amber-300'
                  : 'text-rose-400'
            }`}
          >
            {Math.round(p.energy)}%
          </span>
        </td>
        <td className="py-2 px-2.5 text-right text-xs text-slate-300 tabular-nums hidden sm:table-cell">
          {formatCurrency(p.salary)}
        </td>
        <td className="py-2 px-2.5 text-right text-[11px] text-slate-400 hidden md:table-cell">
          {groupLabel}
        </td>
      </tr>
    );
  };

  return (
    <div className="grid gap-6 lg:grid-cols-3">
      {/* Squad Table */}
      <section className="lg:col-span-2 rounded-2xl border border-slate-800 bg-slate-900/70 overflow-hidden">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-800 px-4 py-3">
          <div>
            <h2 className="text-base font-extrabold text-white">
              Escalação & Elenco ({squad.length} atletas)
            </h2>
            <p className="text-xs text-slate-400">
              {selectedId
                ? 'Agora clique em outro jogador para trocar de lugar.'
                : 'Clique em um jogador e depois em outro para trocar titular/reserva com 1 clique.'}
            </p>
          </div>
          <button
            type="button"
            onClick={() => {
              setSelectedId(null);
              onSend({ type: 'club:auto_lineup' });
            }}
            className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border border-emerald-500/40 bg-emerald-500/15 px-3 py-1.5 text-xs font-bold text-emerald-300 hover:bg-emerald-500/25 cursor-pointer"
          >
            <Wand2 className="h-3.5 w-3.5" />
            Auto-escalar
          </button>
        </div>

        <div className="overflow-x-auto max-h-[680px]">
          <table className="w-full text-left border-collapse">
            <thead className="sticky top-0 bg-slate-950/95 text-[11px] uppercase tracking-wider text-slate-400 z-10">
              <tr>
                <th className="py-2.5 px-2.5">Pos</th>
                <th className="py-2.5 px-2.5">Jogador</th>
                <th className="py-2.5 px-2 text-right">Ida</th>
                <th className="py-2.5 px-2 text-right">Força</th>
                <th className="py-2.5 px-2 text-right">Energia</th>
                <th className="py-2.5 px-2.5 text-right hidden sm:table-cell">Salário</th>
                <th className="py-2.5 px-2.5 text-right hidden md:table-cell">Grupo</th>
              </tr>
            </thead>
            <tbody>
              <tr className="bg-emerald-950/30">
                <td colSpan={7} className="px-3 py-1.5 text-[11px] font-black uppercase tracking-wider text-emerald-300">
                  Titulares ({lineupPlayers.length}/11) — Média {avgStrength}
                </td>
              </tr>
              {lineupPlayers.map((p) => renderPlayerRow(p, 'Titular'))}

              <tr className="bg-sky-950/30">
                <td colSpan={7} className="px-3 py-1.5 text-[11px] font-black uppercase tracking-wider text-sky-300">
                  Banco de Reservas ({benchPlayers.length}/7)
                </td>
              </tr>
              {benchPlayers.map((p) => renderPlayerRow(p, 'Reserva'))}

              {otherPlayers.length > 0 && (
                <>
                  <tr className="bg-slate-950/60">
                    <td colSpan={7} className="px-3 py-1.5 text-[11px] font-black uppercase tracking-wider text-slate-400">
                      Não relacionados / Indisponíveis ({otherPlayers.length})
                    </td>
                  </tr>
                  {otherPlayers.map((p) => renderPlayerRow(p, 'Elenco'))}
                </>
              )}
            </tbody>
          </table>
        </div>
      </section>

      {/* Sidebar: Next Match + Tactics */}
      <aside className="space-y-4">
        {nextFixture && oppClub && (
          <div className="rounded-2xl border border-slate-800 bg-slate-900/80 p-4 space-y-3">
            <div className="flex items-center justify-between">
              <span className="text-xs font-black uppercase tracking-wider text-emerald-400">
                Próximo Jogo
              </span>
              <span className="rounded bg-slate-800 px-2 py-0.5 text-[11px] font-bold text-slate-300">
                {room.world.competitions[nextFixture.competitionId]?.name}
              </span>
            </div>

            <div className="flex items-center justify-between gap-2 rounded-xl bg-slate-950/70 p-3">
              <div className="flex items-center gap-2 min-w-0">
                <ClubBadge
                  shortName={club.shortName}
                  primaryColor={club.primaryColor}
                  secondaryColor={club.secondaryColor}
                  size="sm"
                />
                <div className="min-w-0">
                  <p className="truncate text-sm font-extrabold text-white">
                    {nextFixture.homeClubId === club.id ? 'Em Casa vs' : 'Fora vs'} {oppClub.name}
                  </p>
                  <p className="text-xs text-slate-400">
                    Força do adversário: {oppClub.reputation}
                  </p>
                </div>
              </div>
              <ClubBadge
                shortName={oppClub.shortName}
                primaryColor={oppClub.primaryColor}
                secondaryColor={oppClub.secondaryColor}
                size="sm"
              />
            </div>

            {oppHuman && (
              <div className="flex items-center gap-2 rounded-lg border border-amber-500/40 bg-amber-500/10 px-3 py-2 text-xs font-bold text-amber-300">
                <Sparkles className="h-4 w-4 shrink-0" />
                Clássico contra seu amigo {oppHuman.name}!
              </div>
            )}
          </div>
        )}

        <div className="rounded-2xl border border-slate-800 bg-slate-900/80 p-4 space-y-4">
          <div className="flex items-center gap-2">
            <ArrowLeftRight className="h-4 w-4 text-emerald-400" />
            <h3 className="text-sm font-extrabold text-white">Tática da Equipe</h3>
          </div>

          <div className="space-y-3">
            <div>
              <label htmlFor="tactic-formation" className="block text-xs font-bold text-slate-300 mb-1">
                Esquema Tático
              </label>
              <select
                id="tactic-formation"
                value={club.tactics.formation}
                onChange={(e) => updateTactics({ formation: e.target.value as Formation })}
                className="w-full min-h-[42px] rounded-xl border border-slate-700 bg-slate-950 px-3 text-sm font-bold text-white focus:border-emerald-500 focus:outline-none"
              >
                {FORMATIONS.map((f) => (
                  <option key={f} value={f}>
                    {f}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <span className="block text-xs font-bold text-slate-300 mb-1.5">
                Postura de Jogo
              </span>
              <div className="grid grid-cols-3 gap-1.5">
                {STYLES.map((s) => (
                  <button
                    key={s.value}
                    type="button"
                    onClick={() => updateTactics({ style: s.value })}
                    className={`min-h-[40px] rounded-lg px-2 py-1.5 text-xs font-bold transition cursor-pointer ${
                      club.tactics.style === s.value
                        ? 'bg-emerald-500 text-slate-950'
                        : 'bg-slate-800 text-slate-300 hover:bg-slate-700'
                    }`}
                  >
                    {s.label}
                  </button>
                ))}
              </div>
            </div>

            <div>
              <span className="block text-xs font-bold text-slate-300 mb-1.5">
                Marcação
              </span>
              <div className="grid grid-cols-3 gap-1.5">
                {MARKINGS.map((m) => (
                  <button
                    key={m.value}
                    type="button"
                    onClick={() => updateTactics({ marking: m.value })}
                    className={`min-h-[40px] rounded-lg px-2 py-1.5 text-xs font-bold transition cursor-pointer ${
                      club.tactics.marking === m.value
                        ? 'bg-sky-500 text-slate-950'
                        : 'bg-slate-800 text-slate-300 hover:bg-slate-700'
                    }`}
                  >
                    {m.label}
                  </button>
                ))}
              </div>
            </div>
          </div>
        </div>
      </aside>
    </div>
  );
}
