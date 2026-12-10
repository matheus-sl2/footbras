import { Award, Calendar, ChevronLeft, ChevronRight, Crown, Flag, Globe, Trophy } from 'lucide-react';
import { useMemo, useState } from 'react';
import {
  computeCompetitionGroupStandings,
  computeDivisionStandings,
  computeGoldenBallRanking,
  computeTopAssisters,
  computeTopScorers,
  CUP_STAGE_LABELS,
  CUP_STAGE_ORDER,
  STATE_COMPETITIONS_META,
} from '@footbras/engine';
import type { ClientRoomState, DivisionId, WorldState } from '@footbras/shared';

interface CompetitionsTabProps {
  room: ClientRoomState;
}

type CompViewTab =
  | DivisionId
  | 'ESTADUAIS'
  | 'CDB'
  | 'LIBERTADORES'
  | 'SUL_AMERICANA'
  | 'COPA_AMERICA'
  | 'CALENDAR'
  | 'CHAMPIONS'
  | 'AWARDS';

export function CompetitionsTab({ room }: CompetitionsTabProps) {
  const isEurope = room.world.worldMode === 'EUROPE';
  const viewer = room.managers[room.viewerManagerId];
  const myClub = viewer?.clubId ? room.world.clubs[viewer.clubId] : undefined;
  const defaultDiv: DivisionId =
    !isEurope && myClub && myClub.division !== 'EXT' ? myClub.division : 'A';
  const [tab, setTab] = useState<CompViewTab>(defaultDiv);
  const [stateCompId, setStateCompId] = useState<string>('est-sp');
  const [awardsCompFilter, setAwardsCompFilter] = useState<string>('ALL');
  const [calendarRound, setCalendarRound] = useState<number>(room.world.currentRound);
  const [calendarCompFilter, setCalendarCompFilter] = useState<string>('ALL');
  const [calendarOnlyMyClub, setCalendarOnlyMyClub] = useState<boolean>(false);

  const worldAsFull = room.world as unknown as WorldState;

  const standings = useMemo(() => {
    if (tab !== 'A' && tab !== 'B' && tab !== 'C' && tab !== 'D') return [];
    return computeDivisionStandings(worldAsFull, tab);
  }, [worldAsFull, tab]);

  const activeCompId = useMemo(() => {
    if (tab === 'A' || tab === 'B' || tab === 'C' || tab === 'D') {
      return `serie-${tab.toLowerCase()}`;
    }
    if (tab === 'ESTADUAIS') return stateCompId;
    if (tab === 'CDB') return 'copa-do-brasil';
    if (tab === 'LIBERTADORES') return isEurope ? 'champions-league' : 'libertadores';
    if (tab === 'SUL_AMERICANA') return isEurope ? 'europa-league' : 'sul-americana';
    if (tab === 'COPA_AMERICA') return 'copa-america';
    return null;
  }, [tab, stateCompId, isEurope]);

  const activeComp = activeCompId ? room.world.competitions[activeCompId] : undefined;

  const activeClubIdsFilter = useMemo(() => {
    if (tab === 'AWARDS') {
      if (awardsCompFilter === 'ALL') return null;
      const c = room.world.competitions[awardsCompFilter];
      return c?.clubIds ?? null;
    }
    if (activeComp && activeComp.type !== 'NATIONAL') {
      return activeComp.clubIds;
    }
    return null;
  }, [tab, awardsCompFilter, activeComp, room.world.competitions]);

  const topScorers = useMemo(
    () => computeTopScorers(worldAsFull, 15, activeClubIdsFilter),
    [worldAsFull, activeClubIdsFilter],
  );
  const topAssisters = useMemo(
    () => computeTopAssisters(worldAsFull, 15, activeClubIdsFilter),
    [worldAsFull, activeClubIdsFilter],
  );
  const goldenBallRace = useMemo(
    () => computeGoldenBallRanking(worldAsFull, 15, activeClubIdsFilter),
    [worldAsFull, activeClubIdsFilter],
  );

  const humanClubIds = useMemo(
    () =>
      new Set(
        Object.values(room.managers)
          .map((m) => m.clubId)
          .filter((id): id is string => Boolean(id)),
      ),
    [room.managers],
  );

  const renderGroupAndKnockout = (compId: string) => {
    const comp = room.world.competitions[compId];
    if (!comp) {
      return (
        <div className="p-6 text-xs text-slate-400">
          Competição não disponível neste pacote.
        </div>
      );
    }

    const groupKeys = Object.keys(comp.groups ?? {});
    const knockoutStages = CUP_STAGE_ORDER.filter((s) => s !== 'GRUPOS').map(
      (stage) => ({
        stage,
        label: CUP_STAGE_LABELS[stage],
        fixtures: Object.values(room.world.fixtures).filter(
          (f) => f.competitionId === compId && f.cupStage === stage,
        ),
      }),
    ).filter((g) => g.fixtures.length > 0);

    const champName = comp.championClubId
      ? room.world.clubs[comp.championClubId]?.name ??
        room.world.nationalTeams?.[comp.championClubId]?.name
      : null;

    return (
      <div className="p-4 space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-base font-extrabold text-white">
            {comp.name} — {room.world.seasonYear}
          </h2>
          {champName && (
            <span className="rounded-lg bg-amber-400 px-3 py-1 text-xs font-black text-slate-950">
              Campeão: {champName}
            </span>
          )}
        </div>

        {knockoutStages.length > 0 && (
          <div className="space-y-4">
            {knockoutStages.map((group) => (
              <div key={group.stage} className="space-y-2">
                <h3 className="text-xs font-black uppercase tracking-wider text-amber-300">
                  {group.label}
                </h3>
                <div className="grid gap-2 sm:grid-cols-2">
                  {group.fixtures.map((f) => {
                    const h =
                      room.world.clubs[f.homeClubId] ??
                      room.world.nationalTeams?.[f.homeClubId];
                    const a =
                      room.world.clubs[f.awayClubId] ??
                      room.world.nationalTeams?.[f.awayClubId];
                    if (!h || !a) return null;
                    const highlight =
                      h.id === myClub?.id ||
                      a.id === myClub?.id ||
                      h.id === viewer?.nationalTeamId ||
                      a.id === viewer?.nationalTeamId;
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
                            {!f.isSingleLeg && f.leg ? (
                              <span className="text-slate-400">(Jogo {f.leg})</span>
                            ) : null}
                          </p>
                          {f.penaltyShootout && (
                            <p className="text-[10px] text-amber-300">
                              Pênaltis: {f.penaltyShootout.homeScore} x{' '}
                              {f.penaltyShootout.awayScore}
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

        {groupKeys.length > 0 && (
          <div className="grid gap-4 md:grid-cols-2">
            {groupKeys.map((gKey) => {
              const rows = computeCompetitionGroupStandings(
                worldAsFull,
                compId,
                gKey,
              );
              return (
                <div
                  key={gKey}
                  className="rounded-xl border border-slate-800 bg-slate-950/60 overflow-hidden"
                >
                  <div className="bg-slate-900 px-3 py-1.5 text-xs font-black text-emerald-300">
                    Grupo {gKey}
                  </div>
                  <table className="w-full text-left text-xs">
                    <thead className="text-[10px] uppercase text-slate-400 border-b border-slate-800">
                      <tr>
                        <th className="py-1.5 px-2">#</th>
                        <th className="py-1.5 px-2">Time</th>
                        <th className="py-1.5 px-2 text-right">P</th>
                        <th className="py-1.5 px-2 text-right">J</th>
                        <th className="py-1.5 px-2 text-right">SG</th>
                      </tr>
                    </thead>
                    <tbody>
                      {rows.map((row, idx) => (
                        <tr
                          key={row.clubId}
                          className={`border-b border-slate-800/50 ${
                            row.clubId === myClub?.id ||
                            row.clubId === viewer?.nationalTeamId
                              ? 'bg-emerald-500/15 font-bold'
                              : ''
                          }`}
                        >
                          <td className="py-1.5 px-2 font-mono text-slate-400">
                            {idx + 1}
                          </td>
                          <td className="py-1.5 px-2 truncate text-white">
                            {row.clubName}
                          </td>
                          <td className="py-1.5 px-2 text-right font-black text-white tabular-nums">
                            {row.points}
                          </td>
                          <td className="py-1.5 px-2 text-right text-slate-300 tabular-nums">
                            {row.played}
                          </td>
                          <td className="py-1.5 px-2 text-right font-mono text-slate-300 tabular-nums">
                            {row.goalDifference > 0
                              ? `+${row.goalDifference}`
                              : row.goalDifference}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              );
            })}
          </div>
        )}
      </div>
    );
  };

  const primaryLeagueLabel =
    room.world.primaryLeagueName ?? room.world.competitions['serie-a']?.name ?? 'Liga';
  const cupLabel =
    room.world.competitions['copa-do-brasil']?.name ?? 'Copa do Brasil';

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap gap-2">
        {!isEurope && (
          <button
            type="button"
            onClick={() => setTab('ESTADUAIS')}
            className={`min-h-[42px] rounded-xl px-4 py-2 text-xs font-black transition cursor-pointer ${
              tab === 'ESTADUAIS'
                ? 'bg-sky-400 text-slate-950'
                : 'bg-slate-900 border border-slate-800 text-slate-300 hover:bg-slate-800'
            }`}
          >
            Estaduais
          </button>
        )}

        {(isEurope ? (['A'] as const) : (['A', 'B', 'C', 'D'] as const)).map((div) => (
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
            {isEurope ? primaryLeagueLabel : `Série ${div}`}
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
          {cupLabel}
        </button>

        <button
          type="button"
          onClick={() => setTab('LIBERTADORES')}
          className={`min-h-[42px] inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-xs font-black transition cursor-pointer ${
            tab === 'LIBERTADORES'
              ? 'bg-amber-500 text-slate-950'
              : 'bg-slate-900 border border-slate-800 text-slate-300 hover:bg-slate-800'
          }`}
        >
          <Globe className="h-3.5 w-3.5" />
          {isEurope ? 'Champions League' : 'Libertadores'}
        </button>

        <button
          type="button"
          onClick={() => setTab('SUL_AMERICANA')}
          className={`min-h-[42px] inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-xs font-black transition cursor-pointer ${
            tab === 'SUL_AMERICANA'
              ? 'bg-indigo-400 text-slate-950'
              : 'bg-slate-900 border border-slate-800 text-slate-300 hover:bg-slate-800'
          }`}
        >
          {isEurope ? 'Europa League' : 'Sul-Americana'}
        </button>

        {!isEurope && (
          <button
            type="button"
            onClick={() => setTab('COPA_AMERICA')}
            className={`min-h-[42px] inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-xs font-black transition cursor-pointer ${
              tab === 'COPA_AMERICA'
                ? 'bg-emerald-400 text-slate-950'
                : 'bg-slate-900 border border-slate-800 text-slate-300 hover:bg-slate-800'
            }`}
          >
            <Flag className="h-3.5 w-3.5" />
            Copa América
          </button>
        )}

        <button
          type="button"
          onClick={() => setTab('AWARDS')}
          className={`min-h-[42px] inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-xs font-black transition cursor-pointer ${
            tab === 'AWARDS'
              ? 'bg-yellow-400 text-slate-950'
              : 'bg-slate-900 border border-slate-800 text-slate-300 hover:bg-slate-800'
          }`}
        >
          <Award className="h-3.5 w-3.5" />
          Artilharia &amp; Prêmios
        </button>

        <button
          type="button"
          onClick={() => {
            setCalendarRound(room.world.currentRound);
            setTab('CALENDAR');
          }}
          className={`min-h-[42px] inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-xs font-black transition cursor-pointer ${
            tab === 'CALENDAR'
              ? 'bg-cyan-400 text-slate-950'
              : 'bg-slate-900 border border-slate-800 text-slate-300 hover:bg-slate-800'
          }`}
        >
          <Calendar className="h-3.5 w-3.5" />
          Calendário
        </button>

        <button
          type="button"
          onClick={() => setTab('CHAMPIONS')}
          className={`min-h-[42px] inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-xs font-black transition cursor-pointer ${
            tab === 'CHAMPIONS'
              ? 'bg-amber-300 text-slate-950'
              : 'bg-slate-900 border border-slate-800 text-slate-300 hover:bg-slate-800'
          }`}
        >
          <Crown className="h-3.5 w-3.5" />
          Campeões ({room.world.championsHistory.length})
        </button>
      </div>

      {tab === 'CALENDAR' ? (
        <section className="rounded-2xl border border-slate-800 bg-slate-900/70 p-4 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-800 pb-3">
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                disabled={calendarOnlyMyClub || calendarRound <= 1}
                onClick={() => setCalendarRound((r) => Math.max(1, r - 1))}
                className="min-h-[36px] rounded-lg border border-slate-700 bg-slate-950 px-2.5 text-slate-200 hover:bg-slate-800 disabled:opacity-40 cursor-pointer"
                aria-label="Rodada anterior"
              >
                <ChevronLeft className="h-4 w-4" />
              </button>

              <select
                aria-label="Selecionar rodada do calendário"
                disabled={calendarOnlyMyClub}
                value={calendarRound}
                onChange={(e) => setCalendarRound(Number(e.target.value))}
                className="min-h-[36px] max-w-[290px] rounded-lg border border-slate-700 bg-slate-950 px-3 text-xs font-bold text-white disabled:opacity-50"
              >
                {Array.from({ length: room.world.totalRounds }, (_, i) => i + 1).map((r) => (
                  <option key={r} value={r}>
                    R{r}/{room.world.totalRounds} — {room.world.roundLabels?.[r] ?? `Rodada ${r}`}
                  </option>
                ))}
              </select>

              <button
                type="button"
                disabled={calendarOnlyMyClub || calendarRound >= room.world.totalRounds}
                onClick={() => setCalendarRound((r) => Math.min(room.world.totalRounds, r + 1))}
                className="min-h-[36px] rounded-lg border border-slate-700 bg-slate-950 px-2.5 text-slate-200 hover:bg-slate-800 disabled:opacity-40 cursor-pointer"
                aria-label="Próxima rodada"
              >
                <ChevronRight className="h-4 w-4" />
              </button>

              {!calendarOnlyMyClub && calendarRound !== room.world.currentRound && (
                <button
                  type="button"
                  onClick={() => setCalendarRound(room.world.currentRound)}
                  className="min-h-[36px] rounded-lg bg-emerald-500/20 border border-emerald-500/40 px-2.5 text-[11px] font-bold text-emerald-300 hover:bg-emerald-500/30 cursor-pointer"
                >
                  Rodada Atual (R{room.world.currentRound})
                </button>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <select
                aria-label="Filtrar calendário por competição"
                value={calendarCompFilter}
                onChange={(e) => setCalendarCompFilter(e.target.value)}
                className="min-h-[36px] rounded-lg border border-slate-700 bg-slate-950 px-3 text-xs font-bold text-white"
              >
                <option value="ALL">Todas as competições</option>
                {Object.values(room.world.competitions).map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>

              {myClub && (
                <button
                  type="button"
                  onClick={() => setCalendarOnlyMyClub((v) => !v)}
                  className={`min-h-[36px] rounded-lg border px-3 text-xs font-bold transition cursor-pointer ${
                    calendarOnlyMyClub
                      ? 'border-emerald-400 bg-emerald-500 text-slate-950'
                      : 'border-slate-700 bg-slate-950 text-slate-300 hover:bg-slate-800'
                  }`}
                >
                  {calendarOnlyMyClub ? `Mostrando todos os jogos do ${myClub.shortName}` : `Só jogos do ${myClub.shortName}`}
                </button>
              )}
            </div>
          </div>

          {(() => {
            const rawFixtures = calendarOnlyMyClub && myClub
              ? Object.values(room.world.fixtures)
                  .filter(
                    (f) =>
                      !f.isNationalMatch &&
                      (f.homeClubId === myClub.id || f.awayClubId === myClub.id),
                  )
                  .sort((a, b) => a.roundNumber - b.roundNumber)
              : (room.world.roundFixtureIds[calendarRound] ?? [])
                  .map((fid) => room.world.fixtures[fid])
                  .filter((f): f is NonNullable<typeof f> => Boolean(f));

            const visibleFixtures = rawFixtures.filter((f) =>
              calendarCompFilter === 'ALL' ? true : f.competitionId === calendarCompFilter,
            );

            if (visibleFixtures.length === 0) {
              return (
                <p className="py-8 text-center text-xs text-slate-400">
                  Nenhum jogo encontrado para este filtro/rodada (fases de mata-mata são sorteadas conforme a competição avança).
                </p>
              );
            }

            return (
              <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3 max-h-[560px] overflow-y-auto pr-1">
                {visibleFixtures.map((f) => {
                  const home = f.isNationalMatch
                    ? room.world.nationalTeams?.[f.homeClubId]
                    : room.world.clubs[f.homeClubId];
                  const away = f.isNationalMatch
                    ? room.world.nationalTeams?.[f.awayClubId]
                    : room.world.clubs[f.awayClubId];
                  const comp = room.world.competitions[f.competitionId];
                  if (!home || !away) return null;
                  const isMine =
                    (!f.isNationalMatch && (f.homeClubId === myClub?.id || f.awayClubId === myClub?.id)) ||
                    (f.isNationalMatch &&
                      (f.homeClubId === viewer?.nationalTeamId || f.awayClubId === viewer?.nationalTeamId));
                  const isFriend =
                    !isMine &&
                    !f.isNationalMatch &&
                    (humanClubIds.has(f.homeClubId) || humanClubIds.has(f.awayClubId));

                  return (
                    <div
                      key={f.id}
                      className={`rounded-xl border px-3 py-2.5 text-xs space-y-1 ${
                        isMine
                          ? 'border-emerald-500/60 bg-emerald-950/30'
                          : isFriend
                            ? 'border-amber-500/40 bg-amber-950/20'
                            : 'border-slate-800 bg-slate-950/60'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2 text-[10px] text-slate-400">
                        <span className="truncate font-bold text-sky-300">
                          {comp?.name ?? f.competitionId}
                          {f.cupStage && f.cupStage !== 'GRUPOS'
                            ? ` • ${CUP_STAGE_LABELS[f.cupStage]}`
                            : f.groupName
                              ? ` • Grupo ${f.groupName}`
                              : ''}
                        </span>
                        <span className="font-mono shrink-0">R{f.roundNumber}</span>
                      </div>
                      <div className="flex items-center justify-between gap-2">
                        <span className="truncate font-bold text-white flex-1">{home.name}</span>
                        <span className="font-mono font-black text-sm tabular-nums shrink-0 px-2">
                          {f.played ? (
                            <span className="text-emerald-400">
                              {f.homeGoals} x {f.awayGoals}
                            </span>
                          ) : (
                            <span className="text-slate-500">vs</span>
                          )}
                        </span>
                        <span className="truncate font-bold text-white flex-1 text-right">{away.name}</span>
                      </div>
                      {f.penaltyShootout && (
                        <p className="text-[10px] text-center text-amber-300 font-bold">
                          Pênaltis: {f.penaltyShootout.homeScore} x {f.penaltyShootout.awayScore}
                        </p>
                      )}
                    </div>
                  );
                })}
              </div>
            );
          })()}
        </section>
      ) : tab === 'CHAMPIONS' ? (
        <div className="space-y-6">
          {/* Current season live champions board */}
          <section className="rounded-2xl border border-emerald-500/30 bg-slate-900/80 p-4 space-y-3">
            <h2 className="text-sm font-black text-emerald-400 flex items-center gap-2">
              <Crown className="h-4 w-4" />
              Campeões da Temporada Atual ({room.world.seasonYear})
            </h2>
            <div className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-4 text-xs">
              {Object.values(room.world.competitions).map((c) => {
                const champ = c.championClubId
                  ? room.world.clubs[c.championClubId]?.name ??
                    room.world.nationalTeams?.[c.championClubId]?.name
                  : null;
                return (
                  <div
                    key={c.id}
                    className={`rounded-xl border p-3 ${
                      champ
                        ? 'border-amber-400/40 bg-amber-950/20'
                        : 'border-slate-800 bg-slate-950/50'
                    }`}
                  >
                    <span className="text-[10px] font-bold uppercase text-slate-400 block truncate">
                      {c.name}
                    </span>
                    <p className={`mt-1 font-extrabold ${champ ? 'text-amber-300' : 'text-slate-500'}`}>
                      {champ ? `🏆 ${champ}` : 'Em disputa...'}
                    </p>
                  </div>
                );
              })}
            </div>
          </section>

          {/* Past seasons gallery */}
          <section className="rounded-2xl border border-slate-800 bg-slate-900/80 p-4 space-y-3">
            <h2 className="text-sm font-black text-white flex items-center gap-2">
              <Trophy className="h-4 w-4 text-amber-400" />
              Galeria de Campeões dos Anos Passados ({room.world.championsHistory.length})
            </h2>
            {room.world.championsHistory.length === 0 ? (
              <p className="py-6 text-center text-xs text-slate-400">
                Nenhuma temporada anterior encerrada ainda. Ao final de {room.world.seasonYear}, todos os campeões e prêmios individuais ficarão salvos aqui!
              </p>
            ) : (
              <div className="space-y-3">
                {room.world.championsHistory.map((rec) => (
                  <div
                    key={rec.seasonYear}
                    className="rounded-xl border border-slate-800 bg-slate-950/70 p-4 space-y-3 text-xs"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-800 pb-2">
                      <span className="text-sm font-black text-amber-300">
                        🏆 Temporada {rec.seasonYear}
                      </span>
                      {rec.awards?.goldenBall && (
                        <span className="rounded-full bg-yellow-400/15 border border-yellow-400/40 px-2.5 py-0.5 text-[11px] font-bold text-yellow-200">
                          🏅 Bola de Ouro: {rec.awards.goldenBall.playerName} ({rec.awards.goldenBall.clubName})
                        </span>
                      )}
                    </div>

                    <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
                      <div>
                        <span className="text-slate-400">
                          {isEurope ? `${primaryLeagueLabel}: ` : 'Série A: '}
                        </span>
                        <strong className="text-emerald-300">{rec.serieA}</strong>
                      </div>
                      {!isEurope && (
                        <>
                          <div><span className="text-slate-400">Série B: </span><strong className="text-white">{rec.serieB}</strong></div>
                          <div><span className="text-slate-400">Série C: </span><strong className="text-white">{rec.serieC}</strong></div>
                          <div><span className="text-slate-400">Série D: </span><strong className="text-white">{rec.serieD}</strong></div>
                        </>
                      )}
                      <div><span className="text-slate-400">{cupLabel}: </span><strong className="text-amber-300">{rec.copaDoBrasil}</strong></div>
                      {rec.championsLeague && (
                        <div><span className="text-slate-400">Champions League: </span><strong className="text-sky-300">{rec.championsLeague}</strong></div>
                      )}
                      {rec.europaLeague && (
                        <div><span className="text-slate-400">Europa League: </span><strong className="text-indigo-300">{rec.europaLeague}</strong></div>
                      )}
                      {rec.libertadores && (
                        <div><span className="text-slate-400">Libertadores: </span><strong className="text-amber-300">{rec.libertadores}</strong></div>
                      )}
                      {rec.sulAmericana && (
                        <div><span className="text-slate-400">Sul-Americana: </span><strong className="text-indigo-300">{rec.sulAmericana}</strong></div>
                      )}
                      {rec.copaAmerica && (
                        <div><span className="text-slate-400">Copa América: </span><strong className="text-emerald-300">{rec.copaAmerica}</strong></div>
                      )}
                      {rec.awards?.topScorer && (
                        <div><span className="text-slate-400">⚽ Artilheiro: </span><strong className="text-white">{rec.awards.topScorer.playerName} ({rec.awards.topScorer.goals}G)</strong></div>
                      )}
                      {rec.awards?.topAssister && (
                        <div><span className="text-slate-400">🎯 Garçom: </span><strong className="text-white">{rec.awards.topAssister.playerName} ({rec.awards.topAssister.assists}A)</strong></div>
                      )}
                    </div>

                    {rec.stateChampions && Object.keys(rec.stateChampions).length > 0 && (
                      <div className="pt-2 border-t border-slate-800/70 flex flex-wrap gap-x-4 gap-y-1 text-[11px] text-slate-400">
                        <span className="font-bold text-sky-300">Estaduais:</span>
                        {Object.entries(rec.stateChampions).map(([stName, champName]) => (
                          <span key={stName}>
                            {stName}: <strong className="text-slate-200">{champName}</strong>
                          </span>
                        ))}
                      </div>
                    )}
                  </div>
                ))}
              </div>
            )}
          </section>
        </div>
      ) : tab === 'AWARDS' ? (
        <div className="space-y-6">
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-800 bg-slate-900/70 px-4 py-2.5">
            <span className="text-xs font-extrabold text-slate-300">
              Filtrar rankings por competição:
            </span>
            <select
              aria-label="Filtrar rankings por competição"
              value={awardsCompFilter}
              onChange={(e) => setAwardsCompFilter(e.target.value)}
              className="min-h-[36px] rounded-lg border border-slate-700 bg-slate-950 px-3 text-xs font-bold text-white"
            >
              <option value="ALL">Geral (Todas as competições)</option>
              {Object.values(room.world.competitions)
                .filter((c) => c.type !== 'NATIONAL')
                .map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
            </select>
          </div>

          <div className="grid gap-4 lg:grid-cols-3">
            {/* Artilharia */}
            <section className="rounded-2xl border border-slate-800 bg-slate-900/70 p-4 space-y-3">
              <h3 className="text-sm font-black text-emerald-400">
                ⚽ Artilharia ({room.world.seasonYear})
              </h3>
              {topScorers.length === 0 ? (
                <p className="text-xs text-slate-400">Nenhum gol marcado ainda.</p>
              ) : (
                <div className="space-y-1.5">
                  {topScorers.map((s, idx) => (
                    <div
                      key={s.playerId}
                      className="flex items-center justify-between gap-2 rounded-xl border border-slate-800 bg-slate-950/60 px-3 py-2 text-xs"
                    >
                      <div className="min-w-0">
                        <p className="truncate font-bold text-white">
                          {idx + 1}. {s.playerName}
                        </p>
                        <p className="text-[11px] text-slate-400">
                          {s.position} • {s.clubName}
                        </p>
                      </div>
                      <div className="text-right shrink-0 tabular-nums">
                        <span className="font-black text-emerald-400">{s.goals} gols</span>
                        <span className="block text-[10px] text-slate-400">{s.assists} assist.</span>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </section>

            {/* Garçom (Assistências) */}
            <section className="rounded-2xl border border-slate-800 bg-slate-900/70 p-4 space-y-3">
              <h3 className="text-sm font-black text-sky-400">
                🎯 Líderes em Assistências ({room.world.seasonYear})
              </h3>
              {topAssisters.length === 0 ? (
                <p className="text-xs text-slate-400">Nenhuma assistência registrada ainda.</p>
              ) : (
                <div className="space-y-1.5">
                  {topAssisters.map((s, idx) => (
                    <div
                      key={s.playerId}
                      className="flex items-center justify-between gap-2 rounded-xl border border-slate-800 bg-slate-950/60 px-3 py-2 text-xs"
                    >
                      <div className="min-w-0">
                        <p className="truncate font-bold text-white">
                          {idx + 1}. {s.playerName}
                        </p>
                        <p className="text-[11px] text-slate-400">
                          {s.position} • {s.clubName}
                        </p>
                      </div>
                      <div className="text-right shrink-0 tabular-nums">
                        <span className="font-black text-sky-400">{s.assists} assist.</span>
                        <span className="block text-[10px] text-slate-400">{s.goals} gols</span>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </section>

            {/* Corrida pela Bola de Ouro */}
            <section className="rounded-2xl border border-amber-500/30 bg-amber-950/15 p-4 space-y-3">
              <h3 className="text-sm font-black text-amber-300">
                🏅 Corrida pela Bola de Ouro ({room.world.seasonYear})
              </h3>
              {goldenBallRace.length === 0 ? (
                <p className="text-xs text-slate-400">A disputa começa com os primeiros jogos.</p>
              ) : (
                <div className="space-y-1.5">
                  {goldenBallRace.map((g, idx) => (
                    <div
                      key={g.playerId}
                      className="flex items-center justify-between gap-2 rounded-xl border border-amber-500/20 bg-slate-950/70 px-3 py-2 text-xs"
                    >
                      <div className="min-w-0">
                        <p className="truncate font-bold text-white">
                          {idx === 0 ? '🥇 ' : idx === 1 ? '🥈 ' : idx === 2 ? '🥉 ' : `${idx + 1}. `}
                          {g.playerName}
                        </p>
                        <p className="text-[11px] text-slate-400">
                          {g.position} • {g.clubName} • OVR {g.strength}
                        </p>
                      </div>
                      <div className="text-right shrink-0 tabular-nums">
                        <span className="font-black text-amber-300">{g.score} pts</span>
                        <span className="block text-[10px] text-slate-400">
                          {g.goals}G / {g.assists}A
                        </span>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </section>
          </div>

          {room.world.championsHistory.some((h) => h.awards) && (
            <section className="rounded-2xl border border-slate-800 bg-slate-900/70 p-4 space-y-3">
              <h3 className="text-sm font-black text-white">
                Prêmios Individuais das Temporadas Anteriores
              </h3>
              <div className="space-y-2">
                {room.world.championsHistory
                  .filter((h) => h.awards)
                  .map((h) => (
                    <div
                      key={h.seasonYear}
                      className="rounded-xl border border-slate-800 bg-slate-950/60 p-3 text-xs grid sm:grid-cols-4 gap-2"
                    >
                      <div className="font-black text-amber-300">Temp. {h.seasonYear}</div>
                      {h.awards?.goldenBall && (
                        <div>
                          🏅 Bola de Ouro:{' '}
                          <strong className="text-white">{h.awards.goldenBall.playerName}</strong>{' '}
                          <span className="text-slate-400">({h.awards.goldenBall.clubName})</span>
                        </div>
                      )}
                      {h.awards?.topScorer && (
                        <div>
                          ⚽ Artilheiro:{' '}
                          <strong className="text-emerald-300">{h.awards.topScorer.playerName}</strong>{' '}
                          ({h.awards.topScorer.goals}G)
                        </div>
                      )}
                      {h.awards?.topAssister && (
                        <div>
                          🎯 Garçom:{' '}
                          <strong className="text-sky-300">{h.awards.topAssister.playerName}</strong>{' '}
                          ({h.awards.topAssister.assists}A)
                        </div>
                      )}
                    </div>
                  ))}
              </div>
            </section>
          )}
        </div>
      ) : (
      <div className="grid gap-6 lg:grid-cols-3">
        <div className="lg:col-span-2 rounded-2xl border border-slate-800 bg-slate-900/70 overflow-hidden">
          {tab === 'A' || tab === 'B' || tab === 'C' || tab === 'D' ? (
            <>
              <div className="border-b border-slate-800 px-4 py-3 flex items-center justify-between">
                <h2 className="text-base font-extrabold text-white">
                  {isEurope ? primaryLeagueLabel : `Brasileirão Série ${tab}`} — {room.world.seasonYear}
                </h2>
                <div className="flex gap-3 text-[11px] font-bold">
                  <span className="text-emerald-400">
                    {isEurope
                      ? 'G4 Champions League'
                      : tab === 'A'
                        ? 'G6 Libertadores'
                        : 'G4 Acesso'}
                  </span>
                  {!isEurope && tab !== 'D' && <span className="text-rose-400">Z4 Rebaixamento</span>}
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
                      const isTop = tab === 'A' ? pos <= 6 : pos <= 4;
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
                                isTop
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
          ) : tab === 'ESTADUAIS' ? (
            <div>
              <div className="border-b border-slate-800 p-3 flex flex-wrap gap-1.5">
                {STATE_COMPETITIONS_META.map((meta) => (
                  <button
                    key={meta.id}
                    type="button"
                    onClick={() => setStateCompId(meta.id)}
                    className={`rounded-lg px-2.5 py-1.5 text-xs font-bold cursor-pointer ${
                      stateCompId === meta.id
                        ? 'bg-sky-400 text-slate-950'
                        : 'bg-slate-800 text-slate-300 hover:bg-slate-700'
                    }`}
                  >
                    {meta.name}
                  </button>
                ))}
              </div>
              {renderGroupAndKnockout(stateCompId)}
            </div>
          ) : tab === 'CDB' ? (
            renderGroupAndKnockout('copa-do-brasil')
          ) : tab === 'LIBERTADORES' ? (
            renderGroupAndKnockout(isEurope ? 'champions-league' : 'libertadores')
          ) : tab === 'SUL_AMERICANA' ? (
            renderGroupAndKnockout(isEurope ? 'europa-league' : 'sul-americana')
          ) : (
            renderGroupAndKnockout('copa-america')
          )}
        </div>

        <aside className="rounded-2xl border border-slate-800 bg-slate-900/70 p-4 space-y-3 h-fit">
          <div className="flex items-center justify-between gap-2">
            <h3 className="text-sm font-extrabold text-white truncate">
              Artilharia — {activeComp && activeComp.type !== 'NATIONAL' ? activeComp.name : 'Temporada'}
            </h3>
            <button
              type="button"
              onClick={() => {
                if (activeCompId && activeComp?.type !== 'NATIONAL') {
                  setAwardsCompFilter(activeCompId);
                }
                setTab('AWARDS');
              }}
              className="text-[11px] font-bold text-amber-300 hover:underline cursor-pointer shrink-0"
            >
              Ver prêmios →
            </button>
          </div>
          {topScorers.length === 0 ? (
            <p className="text-xs text-slate-400">
              Os artilheiros aparecerão após o início das partidas.
            </p>
          ) : (
            <div className="space-y-2">
              {topScorers.slice(0, 10).map((s, idx) => (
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
      )}
    </div>
  );
}
