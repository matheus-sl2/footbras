import { Building2, Newspaper, Ticket, Trash2, Wallet } from 'lucide-react';
import { useMemo, useState } from 'react';
import type { ClientMessage, ClientRoomState } from '@footbras/shared';
import { formatCurrency } from '../lib/format';

interface ClubTabProps {
  room: ClientRoomState;
  onSend: (msg: ClientMessage) => void;
}

export function ClubTab({ room, onSend }: ClubTabProps) {
  const [confirmRemoveId, setConfirmRemoveId] = useState<string | null>(null);
  const viewer = room.managers[room.viewerManagerId];
  const club = viewer?.clubId ? room.world.clubs[viewer.clubId] : undefined;

  const roundWageBill = useMemo(() => {
    if (!club) return 0;
    const totalMonthly = Object.values(room.world.players)
      .filter((p) => p.clubId === club.id)
      .reduce((acc, p) => acc + p.salary, 0);
    return Math.round(totalMonthly * 0.25);
  }, [club, room.world.players]);

  if (!club) return null;

  return (
    <div className="grid gap-6 lg:grid-cols-3">
      {/* Finances & Stadium */}
      <div className="space-y-4">
        <section className="rounded-2xl border border-slate-800 bg-slate-900/80 p-4 space-y-3">
          <h2 className="flex items-center gap-2 text-sm font-extrabold text-white">
            <Wallet className="h-4 w-4 text-emerald-400" />
            Finanças do Clube
          </h2>
          <dl className="space-y-2 text-xs">
            <div className="flex justify-between">
              <dt className="text-slate-400">Caixa total</dt>
              <dd className="font-bold text-white tabular-nums">{formatCurrency(club.cash)}</dd>
            </div>
            <div className="flex justify-between">
              <dt className="text-slate-400">Reservado em propostas</dt>
              <dd className="font-bold text-amber-300 tabular-nums">{formatCurrency(club.reservedFunds)}</dd>
            </div>
            <div className="flex justify-between">
              <dt className="text-slate-400">Folha salarial (por rodada)</dt>
              <dd className="font-bold text-rose-300 tabular-nums">{formatCurrency(roundWageBill)}</dd>
            </div>
            <div className="flex justify-between">
              <dt className="text-slate-400">Última bilheteria</dt>
              <dd className="font-bold text-emerald-300 tabular-nums">{formatCurrency(club.lastTicketRevenue)}</dd>
            </div>
          </dl>
        </section>

        <section className="rounded-2xl border border-slate-800 bg-slate-900/80 p-4 space-y-3">
          <h2 className="flex items-center gap-2 text-sm font-extrabold text-white">
            <Building2 className="h-4 w-4 text-sky-400" />
            Estádio & Ingressos
          </h2>
          <p className="text-sm font-bold text-white">{club.stadiumName}</p>
          <p className="text-xs text-slate-400 tabular-nums">
            Capacidade: {club.stadiumCapacity.toLocaleString('pt-BR')} torcedores
          </p>

          <div>
            <label
              htmlFor="ticket-price"
              className="flex items-center justify-between text-xs font-bold text-slate-300 mb-1"
            >
              <span className="inline-flex items-center gap-1">
                <Ticket className="h-3.5 w-3.5" /> Preço do ingresso
              </span>
              <span className="text-emerald-400 tabular-nums">R$ {club.ticketPrice}</span>
            </label>
            <input
              id="ticket-price"
              type="range"
              min={15}
              max={150}
              step={5}
              value={club.ticketPrice}
              onChange={(e) =>
                onSend({
                  type: 'club:set_ticket_price',
                  ticketPrice: Number(e.target.value),
                })
              }
              className="w-full accent-emerald-500 cursor-pointer"
            />
          </div>
        </section>

        {viewer?.isHost && (
          <section className="rounded-2xl border border-slate-800 bg-slate-900/80 p-4 space-y-3">
            <h3 className="text-xs font-black uppercase tracking-wider text-slate-400">
              Controle de Sala (Criador)
            </h3>
            <p className="text-xs text-slate-400">
              Se algum amigo cair, você pode ativar o modo IA temporário para não travar a rodada.
            </p>
            <div className="space-y-2">
              {Object.values(room.managers).filter((m) => !m.isHost).length === 0 ? (
                <p className="text-xs text-slate-500">Nenhum outro técnico na sala.</p>
              ) : (
                Object.values(room.managers)
                  .filter((m) => !m.isHost)
                  .map((m) => (
                    <div
                      key={m.id}
                      className="flex items-center justify-between gap-2 text-xs"
                    >
                      <span className="font-bold text-white truncate">{m.name}</span>
                      <div className="flex items-center gap-1.5 shrink-0">
                        <button
                          type="button"
                          onClick={() =>
                            onSend({
                              type: 'manager:set_ai_takeover',
                              targetManagerId: m.id,
                              enabled: !m.aiTakeover,
                            })
                          }
                          className={`rounded-lg px-2.5 py-1 font-bold cursor-pointer ${
                            m.aiTakeover
                              ? 'bg-amber-500 text-slate-950'
                              : 'bg-slate-800 text-slate-300 hover:bg-slate-700'
                          }`}
                        >
                          {m.aiTakeover ? 'Modo IA Ativo' : 'Passar p/ IA'}
                        </button>
                        {confirmRemoveId === m.id ? (
                          <>
                            <button
                              type="button"
                              onClick={() => {
                                onSend({ type: 'manager:remove', targetManagerId: m.id });
                                setConfirmRemoveId(null);
                              }}
                              className="rounded-lg bg-rose-600 px-2 py-1 font-black text-white hover:bg-rose-500 cursor-pointer"
                            >
                              Confirmar?
                            </button>
                            <button
                              type="button"
                              onClick={() => setConfirmRemoveId(null)}
                              className="rounded-lg bg-slate-800 px-2 py-1 font-bold text-slate-300 hover:bg-slate-700 cursor-pointer"
                            >
                              Cancelar
                            </button>
                          </>
                        ) : (
                          <button
                            type="button"
                            onClick={() => setConfirmRemoveId(m.id)}
                            className="inline-flex items-center gap-1 rounded-lg border border-rose-500/40 bg-rose-500/15 px-2 py-1 font-bold text-rose-200 hover:bg-rose-500/25 cursor-pointer"
                            title={`Excluir ${m.name} da sala`}
                          >
                            <Trash2 className="h-3 w-3" />
                            Excluir
                          </button>
                        )}
                      </div>
                    </div>
                  ))
              )}
            </div>
          </section>
        )}
      </div>

      {/* News & History */}
      <div className="lg:col-span-2 space-y-4">
        <section className="rounded-2xl border border-slate-800 bg-slate-900/70 p-4 space-y-3">
          <h2 className="flex items-center gap-2 text-sm font-extrabold text-white">
            <Newspaper className="h-4 w-4 text-amber-400" />
            Notícias da Liga & Mercado
          </h2>
          <div className="space-y-2 max-h-[460px] overflow-y-auto pr-1">
            {room.world.news.map((item) => (
              <article
                key={item.id}
                className="rounded-xl border border-slate-800 bg-slate-950/60 p-3 space-y-1"
              >
                <div className="flex items-center justify-between gap-2">
                  <h3 className="text-xs font-extrabold text-white">{item.title}</h3>
                  <span className="text-[10px] font-mono text-slate-400 shrink-0">
                    {item.seasonYear} • R{item.round}
                  </span>
                </div>
                <p className="text-xs text-slate-300">{item.body}</p>
              </article>
            ))}
          </div>
        </section>

        {room.world.championsHistory.length > 0 && (
          <section className="rounded-2xl border border-slate-800 bg-slate-900/70 p-4 space-y-3">
            <h2 className="text-sm font-extrabold text-white">Galeria de Campeões</h2>
            <div className="space-y-2">
              {room.world.championsHistory.map((rec) => (
                <div
                  key={rec.seasonYear}
                  className="rounded-xl border border-slate-800 bg-slate-950/60 p-3 text-xs grid sm:grid-cols-4 gap-2"
                >
                  <div className="font-black text-emerald-400">Temp. {rec.seasonYear}</div>
                  <div>Série A: <strong>{rec.serieA}</strong></div>
                  <div>Série B: <strong>{rec.serieB}</strong></div>
                  <div>Copa do Brasil: <strong>{rec.copaDoBrasil}</strong></div>
                  {rec.libertadores && (
                    <div>Libertadores: <strong className="text-amber-300">{rec.libertadores}</strong></div>
                  )}
                  {rec.sulAmericana && (
                    <div>Sul-Americana: <strong>{rec.sulAmericana}</strong></div>
                  )}
                  {rec.copaAmerica && (
                    <div>Copa América: <strong className="text-emerald-300">{rec.copaAmerica}</strong></div>
                  )}
                </div>
              ))}
            </div>
          </section>
        )}
      </div>
    </div>
  );
}
