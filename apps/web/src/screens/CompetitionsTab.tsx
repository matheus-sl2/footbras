import { Trophy } from 'lucide-react';
import { useMemo, useState } from 'react';
import {
  computeDivisionStandings,
  computeTopScorers,
  CUP_STAGE_LABELS,
  CUP_STAGE_ORDER,
} from '@footbras/engine';
import type { ClientRoomState, DivisionId, WorldState } from '@footbras/shared';

interface CompetitionsTabProps {
  room: ClientRoomState;
}

export function CompetitionsTab({ room }: CompetitionsTabProps) {
  const viewer = room.managers[room.viewerManagerId];
  const myClub = viewer?.clubId ? room.world.clubs[viewer.clubId] : undefined;
  const [tab, setTab] = useState<DivisionId | 'CDB'>(myClub?.division ?? 'A');

  const worldAsFull = room.world as unknown as WorldState;

  const standings = useMemo(() => {
    if (tab === 'CDB') return [];
    return computeDivisionStandings(worldAsFull, tab);
  }, [worldAsFull, tab]);

  const topScorers = useMemo(
    () => computeTopScorers(worldAsFull, 12),
    [worldAsFull],
  );

  const cupFixturesByStage = useMemo(() => {
    const all = Object.values(room.world.fixtures).filter(
      (f) => f.competitionId === 'copa-do-brasil',
    );
    return CUP_STAGE_ORDER.map((stage) => ({
      stage,
      label: CUP_STAGE_LABELS[stage],
      fixtures: all.filter((f) => f.cupStage === stage),
    })).filter((g) => g.fixtures.length > 0);
  }, [room.world.fixtures]);

  const humanClubIds = useMemo(
    () =>
      new Set(
        Object.values(room.managers)
          .map((m) => m.clubId)
          .filter((id): id is string => Boolean(id)),
      ),
    [room.managers],
  );

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap gap-2">
        {(['A', 'B', 'C', 'D'] as const).map((div) => (
          <button
            key={div}
            type="button"
            onClick={() => setTab(div)}
            className={`min-h-[42px] rounded-xl px-4 py-2 text-xs font-black transition cursor-pointer ${
              tab === div
                ? 'bg-emerald-500 text-slate-950'
                : 'bg-slate-900 border border-slate-800 text-slate-300 hover:bg-slate-800'
            }`}
          >
            Série {div}
          </button>
        ))}
        <button
          type="button"
          onClick={() => setTab('CDB')}
          className={`min-h-[42px] inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-xs font-black transition cursor-pointer ${
            tab === 'CDB'
              ? 'bg-amber-400 text-slate-950'
              : 'bg-slate-900 border border-slate-800 text-slate-300 hover:bg-slate-800'
          }`}
        >
          <Trophy className="h-3.5 w-3.5" />
          Copa do Brasil
        </button>
      </div>

      <div className="grid gap-6 lg:grid-cols-3">
        <div className="lg:col-span-2 rounded-2xl border border-slate-800 bg-slate-900/70 overflow-hidden">
          {tab !== 'CDB' ? (
            <>
              <div className="border-b border-slate-800 px-4 py-3 flex items-center justify-between">
                <h2 className="text-base font-extrabold text-white">
                  Brasileirão Série {tab} — {room.world.seasonYear}
                </h2>
                <div className="flex gap-3 text-[11px] font-bold">
                  <span className="text-emerald-400">
                    {tab === 'A' ? 'G4 Campeão/Liberta' : 'G4 Acesso'}
                  </span>
                  {tab !== 'D' && <span className="text-rose-400">Z4 Rebaixamento</span>}
                </div>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse text-sm">
                  <thead className="sticky top-0 bg-slate-950 text-[11px] uppercase tracking-wider text-slate-400">
                    <tr>
                      <th className="py-2.5 px-3">#</th>
                      <th className="py-2.5 px-3">Clube</th>
                      <th className="py-2.5 px-2 text-right">P</th>
                      <th className="py-2.5 px-2 text-right">J</th>
                      <th className="py-2.5 px-2 text-right">V</th>
                      <th className="py-2.5 px-2 text-right">E</th>
                      <th className="py-2.5 px-2 text-right">D</th>
                      <th className="py-2.5 px-2 text-right">SG</th>
                    </tr>
                  </thead>
                  <tbody>
                    {standings.map((row, idx) => {
                      const pos = idx + 1;
                      const isMine = row.clubId === myClub?.id;
                      const isFriend = humanClubIds.has(row.clubId);
                      const isTop4 = pos <= 4;
                      const isZ4 = tab !== 'D' && pos >= standings.length - 3;

                      return (
                        <tr
                          key={row.clubId}
                          className={`border-b border-slate-800/70 ${
                            isMine
                              ? 'bg-emerald-500/15'
                              : isFriend
                                ? 'bg-amber-500/10'
                                : ''
                          }`}
                        >
                          <td className="py-2 px-3 font-mono text-xs font-black tabular-nums">
                            <span
                              className={
                                isTop4
                                  ? 'text-emerald-400'
                                  : isZ4
                                    ? 'text-rose-400'
                                    : 'text-slate-400'
                              }
                            >
                              {pos}
                            </span>
                          </td>
                          <td className="py-2 px-3 font-bold text-white flex items-center gap-2">
                            <span
                              className="h-3 w-3 rounded-full shrink-0"
                              style={{ backgroundColor: row.primaryColor }}
                            />
                            <span className="truncate">{row.clubName}</span>
                            {isFriend && !isMine && (
                              <span className="rounded bg-amber-500/20 px-1.5 py-0.5 text-[10px] text-amber-300">
                                Amigo
                              </span>
                            )}
                          </td>
                          <td className="py-2 px-2 text-right font-black text-white tabular-nums">
                            {row.points}
                          </td>
                          <td className="py-2 px-2 text-right text-slate-300 tabular-nums">
                            {row.played}
                          </td>
                          <td className="py-2 px-2 text-right text-slate-300 tabular-nums">
                            {row.won}
                          </td>
                          <td className="py-2 px-2 text-right text-slate-400 tabular-nums">
                            {row.drawn}
                          </td>
                          <td className="py-2 px-2 text-right text-slate-400 tabular-nums">
                            {row.lost}
                          </td>
                          <td className="py-2 px-2 text-right font-mono text-xs text-slate-300 tabular-nums">
                            {row.goalDifference > 0 ? `+${row.goalDifference}` : row.goalDifference}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </>
          ) : (
            <div className="p-4 space-y-5">
              <h2 className="text-base font-extrabold text-white">
                Copa do Brasil — Chaveamento {room.world.seasonYear}
              </h2>
              {cupFixturesByStage.map((group) => (
                <div key={group.stage} className="space-y-2">
                  <h3 className="text-xs font-black uppercase tracking-wider text-amber-300">
                    {group.label}
                  </h3>
                  <div className="grid gap-2 sm:grid-cols-2">
                    {group.fixtures.map((f) => {
                      const h = room.world.clubs[f.homeClubId];
                      const a = room.world.clubs[f.awayClubId];
                      if (!h || !a) return null;
                      const highlight =
                        h.id === myClub?.id || a.id === myClub?.id;
                      return (
                        <div
                          key={f.id}
                          className={`rounded-xl border px-3 py-2 text-xs flex items-center justify-between gap-2 ${
                            highlight
                              ? 'border-emerald-500/50 bg-emerald-950/30'
                              : 'border-slate-800 bg-slate-950/60'
                          }`}
                        >
                          <div className="min-w-0">
                            <p className="truncate font-bold text-white">
                              {h.shortName} vs {a.shortName}{' '}
                              {f.leg ? <span className="text-slate-400">(Jogo {f.leg})</span> : null}
                            </p>
                            {f.penaltyShootout && (
                              <p className="text-[10px] text-amber-300">
                                Pênaltis: {f.penaltyShootout.homeScore} x {f.penaltyShootout.awayScore}
                              </p>
                            )}
                          </div>
                          <div className="font-mono font-black text-sm tabular-nums shrink-0">
                            {f.played ? (
                              <span className="text-emerald-300">
                                {f.homeGoals} x {f.awayGoals}
                              </span>
                            ) : (
                              <span className="text-slate-500">R{f.roundNumber}</span>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Top Scorers */}
        <aside className="rounded-2xl border border-slate-800 bg-slate-900/70 p-4 space-y-3 h-fit">
          <h3 className="text-sm font-extrabold text-white">
            Artilharia da Temporada
          </h3>
          {topScorers.length === 0 ? (
            <p className="text-xs text-slate-400">
              Os artilheiros aparecerão após o início das partidas.
            </p>
          ) : (
            <div className="space-y-2">
              {topScorers.map((s, idx) => (
                <div
                  key={s.playerId}
                  className="flex items-center justify-between gap-2 rounded-xl border border-slate-800 bg-slate-950/60 px-3 py-2 text-xs"
                >
                  <div className="min-w-0">
                    <p className="truncate font-bold text-white">
                      {idx + 1}. {s.playerName}
                    </p>
                    <p className="text-[11px] text-slate-400">{s.clubName}</p>
                  </div>
                  <div className="text-right shrink-0 tabular-nums">
                    <span className="font-black text-emerald-400">{s.goals} gols</span>
                    <span className="block text-[10px] text-slate-400">{s.assists} assist.</span>
                  </div>
                </div>
              ))}
            </div>
          )}
        </aside>
      </div>
    </div>
  );
}
