import { Check, Copy, Play, Trash2, Users } from 'lucide-react';
import { useMemo, useState } from 'react';
import type { ClientMessage, ClientRoomState, DivisionId } from '@footbras/shared';
import { ClubBadge } from '../components/ClubBadge';
import { formatCurrency } from '../lib/format';

interface LobbyScreenProps {
  room: ClientRoomState;
  onSend: (msg: ClientMessage) => void;
}

export function LobbyScreen({ room, onSend }: LobbyScreenProps) {
  const isEurope = room.world.worldMode === 'EUROPE';
  const [divisionTab, setDivisionTab] = useState<DivisionId>('A');
  const [copied, setCopied] = useState(false);
  const [confirmRemoveId, setConfirmRemoveId] = useState<string | null>(null);

  const viewer = room.managers[room.viewerManagerId];
  const managers = Object.values(room.managers);

  const takenClubs = useMemo(() => {
    const map = new Map<string, string>();
    for (const m of managers) {
      if (m.clubId) map.set(m.clubId, m.name);
    }
    return map;
  }, [managers]);

  const divisionClubs = useMemo(
    () =>
      Object.values(room.world.clubs)
        .filter((c) => !c.isForeign && c.division === divisionTab)
        .sort((a, b) => b.reputation - a.reputation),
    [room.world.clubs, divisionTab],
  );

  const allSelected = managers.every((m) => Boolean(m.clubId));

  const copyCode = async () => {
    try {
      await navigator.clipboard.writeText(room.code);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      // ignore
    }
  };

  return (
    <div className="mx-auto max-w-7xl px-4 py-6 space-y-6">
      {/* Invite & Start Banner */}
      <section className="rounded-2xl border border-slate-800 bg-slate-900/90 p-5 flex flex-wrap items-center justify-between gap-4">
        <div className="space-y-1">
          <p className="text-xs font-bold uppercase tracking-wider text-emerald-400">
            Sala de Espera • {room.name}
          </p>
          <div className="flex items-center gap-3 flex-wrap">
            <span className="text-2xl font-black font-mono tracking-wider text-white">
              {room.code}
            </span>
            <button
              type="button"
              onClick={copyCode}
              className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border border-slate-700 bg-slate-800 px-3 py-1.5 text-xs font-bold text-slate-200 hover:bg-slate-700 cursor-pointer"
            >
              {copied ? <Check className="h-3.5 w-3.5 text-emerald-400" /> : <Copy className="h-3.5 w-3.5" />}
              {copied ? 'Copiado!' : 'Copiar código'}
            </button>
          </div>
          <p className="text-xs text-slate-400">
            Envie esse código para seu amigo entrar e escolher o time dele antes de iniciar a temporada.
          </p>
        </div>

        <div className="flex items-center gap-3">
          {viewer?.isHost ? (
            <button
              type="button"
              disabled={!allSelected}
              onClick={() => onSend({ type: 'lobby:start_game' })}
              className="inline-flex min-h-[48px] items-center gap-2 rounded-xl bg-emerald-500 px-6 py-3 text-sm font-black text-slate-950 hover:bg-emerald-400 disabled:opacity-40 cursor-pointer"
            >
              <Play className="h-4 w-4" />
              {allSelected ? 'Iniciar Temporada' : 'Aguardando clubes...'}
            </button>
          ) : (
            <div className="rounded-xl border border-slate-700 bg-slate-800/70 px-4 py-3 text-xs font-semibold text-slate-300">
              Aguardando o criador da sala iniciar a temporada...
            </div>
          )}
        </div>
      </section>

      <div className="grid gap-6 lg:grid-cols-3">
        {/* Managers list */}
        <aside className="rounded-2xl border border-slate-800 bg-slate-900/70 p-4 space-y-3 h-fit">
          <h2 className="flex items-center gap-2 text-sm font-extrabold uppercase tracking-wider text-slate-300">
            <Users className="h-4 w-4 text-emerald-400" />
            Técnicos na Sala ({managers.length}/8)
          </h2>
          <div className="space-y-2">
            {managers.map((m) => {
              const club = m.clubId ? room.world.clubs[m.clubId] : undefined;
              return (
                <div
                  key={m.id}
                  className="flex items-center justify-between gap-3 rounded-xl border border-slate-800 bg-slate-950/60 p-3"
                >
                  <div className="min-w-0">
                    <p className="truncate text-sm font-bold text-white">
                      {m.name} {m.isHost && <span className="text-xs text-amber-400">(Criador)</span>}
                    </p>
                    <p className="text-xs text-slate-400">
                      {club
                        ? isEurope
                          ? `${club.name} (${club.leagueName ?? room.world.primaryLeagueName ?? 'Europa'})`
                          : `${club.name} (Série ${club.division})`
                        : 'Escolhendo clube...'}
                    </p>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    {club && (
                      <ClubBadge
                        shortName={club.shortName}
                        primaryColor={club.primaryColor}
                        secondaryColor={club.secondaryColor}
                        size="sm"
                      />
                    )}
                    {viewer?.isHost && !m.isHost && (
                      confirmRemoveId === m.id ? (
                        <div className="flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => {
                              onSend({ type: 'manager:remove', targetManagerId: m.id });
                              setConfirmRemoveId(null);
                            }}
                            className="rounded-lg bg-rose-600 px-2 py-1 text-[11px] font-black text-white hover:bg-rose-500 cursor-pointer"
                          >
                            Confirmar?
                          </button>
                          <button
                            type="button"
                            onClick={() => setConfirmRemoveId(null)}
                            className="rounded-lg bg-slate-800 px-2 py-1 text-[11px] font-bold text-slate-300 hover:bg-slate-700 cursor-pointer"
                          >
                            Cancelar
                          </button>
                        </div>
                      ) : (
                        <button
                          type="button"
                          onClick={() => setConfirmRemoveId(m.id)}
                          className="rounded-lg border border-rose-500/30 bg-rose-500/10 p-1.5 text-rose-300 hover:bg-rose-500/20 cursor-pointer"
                          title={`Excluir ${m.name} da sala`}
                          aria-label={`Excluir ${m.name} da sala`}
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      )
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </aside>

        {/* Club selector */}
        <section className="lg:col-span-2 rounded-2xl border border-slate-800 bg-slate-900/70 p-4 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h2 className="text-base font-extrabold text-white">
              Escolha seu Clube
            </h2>
            <div className="flex gap-1.5" role="tablist" aria-label="Divisões">
              {(isEurope ? (['A'] as const) : (['A', 'B', 'C', 'D'] as const)).map((div) => (
                <button
                  key={div}
                  type="button"
                  role="tab"
                  aria-selected={divisionTab === div}
                  onClick={() => setDivisionTab(div)}
                  className={`min-h-[40px] rounded-xl px-4 py-1.5 text-xs font-black transition cursor-pointer ${
                    divisionTab === div
                      ? 'bg-emerald-500 text-slate-950'
                      : 'bg-slate-800 text-slate-300 hover:bg-slate-700'
                  }`}
                >
                  {isEurope ? (room.world.primaryLeagueName ?? 'Liga Europeia') : `Série ${div}`}
                </button>
              ))}
            </div>
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            {divisionClubs.map((club) => {
              const ownerName = takenClubs.get(club.id);
              const isMine = viewer?.clubId === club.id;
              const takenByOther = Boolean(ownerName) && !isMine;

              return (
                <button
                  key={club.id}
                  type="button"
                  disabled={takenByOther}
                  onClick={() => onSend({ type: 'lobby:select_club', clubId: club.id })}
                  className={`flex items-center justify-between gap-3 rounded-xl border p-3.5 text-left transition cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed ${
                    isMine
                      ? 'border-emerald-400 bg-emerald-950/50 ring-2 ring-emerald-500/40'
                      : 'border-slate-800 bg-slate-950/60 hover:border-slate-600'
                  }`}
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <ClubBadge
                      shortName={club.shortName}
                      primaryColor={club.primaryColor}
                      secondaryColor={club.secondaryColor}
                      size="md"
                    />
                    <div className="min-w-0">
                      <p className="truncate text-sm font-extrabold text-white">
                        {club.name}
                      </p>
                      <p className="text-xs text-slate-400 tabular-nums">
                        {club.state} • Força {club.reputation} • {formatCurrency(club.cash)}
                      </p>
                    </div>
                  </div>
                  <div className="shrink-0 text-right">
                    {isMine && (
                      <span className="rounded-md bg-emerald-500 px-2 py-1 text-[11px] font-black text-slate-950">
                        SEU TIME
                      </span>
                    )}
                    {takenByOther && (
                      <span className="rounded-md bg-slate-800 px-2 py-1 text-[11px] font-bold text-slate-300">
                        {ownerName}
                      </span>
                    )}
                  </div>
                </button>
              );
            })}
          </div>
        </section>
      </div>
    </div>
  );
}
