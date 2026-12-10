import { Award, Briefcase, Check, Flag, LogOut, Sparkles, Wand2, X } from 'lucide-react';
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
import { POSITION_BADGE_CLASSES } from '../lib/format';

interface CareerTabProps {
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

export function CareerTab({ room, onSend }: CareerTabProps) {
  const viewer = room.managers[room.viewerManagerId];
  const myClub = viewer?.clubId ? room.world.clubs[viewer.clubId] : undefined;
  const nationalTeam = viewer?.nationalTeamId
    ? room.world.nationalTeams?.[viewer.nationalTeamId]
    : undefined;

  const [ntSubTab, setNtSubTab] = useState<'LINEUP' | 'CALLUP'>('LINEUP');
  const [selectedNtPlayerId, setSelectedNtPlayerId] = useState<string | null>(null);
  const [draftCallUp, setDraftCallUp] = useState<string[] | null>(null);
  const [confirmResignClub, setConfirmResignClub] = useState(false);

  const openOffers = useMemo(() => {
    if (!viewer) return [];
    return Object.values(room.world.jobOffers ?? {}).filter(
      (o) =>
        o.managerId === viewer.id &&
        (o.status === 'PENDING' || o.status === 'ACCEPTED_PENDING'),
    );
  }, [room.world.jobOffers, viewer]);

  const nationalCandidates = useMemo(() => {
    if (!nationalTeam) return [];
    return Object.values(room.world.players)
      .filter((p) => (p.nationality || 'BR') === nationalTeam.countryCode)
      .sort((a, b) => b.strength - a.strength);
  }, [nationalTeam, room.world.players]);

  if (!viewer) return null;

  const ntLineupPlayers = nationalTeam
    ? nationalTeam.lineup
        .map((id) => room.world.players[id])
        .filter((p): p is Player => Boolean(p))
    : [];
  const ntBenchPlayers = nationalTeam
    ? nationalTeam.bench
        .map((id) => room.world.players[id])
        .filter((p): p is Player => Boolean(p))
    : [];
  const ntUsed = new Set([
    ...(nationalTeam?.lineup ?? []),
    ...(nationalTeam?.bench ?? []),
  ]);
  const ntRestPlayers = nationalTeam
    ? nationalTeam.squadPlayerIds
        .filter((id) => !ntUsed.has(id))
        .map((id) => room.world.players[id])
        .filter((p): p is Player => Boolean(p))
    : [];

  const handleNtPlayerClick = (player: Player) => {
    if (!nationalTeam) return;
    if (!selectedNtPlayerId) {
      setSelectedNtPlayerId(player.id);
      return;
    }
    if (selectedNtPlayerId === player.id) {
      setSelectedNtPlayerId(null);
      return;
    }
    const newLineup = [...nationalTeam.lineup];
    const newBench = [...nationalTeam.bench];
    const iLA = newLineup.indexOf(selectedNtPlayerId);
    const iBA = newBench.indexOf(selectedNtPlayerId);
    const iLB = newLineup.indexOf(player.id);
    const iBB = newBench.indexOf(player.id);

    if (iLA !== -1 && iLB !== -1) {
      newLineup[iLA] = player.id;
      newLineup[iLB] = selectedNtPlayerId;
    } else if (iLA !== -1 && iBB !== -1) {
      newLineup[iLA] = player.id;
      newBench[iBB] = selectedNtPlayerId;
    } else if (iBA !== -1 && iLB !== -1) {
      newBench[iBA] = player.id;
      newLineup[iLB] = selectedNtPlayerId;
    } else if (iLA !== -1 && iLB === -1 && iBB === -1) {
      newLineup[iLA] = player.id;
    } else if (iLB !== -1 && iLA === -1 && iBA === -1) {
      newLineup[iLB] = selectedNtPlayerId;
    } else if (iBA !== -1 && iLB === -1 && iBB === -1) {
      newBench[iBA] = player.id;
    } else if (iBB !== -1 && iLA === -1 && iBA === -1) {
      newBench[iBB] = selectedNtPlayerId;
    }

    onSend({
      type: 'national:update_lineup',
      lineup: newLineup,
      bench: newBench,
    });
    setSelectedNtPlayerId(null);
  };

  const updateNtTactics = (partial: Partial<ClubTactics>) => {
    if (!nationalTeam) return;
    onSend({
      type: 'national:update_tactics',
      tactics: { ...nationalTeam.tactics, ...partial },
    });
  };

  const activeCallUpIds = draftCallUp ?? nationalTeam?.squadPlayerIds ?? [];

  const toggleCallUpPlayer = (playerId: string) => {
    const set = new Set(activeCallUpIds);
    if (set.has(playerId)) set.delete(playerId);
    else set.add(playerId);
    setDraftCallUp(Array.from(set));
  };

  return (
    <div className="space-y-6">
      {/* Manager Profile + Job Offers */}
      <div className="grid gap-6 lg:grid-cols-3">
        <section className="rounded-2xl border border-slate-800 bg-slate-900/80 p-4 space-y-4">
          <h2 className="flex items-center gap-2 text-sm font-extrabold text-white">
            <Award className="h-4 w-4 text-amber-400" />
            Perfil do Técnico
          </h2>

          <div className="grid grid-cols-2 gap-3 text-center">
            <div className="rounded-xl border border-slate-800 bg-slate-950/60 p-3">
              <p className="text-[11px] uppercase text-slate-400 font-bold">Prestígio</p>
              <p className="text-2xl font-black text-emerald-400 tabular-nums">{viewer.prestige}</p>
            </div>
            <div className="rounded-xl border border-slate-800 bg-slate-950/60 p-3">
              <p className="text-[11px] uppercase text-slate-400 font-bold">Títulos</p>
              <p className="text-2xl font-black text-amber-400 tabular-nums">{viewer.titlesWon}</p>
            </div>
          </div>

          <div className="rounded-xl border border-slate-800 bg-slate-950/60 p-3 text-xs space-y-2">
            <p className="text-slate-400">
              Clube atual:{' '}
              <strong className="text-white">
                {myClub ? `${myClub.name} (Confiança ${myClub.boardConfidence}%)` : 'Desempregado'}
              </strong>
            </p>
            <p className="text-slate-400">
              Seleção:{' '}
              <strong className="text-amber-300">
                {nationalTeam ? nationalTeam.name : 'Nenhuma'}
              </strong>
            </p>

            {myClub && (
              <div className="pt-2 border-t border-slate-800">
                {confirmResignClub ? (
                  <div className="space-y-1.5">
                    <p className="text-[11px] font-bold text-rose-300">
                      Tem certeza? Você deixará o {myClub.name} e receberá propostas de outros clubes.
                    </p>
                    <div className="flex gap-1.5">
                      <button
                        type="button"
                        onClick={() => {
                          onSend({ type: 'career:resign_club' });
                          setConfirmResignClub(false);
                        }}
                        className="flex-1 rounded-lg bg-rose-600 px-2.5 py-1.5 text-[11px] font-black text-white hover:bg-rose-500 cursor-pointer"
                      >
                        Confirmar Rescisão
                      </button>
                      <button
                        type="button"
                        onClick={() => setConfirmResignClub(false)}
                        className="rounded-lg bg-slate-800 px-2.5 py-1.5 text-[11px] font-bold text-slate-300 hover:bg-slate-700 cursor-pointer"
                      >
                        Cancelar
                      </button>
                    </div>
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={() => setConfirmResignClub(true)}
                    className="w-full inline-flex items-center justify-center gap-1.5 rounded-lg border border-rose-500/40 bg-rose-500/10 px-3 py-1.5 text-[11px] font-bold text-rose-200 hover:bg-rose-500/20 cursor-pointer"
                  >
                    <LogOut className="h-3.5 w-3.5" />
                    Pedir Demissão / Mudar de Clube
                  </button>
                )}
              </div>
            )}
          </div>

          <div className="space-y-2">
            <h3 className="text-xs font-black uppercase tracking-wider text-slate-400">
              Histórico de Carreira
            </h3>
            {(viewer.careerHistory ?? []).length === 0 ? (
              <p className="text-xs text-slate-500">Nenhum evento registrado ainda.</p>
            ) : (
              <div className="space-y-1.5 max-h-[220px] overflow-y-auto">
                {viewer.careerHistory.map((h, i) => (
                  <div
                    key={i}
                    className="rounded-lg border border-slate-800 bg-slate-950/50 px-2.5 py-1.5 text-xs text-slate-300"
                  >
                    <span className="font-mono text-[10px] text-emerald-400 mr-1.5">
                      {h.seasonYear} R{h.round}
                    </span>
                    {h.text}
                  </div>
                ))}
              </div>
            )}
          </div>
        </section>

        <section className="lg:col-span-2 rounded-2xl border border-slate-800 bg-slate-900/80 p-4 space-y-4">
          <div className="flex items-center justify-between gap-2">
            <h2 className="flex items-center gap-2 text-sm font-extrabold text-white">
              <Briefcase className="h-4 w-4 text-emerald-400" />
              Propostas de Clubes &amp; Convites de Seleção ({openOffers.length})
            </h2>
          </div>

          {!myClub && (
            <div className="rounded-xl border border-amber-500/40 bg-amber-950/30 p-3 text-xs font-bold text-amber-200">
              Você foi demitido ou está sem clube! Escolha uma das propostas abaixo para continuar comandando um time.
            </div>
          )}

          {openOffers.length === 0 ? (
            <div className="rounded-xl border border-slate-800 bg-slate-950/50 p-6 text-center text-xs text-slate-400 space-y-1">
              <p>Nenhuma proposta aberta no momento.</p>
              <p>
                Bons resultados e prestígio alto geram convites de clubes maiores e de Seleções Sul-Americanas!
              </p>
            </div>
          ) : (
            <div className="space-y-3">
              {openOffers.map((offer) => (
                <div
                  key={offer.id}
                  className="rounded-xl border border-slate-700 bg-slate-950/70 p-4 flex flex-wrap items-center justify-between gap-4"
                >
                  <div className="space-y-1 min-w-0 flex-1">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span
                        className={`rounded px-2 py-0.5 text-[10px] font-black uppercase ${
                          offer.targetType === 'NATIONAL_TEAM'
                            ? 'bg-amber-400 text-slate-950'
                            : offer.reason === 'DEMISSAO'
                              ? 'bg-rose-500/20 text-rose-300'
                              : 'bg-emerald-500/20 text-emerald-300'
                        }`}
                      >
                        {offer.targetType === 'NATIONAL_TEAM'
                          ? 'Seleção'
                          : offer.reason === 'DEMISSAO'
                            ? 'Proposta Urgente'
                            : 'Convite de Clube'}
                      </span>
                      <h3 className="text-sm font-extrabold text-white">
                        {offer.targetName}
                      </h3>
                    </div>
                    <p className="text-xs text-slate-300">{offer.message}</p>
                    <p className="text-[11px] text-slate-400">
                      Válida até a rodada {offer.expiresRound}
                    </p>
                  </div>

                  {offer.status === 'ACCEPTED_PENDING' ? (
                    <span className="rounded-xl border border-amber-500/40 bg-amber-500/15 px-3 py-2 text-xs font-bold text-amber-200">
                      Aguardando decisão da diretoria (Disputa C6 na virada)
                    </span>
                  ) : (
                    <div className="flex gap-2">
                      <button
                        type="button"
                        onClick={() =>
                          onSend({
                            type: 'career:respond_job_offer',
                            offerId: offer.id,
                            accept: true,
                          })
                        }
                        className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl bg-emerald-500 px-4 py-2 text-xs font-black text-slate-950 hover:bg-emerald-400 cursor-pointer"
                      >
                        <Check className="h-3.5 w-3.5" /> Aceitar
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          onSend({
                            type: 'career:respond_job_offer',
                            offerId: offer.id,
                            accept: false,
                          })
                        }
                        className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border border-slate-700 bg-slate-800 px-3 py-2 text-xs font-bold text-slate-300 hover:bg-slate-700 cursor-pointer"
                      >
                        <X className="h-3.5 w-3.5" /> Recusar
                      </button>
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}
        </section>
      </div>

      {/* National Team Management */}
      {nationalTeam && (
        <section className="rounded-2xl border border-amber-500/40 bg-slate-900/80 overflow-hidden">
          <div
            className="p-4 flex flex-wrap items-center justify-between gap-3 border-b border-slate-800"
            style={{ backgroundColor: `${nationalTeam.primaryColor}22` }}
          >
            <div className="flex items-center gap-3">
              <ClubBadge
                shortName={nationalTeam.shortName}
                primaryColor={nationalTeam.primaryColor}
                secondaryColor={nationalTeam.secondaryColor}
                size="md"
              />
              <div>
                <h2 className="flex items-center gap-2 text-base font-black text-white">
                  <Flag className="h-4 w-4 text-amber-400" />
                  {nationalTeam.name} ({nationalTeam.squadPlayerIds.length} convocados)
                </h2>
                <p className="text-xs text-slate-300">
                  Você comanda esta seleção nas Datas FIFA (Copa América) sem deixar seu clube.
                </p>
              </div>
            </div>

            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => setNtSubTab('LINEUP')}
                className={`min-h-[38px] rounded-xl px-3 py-1.5 text-xs font-black cursor-pointer ${
                  ntSubTab === 'LINEUP'
                    ? 'bg-amber-400 text-slate-950'
                    : 'bg-slate-800 text-slate-300'
                }`}
              >
                Escalação &amp; Tática
              </button>
              <button
                type="button"
                onClick={() => {
                  setDraftCallUp(null);
                  setNtSubTab('CALLUP');
                }}
                className={`min-h-[38px] rounded-xl px-3 py-1.5 text-xs font-black cursor-pointer ${
                  ntSubTab === 'CALLUP'
                    ? 'bg-amber-400 text-slate-950'
                    : 'bg-slate-800 text-slate-300'
                }`}
              >
                Convocação ({nationalTeam.squadPlayerIds.length})
              </button>
              <button
                type="button"
                onClick={() => onSend({ type: 'national:auto_call_up' })}
                className="inline-flex min-h-[38px] items-center gap-1 rounded-xl border border-emerald-500/40 bg-emerald-500/15 px-3 py-1.5 text-xs font-bold text-emerald-300 hover:bg-emerald-500/25 cursor-pointer"
              >
                <Wand2 className="h-3.5 w-3.5" /> Auto-convocar
              </button>
              <button
                type="button"
                onClick={() => onSend({ type: 'career:resign_national_team' })}
                className="inline-flex min-h-[38px] items-center gap-1 rounded-xl border border-rose-500/40 bg-rose-500/15 px-3 py-1.5 text-xs font-bold text-rose-200 hover:bg-rose-500/25 cursor-pointer"
              >
                <LogOut className="h-3.5 w-3.5" /> Deixar Seleção
              </button>
            </div>
          </div>

          {ntSubTab === 'LINEUP' ? (
            <div className="p-4 grid gap-4 lg:grid-cols-3">
              <div className="lg:col-span-2 overflow-x-auto max-h-[460px]">
                <p className="text-xs text-slate-400 mb-2">
                  {selectedNtPlayerId
                    ? 'Clique em outro convocado para trocar.'
                    : 'Clique em dois jogadores para trocar titular/reserva na Seleção.'}
                </p>
                <table className="w-full text-left border-collapse text-xs">
                  <thead className="sticky top-0 bg-slate-950 text-[10px] uppercase text-slate-400">
                    <tr>
                      <th className="py-2 px-2">Pos</th>
                      <th className="py-2 px-2">Jogador</th>
                      <th className="py-2 px-2">Clube</th>
                      <th className="py-2 px-2 text-right">Força</th>
                      <th className="py-2 px-2 text-right">Status</th>
                    </tr>
                  </thead>
                  <tbody>
                    {[
                      ...ntLineupPlayers.map((p) => ({ p, label: 'Titular' })),
                      ...ntBenchPlayers.map((p) => ({ p, label: 'Reserva' })),
                      ...ntRestPlayers.map((p) => ({ p, label: 'Convocado' })),
                    ].map(({ p, label }) => (
                      <tr
                        key={p.id}
                        onClick={() => handleNtPlayerClick(p)}
                        className={`border-b border-slate-800/70 cursor-pointer ${
                          selectedNtPlayerId === p.id
                            ? 'bg-amber-400/20'
                            : 'hover:bg-slate-800/50'
                        }`}
                      >
                        <td className="py-1.5 px-2">
                          <span
                            className={`rounded border px-1.5 py-0.5 text-[10px] font-black ${POSITION_BADGE_CLASSES[p.position]}`}
                          >
                            {p.position}
                          </span>
                        </td>
                        <td className="py-1.5 px-2 font-bold text-white">{p.name}</td>
                        <td className="py-1.5 px-2 text-slate-400">
                          {p.clubId ? room.world.clubs[p.clubId]?.shortName : 'Livre'}
                        </td>
                        <td className="py-1.5 px-2 text-right font-black text-emerald-400 tabular-nums">
                          {p.strength}
                        </td>
                        <td className="py-1.5 px-2 text-right text-slate-300">{label}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              <div className="space-y-3 rounded-xl border border-slate-800 bg-slate-950/60 p-3 h-fit">
                <h3 className="text-xs font-black uppercase tracking-wider text-amber-300 flex items-center gap-1.5">
                  <Sparkles className="h-3.5 w-3.5" /> Tática da Seleção
                </h3>
                <div>
                  <label htmlFor="nt-formation" className="block text-xs font-bold text-slate-300 mb-1">
                    Formação
                  </label>
                  <select
                    id="nt-formation"
                    value={nationalTeam.tactics.formation}
                    onChange={(e) =>
                      updateNtTactics({ formation: e.target.value as Formation })
                    }
                    className="w-full min-h-[40px] rounded-xl border border-slate-700 bg-slate-900 px-3 text-xs font-bold text-white"
                  >
                    {FORMATIONS.map((f) => (
                      <option key={f} value={f}>
                        {f}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label htmlFor="nt-style" className="block text-xs font-bold text-slate-300 mb-1">
                    Postura
                  </label>
                  <select
                    id="nt-style"
                    value={nationalTeam.tactics.style}
                    onChange={(e) =>
                      updateNtTactics({ style: e.target.value as TacticalStyle })
                    }
                    className="w-full min-h-[40px] rounded-xl border border-slate-700 bg-slate-900 px-3 text-xs font-bold text-white"
                  >
                    <option value="DEFENSIVO">Defensivo</option>
                    <option value="EQUILIBRADO">Equilibrado</option>
                    <option value="OFENSIVO">Ofensivo</option>
                  </select>
                </div>
                <div>
                  <label htmlFor="nt-marking" className="block text-xs font-bold text-slate-300 mb-1">
                    Marcação
                  </label>
                  <select
                    id="nt-marking"
                    value={nationalTeam.tactics.marking}
                    onChange={(e) =>
                      updateNtTactics({ marking: e.target.value as MarkingStyle })
                    }
                    className="w-full min-h-[40px] rounded-xl border border-slate-700 bg-slate-900 px-3 text-xs font-bold text-white"
                  >
                    <option value="LEVE">Leve</option>
                    <option value="NORMAL">Normal</option>
                    <option value="PESADA">Pesada</option>
                  </select>
                </div>
              </div>
            </div>
          ) : (
            <div className="p-4 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="text-xs text-slate-300">
                  Selecione entre 18 e 26 jogadores ({activeCallUpIds.length} selecionados, mínimo 2 goleiros).
                </p>
                {draftCallUp && (
                  <button
                    type="button"
                    onClick={() => {
                      onSend({
                        type: 'national:call_up',
                        squadPlayerIds: draftCallUp,
                      });
                      setDraftCallUp(null);
                    }}
                    className="min-h-[38px] rounded-xl bg-emerald-500 px-4 py-1.5 text-xs font-black text-slate-950 hover:bg-emerald-400 cursor-pointer"
                  >
                    Confirmar Convocação
                  </button>
                )}
              </div>

              <div className="grid gap-2 sm:grid-cols-2 md:grid-cols-3 max-h-[360px] overflow-y-auto">
                {nationalCandidates.slice(0, 60).map((p) => {
                  const picked = activeCallUpIds.includes(p.id);
                  return (
                    <button
                      key={p.id}
                      type="button"
                      onClick={() => toggleCallUpPlayer(p.id)}
                      className={`flex items-center justify-between gap-2 rounded-xl border px-3 py-2 text-xs text-left cursor-pointer ${
                        picked
                          ? 'border-amber-400 bg-amber-500/15 text-white'
                          : 'border-slate-800 bg-slate-950/60 text-slate-300 hover:border-slate-600'
                      }`}
                    >
                      <span className="truncate">
                        <span className={`mr-1.5 rounded border px-1 text-[10px] font-bold ${POSITION_BADGE_CLASSES[p.position]}`}>
                          {p.position}
                        </span>
                        {p.name}
                      </span>
                      <span className="font-black text-emerald-400 tabular-nums shrink-0">
                        {p.strength}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
          )}
        </section>
      )}
    </div>
  );
}
