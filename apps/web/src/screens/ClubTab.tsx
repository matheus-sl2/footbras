import { Building2, Minus, Newspaper, Plus, Ticket, Trash2, Wallet } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import type { ClientMessage, ClientRoomState } from '@footbras/shared';
import { formatCurrency } from '../lib/format';

interface ClubTabProps {
  room: ClientRoomState;
  onSend: (msg: ClientMessage) => void;
}

const TICKET_PRESETS = [
  { label: 'Popular', value: 30 },
  { label: 'Padrão', value: 60 },
  { label: 'Caro', value: 100 },
];

export function ClubTab({ room, onSend }: ClubTabProps) {
  const [confirmRemoveId, setConfirmRemoveId] = useState<string | null>(null);
  const viewer = room.managers[room.viewerManagerId];
  const club = viewer?.clubId ? room.world.clubs[viewer.clubId] : undefined;

  const [localTicketPrice, setLocalTicketPrice] = useState<number>(
    club?.ticketPrice ?? 50,
  );
  const draggingRef = useRef(false);

  useEffect(() => {
    if (club && !draggingRef.current) {
      setLocalTicketPrice(club.ticketPrice);
    }
  }, [club?.ticketPrice]);

  const roundWageBill = useMemo(() => {
    if (!club) return 0;
    const totalMonthly = Object.values(room.world.players)
      .filter((p) => p.clubId === club.id)
      .reduce((acc, p) => acc + p.salary, 0);
    return Math.round(totalMonthly * 0.2);
  }, [club, room.world.players]);

  const commitTicketPrice = (nextVal: number) => {
    const clamped = Math.max(10, Math.min(300, Math.round(nextVal)));
    setLocalTicketPrice(clamped);
    onSend({
      type: 'club:set_ticket_price',
      ticketPrice: clamped,
    });
  };

  return (
    <div className="grid gap-6 lg:grid-cols-3">
      {/* Finances & Stadium */}
      <div className="space-y-4">
        {club && (
          <>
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
                Estádio &amp; Ingressos
              </h2>
              <p className="text-sm font-bold text-white">{club.stadiumName}</p>
              <p className="text-xs text-slate-400 tabular-nums">
                Capacidade: {club.stadiumCapacity.toLocaleString('pt-BR')} torcedores
              </p>

              <div className="space-y-3 pt-1">
                <div className="flex items-center justify-between">
                  <label
                    htmlFor="ticket-price-range"
                    className="inline-flex items-center gap-1.5 text-xs font-bold text-slate-300"
                  >
                    <Ticket className="h-3.5 w-3.5 text-emerald-400" />
                    Preço do ingresso
                  </label>
                  <span className="text-base font-black text-emerald-400 tabular-nums">
                    R$ {localTicketPrice}
                  </span>
                </div>

                {/* Stepper buttons + numeric input */}
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => commitTicketPrice(localTicketPrice - 5)}
                    className="inline-flex min-h-[42px] min-w-[44px] items-center justify-center rounded-xl border border-slate-700 bg-slate-800 text-white hover:bg-slate-700 cursor-pointer"
                    aria-label="Diminuir R$ 5"
                  >
                    <Minus className="h-4 w-4" />
                  </button>
                  <input
                    id="ticket-price-input"
                    type="number"
                    min={10}
                    max={300}
                    step={5}
                    value={localTicketPrice}
                    aria-label="Valor exato do ingresso em reais"
                    onChange={(e) => setLocalTicketPrice(Number(e.target.value))}
                    onBlur={() => commitTicketPrice(localTicketPrice)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') commitTicketPrice(localTicketPrice);
                    }}
                    className="w-full min-h-[42px] rounded-xl border border-slate-700 bg-slate-950 px-3 text-center text-sm font-black text-white tabular-nums focus:border-emerald-500 focus:outline-none"
                  />
                  <button
                    type="button"
                    onClick={() => commitTicketPrice(localTicketPrice + 5)}
                    className="inline-flex min-h-[42px] min-w-[44px] items-center justify-center rounded-xl border border-slate-700 bg-slate-800 text-white hover:bg-slate-700 cursor-pointer"
                    aria-label="Aumentar R$ 5"
                  >
                    <Plus className="h-4 w-4" />
                  </button>
                </div>

                {/* Smooth local range slider (commits on release) */}
                <input
                  id="ticket-price-range"
                  type="range"
                  min={15}
                  max={180}
                  step={5}
                  value={Math.min(180, Math.max(15, localTicketPrice))}
                  onPointerDown={() => {
                    draggingRef.current = true;
                  }}
                  onChange={(e) => {
                    setLocalTicketPrice(Number(e.target.value));
                  }}
                  onPointerUp={(e) => {
                    draggingRef.current = false;
                    commitTicketPrice(Number((e.target as HTMLInputElement).value));
                  }}
                  onTouchEnd={(e) => {
                    draggingRef.current = false;
                    commitTicketPrice(Number((e.target as HTMLInputElement).value));
                  }}
                  onKeyUp={(e) => {
                    commitTicketPrice(Number((e.target as HTMLInputElement).value));
                  }}
                  className="w-full h-3 accent-emerald-500 cursor-pointer"
                />

                {/* Quick presets */}
                <div className="grid grid-cols-3 gap-1.5">
                  {TICKET_PRESETS.map((preset) => (
                    <button
                      key={preset.value}
                      type="button"
                      onClick={() => commitTicketPrice(preset.value)}
                      className={`min-h-[36px] rounded-lg px-2 py-1 text-[11px] font-bold transition cursor-pointer ${
                        localTicketPrice === preset.value
                          ? 'bg-emerald-500 text-slate-950'
                          : 'bg-slate-800 text-slate-300 hover:bg-slate-700'
                      }`}
                    >
                      {preset.label} (R$ {preset.value})
                    </button>
                  ))}
                </div>

                <p className="text-[11px] text-slate-400">
                  Ingressos mais acessíveis aumentam o público no estádio; valores muito altos reduzem a ocupação.
                </p>
              </div>
            </section>
          </>
        )}

        {viewer?.isHost && (
          <section className="rounded-2xl border border-slate-800 bg-slate-900/80 p-4 space-y-3">
            <h3 className="text-xs font-black uppercase tracking-wider text-slate-400">
              Controle de Sala (Criador)
            </h3>
            <p className="text-xs text-slate-400">
              Se algum amigo cair, você pode ativar o modo IA temporário ou removê-lo da sala.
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
            Notícias da Liga &amp; Mercado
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
