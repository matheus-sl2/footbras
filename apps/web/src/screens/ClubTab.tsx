import {
  Award,
  Building2,
  GraduationCap,
  Hammer,
  Minus,
  Newspaper,
  Plus,
  Search,
  Sparkles,
  Ticket,
  Trash2,
  TrendingUp,
  UserPlus,
  Wallet,
} from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import {
  estimateHomeAttendance,
  getStadiumExpansionQuote,
  getStadiumLevelQuote,
  getYouthAcademyUpgradeQuote,
  getYouthScoutCost,
  MAX_STADIUM_CAPACITY,
  MAX_STADIUM_LEVEL,
  MAX_YOUTH_LEVEL,
  MAX_YOUTH_SCOUTS_PER_SEASON,
  MAX_YOUTH_SQUAD,
  STADIUM_LEVEL_INFO,
  YOUTH_LEVEL_INFO,
  YOUTH_SCOUT_COOLDOWN,
} from '@footbras/engine';
import type { ClientMessage, ClientRoomState, SponsorTier } from '@footbras/shared';
import {
  formatCurrency,
  POSITION_BADGE_CLASSES,
  TRAIT_LABELS,
} from '../lib/format';

interface ClubTabProps {
  room: ClientRoomState;
  onSend: (msg: ClientMessage) => void;
}

type ClubSection = 'STADIUM' | 'SPONSORS' | 'YOUTH' | 'NEWS';

const TICKET_PRESETS = [
  { label: 'Popular', value: 30 },
  { label: 'Padrão', value: 60 },
  { label: 'Caro', value: 100 },
];

const TIER_BADGES: Record<SponsorTier, string> = {
  REGIONAL: 'bg-slate-700/70 text-slate-200 border-slate-600',
  NACIONAL: 'bg-sky-500/20 text-sky-200 border-sky-400/40',
  MASTER: 'bg-amber-500/20 text-amber-200 border-amber-400/40',
  INTERNACIONAL: 'bg-emerald-500/20 text-emerald-200 border-emerald-400/40',
};

export function ClubTab({ room, onSend }: ClubTabProps) {
  const [section, setSection] = useState<ClubSection>('STADIUM');
  const [confirmRemoveId, setConfirmRemoveId] = useState<string | null>(null);
  const [confirmCancelSponsor, setConfirmCancelSponsor] = useState(false);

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
    let totalMonthly = 0;
    for (const p of Object.values(room.world.players)) {
      if (p.clubId === club.id) {
        if (p.loan) {
          totalMonthly += p.salary * (p.loan.wageSharePct / 100);
        } else {
          totalMonthly += p.salary;
        }
      } else if (p.loan?.parentClubId === club.id) {
        totalMonthly += p.salary * ((100 - p.loan.wageSharePct) / 100);
      }
    }
    return Math.round(totalMonthly * 0.2);
  }, [club, room.world.players]);

  const availableCash = club ? Math.max(0, club.cash - club.reservedFunds) : 0;

  const attendancePreview = useMemo(() => {
    if (!club) return null;
    return estimateHomeAttendance(club, localTicketPrice);
  }, [club, localTicketPrice]);

  const commitTicketPrice = (nextVal: number) => {
    const clamped = Math.max(10, Math.min(300, Math.round(nextVal)));
    setLocalTicketPrice(clamped);
    onSend({
      type: 'club:set_ticket_price',
      ticketPrice: clamped,
    });
  };

  const stadiumLevel = club?.stadiumLevel ?? 1;
  const stadiumLvlInfo = STADIUM_LEVEL_INFO[stadiumLevel] ?? STADIUM_LEVEL_INFO[1]!;
  const stadiumLvlQuote = getStadiumLevelQuote(stadiumLevel);

  const youthLevel = club?.youthAcademyLevel ?? 1;
  const youthLvlInfo = YOUTH_LEVEL_INFO[youthLevel] ?? YOUTH_LEVEL_INFO[1]!;
  const youthLvlQuote = getYouthAcademyUpgradeQuote(youthLevel);
  const youthScoutCost = getYouthScoutCost(youthLevel);
  const youthSquad = club?.youthSquad ?? [];
  const youthScoutsUsed = club?.youthScoutsUsedSeason ?? 0;
  const youthScoutLimitReached = youthScoutsUsed >= MAX_YOUTH_SCOUTS_PER_SEASON;
  const lastScout = club?.lastYouthScoutRound ?? -99;
  const scoutCooldownRemaining =
    room.world.currentRound - lastScout >= 0 &&
    room.world.currentRound - lastScout < YOUTH_SCOUT_COOLDOWN
      ? YOUTH_SCOUT_COOLDOWN - (room.world.currentRound - lastScout)
      : 0;

  const hasSponsorAlerts = Boolean(club && !club.sponsor && (club.availableSponsors?.length ?? 0) > 0);

  return (
    <div className="space-y-5">
      {/* Sub-navigation */}
      <div className="flex flex-wrap gap-2">
        <SubTabButton
          active={section === 'STADIUM'}
          onClick={() => setSection('STADIUM')}
          icon={<Building2 className="h-4 w-4" />}
          label="Estádio & Finanças"
        />
        <SubTabButton
          active={section === 'SPONSORS'}
          onClick={() => setSection('SPONSORS')}
          icon={<Award className="h-4 w-4" />}
          label="Patrocinadores"
          badge={hasSponsorAlerts ? club?.availableSponsors?.length : undefined}
        />
        <SubTabButton
          active={section === 'YOUTH'}
          onClick={() => setSection('YOUTH')}
          icon={<GraduationCap className="h-4 w-4" />}
          label={`Categorias de Base (${youthSquad.length})`}
        />
        <SubTabButton
          active={section === 'NEWS'}
          onClick={() => setSection('NEWS')}
          icon={<Newspaper className="h-4 w-4" />}
          label="Notícias & Galeria"
        />
      </div>

      {/* SECTION 1: STADIUM & FINANCES */}
      {section === 'STADIUM' && (
        <div className="grid gap-6 lg:grid-cols-3">
          {/* Finances + Host Control */}
          <div className="space-y-4">
            {club && (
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
                    <dt className="text-slate-400">Caixa livre</dt>
                    <dd className="font-bold text-emerald-400 tabular-nums">{formatCurrency(availableCash)}</dd>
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
                  <div className="flex justify-between">
                    <dt className="text-slate-400">Último patrocínio</dt>
                    <dd className="font-bold text-sky-300 tabular-nums">
                      {formatCurrency(club.lastSponsorRevenue ?? 0)}
                    </dd>
                  </div>
                </dl>
              </section>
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

          {/* Stadium Details, Dynamic Ticket Price & Upgrades */}
          {club ? (
            <div className="lg:col-span-2 space-y-4">
              <section className="rounded-2xl border border-slate-800 bg-slate-900/80 p-5 space-y-4">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <h2 className="flex items-center gap-2 text-base font-black text-white">
                      <Building2 className="h-5 w-5 text-sky-400" />
                      {club.stadiumName}
                    </h2>
                    <p className="text-xs text-slate-400 mt-0.5 tabular-nums">
                      Capacidade: <strong className="text-white">{club.stadiumCapacity.toLocaleString('pt-BR')}</strong> / {MAX_STADIUM_CAPACITY.toLocaleString('pt-BR')} lugares •{' '}
                      Nível <strong className="text-sky-300">{stadiumLevel}/{MAX_STADIUM_LEVEL}</strong> ({stadiumLvlInfo.name})
                    </p>
                  </div>
                  <div className="rounded-xl border border-sky-500/30 bg-sky-950/30 px-3 py-1.5 text-right">
                    <p className="text-[10px] font-bold uppercase text-sky-300">Bônus de Estrutura</p>
                    <p className="text-xs font-extrabold text-white">
                      +{Math.round(stadiumLvlInfo.occupancyBonus * 100)}% ocupação • +R$ {stadiumLvlInfo.idealPriceBonus} teto ideal
                    </p>
                  </div>
                </div>

                {/* Active upgrade banner */}
                {club.stadiumUpgrade && (
                  <div className="rounded-xl border border-amber-400/40 bg-amber-950/30 p-3.5 space-y-2">
                    <div className="flex items-center justify-between gap-2 text-xs">
                      <span className="inline-flex items-center gap-1.5 font-extrabold text-amber-200">
                        <Hammer className="h-4 w-4 text-amber-400" />
                        Obra em andamento: {club.stadiumUpgrade.description}
                      </span>
                      <span className="font-mono font-bold text-amber-300">
                        Faltam {club.stadiumUpgrade.roundsRemaining} rodada(s)
                      </span>
                    </div>
                    <div className="h-2 w-full rounded-full bg-slate-900 overflow-hidden">
                      <div
                        className="h-full bg-amber-400 transition-all"
                        style={{
                          width: `${Math.max(
                            10,
                            Math.round(
                              ((club.stadiumUpgrade.totalRounds - club.stadiumUpgrade.roundsRemaining) /
                                Math.max(1, club.stadiumUpgrade.totalRounds)) *
                                100,
                            ),
                          )}%`,
                        }}
                      />
                    </div>
                  </div>
                )}

                {/* Ticket Pricing with live revenue estimate */}
                <div className="rounded-xl border border-slate-800 bg-slate-950/60 p-4 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <label
                      htmlFor="ticket-price-range"
                      className="inline-flex items-center gap-1.5 text-xs font-bold text-slate-300"
                    >
                      <Ticket className="h-3.5 w-3.5 text-emerald-400" />
                      Preço do Ingresso (Projeção Dinâmica)
                    </label>
                    <span className="text-base font-black text-emerald-400 tabular-nums">
                      R$ {localTicketPrice}
                    </span>
                  </div>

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

                  {attendancePreview && (
                    <div className="grid grid-cols-3 gap-2 pt-1 text-center">
                      <div className="rounded-lg bg-slate-900 px-2 py-2">
                        <p className="text-[10px] text-slate-400">Ocupação Est.</p>
                        <p className="text-sm font-black text-white tabular-nums">
                          {attendancePreview.occupancyPct}%
                        </p>
                      </div>
                      <div className="rounded-lg bg-slate-900 px-2 py-2">
                        <p className="text-[10px] text-slate-400">Público Est.</p>
                        <p className="text-sm font-black text-sky-300 tabular-nums">
                          {attendancePreview.attendance.toLocaleString('pt-BR')}
                        </p>
                      </div>
                      <div className="rounded-lg bg-slate-900 px-2 py-2">
                        <p className="text-[10px] text-slate-400">Renda Est./Jogo</p>
                        <p className="text-sm font-black text-emerald-400 tabular-nums">
                          {formatCurrency(attendancePreview.revenue)}
                        </p>
                      </div>
                    </div>
                  )}
                </div>

                {/* Stadium Expansions & Structural Reform */}
                <div className="grid gap-4 md:grid-cols-2">
                  <div className="rounded-xl border border-slate-800 bg-slate-950/60 p-4 space-y-2.5">
                    <h3 className="flex items-center gap-1.5 text-xs font-black uppercase tracking-wider text-sky-300">
                      <Hammer className="h-3.5 w-3.5" />
                      Ampliar Arquibancadas
                    </h3>
                    <div className="space-y-2">
                      {[5_000, 10_000, 20_000].map((seats) => {
                        const q = getStadiumExpansionQuote(club.stadiumCapacity, seats);
                        const disabled =
                          !q.valid || Boolean(club.stadiumUpgrade) || availableCash < q.cost;
                        return (
                          <div
                            key={seats}
                            className="flex items-center justify-between gap-2 rounded-lg border border-slate-800 bg-slate-900/70 px-3 py-2 text-xs"
                          >
                            <div>
                              <p className="font-bold text-white">
                                +{seats.toLocaleString('pt-BR')} lugares
                              </p>
                              <p className="text-[11px] text-slate-400 tabular-nums">
                                {q.valid
                                  ? `${formatCurrency(q.cost)} • ${q.rounds} rodadas`
                                  : 'Capacidade máxima'}
                              </p>
                            </div>
                            <button
                              type="button"
                              disabled={disabled}
                              onClick={() =>
                                onSend({
                                  type: 'club:upgrade_stadium',
                                  upgradeType: 'CAPACITY',
                                  seatsToAdd: seats,
                                })
                              }
                              className="rounded-lg bg-sky-500 px-3 py-1.5 text-[11px] font-black text-slate-950 hover:bg-sky-400 disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer"
                            >
                              Construir
                            </button>
                          </div>
                        );
                      })}
                    </div>
                  </div>

                  <div className="rounded-xl border border-slate-800 bg-slate-950/60 p-4 flex flex-col justify-between space-y-3">
                    <div className="space-y-2">
                      <h3 className="flex items-center gap-1.5 text-xs font-black uppercase tracking-wider text-emerald-300">
                        <TrendingUp className="h-3.5 w-3.5" />
                        Modernização Estrutural
                      </h3>
                      <p className="text-xs text-slate-300">
                        Nível atual: <strong>{stadiumLevel}/{MAX_STADIUM_LEVEL}</strong> — {stadiumLvlInfo.name}
                      </p>
                      {stadiumLvlQuote.valid ? (
                        <div className="rounded-lg border border-emerald-500/30 bg-emerald-950/20 p-3 text-xs space-y-1">
                          <p className="font-extrabold text-emerald-200">
                            Próximo: Nível {stadiumLvlQuote.nextLevel} — {stadiumLvlQuote.label}
                          </p>
                          <p className="text-slate-300 tabular-nums">
                            Investimento: <strong>{formatCurrency(stadiumLvlQuote.cost)}</strong> • Duração: {stadiumLvlQuote.rounds} rodadas
                          </p>
                          <p className="text-[11px] text-slate-400">
                            Aumenta a ocupação base da torcida e permite cobrar ingressos mais altos sem esvaziar o estádio.
                          </p>
                        </div>
                      ) : (
                        <p className="text-xs font-bold text-emerald-400">
                          Estádio no nível máximo (Arena Padrão FIFA)!
                        </p>
                      )}
                    </div>

                    {stadiumLvlQuote.valid && (
                      <button
                        type="button"
                        disabled={Boolean(club.stadiumUpgrade) || availableCash < stadiumLvlQuote.cost}
                        onClick={() =>
                          onSend({
                            type: 'club:upgrade_stadium',
                            upgradeType: 'LEVEL',
                          })
                        }
                        className="w-full min-h-[42px] rounded-xl bg-emerald-500 px-4 py-2 text-xs font-black text-slate-950 hover:bg-emerald-400 disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer"
                      >
                        Iniciar Reforma ({formatCurrency(stadiumLvlQuote.cost)})
                      </button>
                    )}
                  </div>
                </div>
              </section>
            </div>
          ) : (
            <div className="lg:col-span-2 rounded-2xl border border-amber-500/40 bg-amber-950/20 p-6 text-center text-sm text-amber-200">
              Você está sem clube no momento. Assuma uma proposta na aba Carreira &amp; Seleção.
            </div>
          )}
        </div>
      )}

      {/* SECTION 2: SPONSORS */}
      {section === 'SPONSORS' && (
        <div className="space-y-4">
          {!club ? (
            <div className="rounded-2xl border border-amber-500/40 bg-amber-950/20 p-6 text-center text-sm text-amber-200">
              Assuma um clube para negociar contratos de patrocínio.
            </div>
          ) : club.sponsor ? (
            <section className="rounded-2xl border border-emerald-500/40 bg-slate-900/80 p-5 space-y-4">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <span
                    className={`inline-block rounded-full border px-2.5 py-0.5 text-[10px] font-black uppercase ${TIER_BADGES[club.sponsor.tier]}`}
                  >
                    Patrocínio {club.sponsor.tier}
                  </span>
                  <h2 className="mt-1.5 text-xl font-black text-white">{club.sponsor.name}</h2>
                  <p className="text-xs text-slate-400">
                    Restam <strong className="text-emerald-300">{club.sponsor.roundsRemaining}</strong> de{' '}
                    {club.sponsor.totalRounds} rodadas de contrato.
                  </p>
                </div>

                {confirmCancelSponsor ? (
                  <div className="flex items-center gap-2">
                    <span className="text-xs text-rose-300 font-bold">
                      Multa: {formatCurrency(club.sponsor.perRoundRevenue * 2)}
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        onSend({ type: 'club:cancel_sponsor' });
                        setConfirmCancelSponsor(false);
                      }}
                      className="rounded-lg bg-rose-600 px-3 py-1.5 text-xs font-black text-white hover:bg-rose-500 cursor-pointer"
                    >
                      Confirmar Rescisão
                    </button>
                    <button
                      type="button"
                      onClick={() => setConfirmCancelSponsor(false)}
                      className="rounded-lg bg-slate-800 px-3 py-1.5 text-xs font-bold text-slate-300 hover:bg-slate-700 cursor-pointer"
                    >
                      Voltar
                    </button>
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={() => setConfirmCancelSponsor(true)}
                    className="rounded-xl border border-rose-500/40 bg-rose-500/10 px-3 py-2 text-xs font-bold text-rose-200 hover:bg-rose-500/20 cursor-pointer"
                  >
                    Rescindir Contrato
                  </button>
                )}
              </div>

              <div className="grid gap-3 sm:grid-cols-3">
                <div className="rounded-xl border border-slate-800 bg-slate-950/70 p-3">
                  <p className="text-[11px] text-slate-400">Receita Fixa / Rodada</p>
                  <p className="text-lg font-black text-emerald-400 tabular-nums">
                    {formatCurrency(club.sponsor.perRoundRevenue)}
                  </p>
                </div>
                <div className="rounded-xl border border-slate-800 bg-slate-950/70 p-3">
                  <p className="text-[11px] text-slate-400">Bônus por Vitória</p>
                  <p className="text-lg font-black text-sky-300 tabular-nums">
                    +{formatCurrency(club.sponsor.winBonus)}
                  </p>
                </div>
                <div className="rounded-xl border border-slate-800 bg-slate-950/70 p-3">
                  <p className="text-[11px] text-slate-400">Luvas Recebidas</p>
                  <p className="text-lg font-black text-amber-300 tabular-nums">
                    {formatCurrency(club.sponsor.signingBonus)}
                  </p>
                </div>
              </div>

              <div className="space-y-1">
                <div className="flex justify-between text-[11px] text-slate-400">
                  <span>Progresso do vínculo</span>
                  <span>
                    {club.sponsor.totalRounds - club.sponsor.roundsRemaining}/{club.sponsor.totalRounds} rodadas
                  </span>
                </div>
                <div className="h-2.5 w-full rounded-full bg-slate-800 overflow-hidden">
                  <div
                    className="h-full bg-emerald-500"
                    style={{
                      width: `${Math.round(
                        ((club.sponsor.totalRounds - club.sponsor.roundsRemaining) /
                          Math.max(1, club.sponsor.totalRounds)) *
                          100,
                      )}%`,
                    }}
                  />
                </div>
              </div>
            </section>
          ) : (
            <section className="space-y-3">
              <div className="rounded-2xl border border-amber-500/30 bg-amber-950/20 px-4 py-3 text-xs text-amber-200">
                <strong>Seu clube está sem patrocinador master!</strong> Escolha uma das propostas abaixo para receber as luvas imediatamente e faturar a cada rodada.
              </div>
              <div className="grid gap-4 md:grid-cols-2">
                {(club.availableSponsors ?? []).map((offer) => (
                  <div
                    key={offer.id}
                    className="rounded-2xl border border-slate-800 bg-slate-900/80 p-4 flex flex-col justify-between gap-4"
                  >
                    <div className="space-y-2">
                      <div className="flex items-center justify-between gap-2">
                        <h3 className="text-base font-black text-white">{offer.name}</h3>
                        <span
                          className={`rounded-full border px-2 py-0.5 text-[10px] font-black uppercase ${TIER_BADGES[offer.tier]}`}
                        >
                          {offer.tier}
                        </span>
                      </div>
                      <dl className="space-y-1.5 text-xs">
                        <div className="flex justify-between">
                          <dt className="text-slate-400">Luvas imediatas</dt>
                          <dd className="font-black text-amber-300 tabular-nums">
                            {formatCurrency(offer.signingBonus)}
                          </dd>
                        </div>
                        <div className="flex justify-between">
                          <dt className="text-slate-400">Fixo por rodada</dt>
                          <dd className="font-black text-emerald-400 tabular-nums">
                            {formatCurrency(offer.perRoundRevenue)}
                          </dd>
                        </div>
                        <div className="flex justify-between">
                          <dt className="text-slate-400">Bônus por vitória</dt>
                          <dd className="font-bold text-sky-300 tabular-nums">
                            +{formatCurrency(offer.winBonus)}
                          </dd>
                        </div>
                        <div className="flex justify-between">
                          <dt className="text-slate-400">Duração</dt>
                          <dd className="font-bold text-white">{offer.durationRounds} rodadas</dd>
                        </div>
                      </dl>
                    </div>
                    <button
                      type="button"
                      onClick={() =>
                        onSend({ type: 'club:sign_sponsor', sponsorOfferId: offer.id })
                      }
                      className="w-full min-h-[42px] rounded-xl bg-emerald-500 px-4 py-2 text-xs font-black text-slate-950 hover:bg-emerald-400 cursor-pointer"
                    >
                      Assinar Contrato (+{formatCurrency(offer.signingBonus)} agora)
                    </button>
                  </div>
                ))}
              </div>
            </section>
          )}
        </div>
      )}

      {/* SECTION 3: YOUTH ACADEMY */}
      {section === 'YOUTH' && (
        <div className="space-y-4">
          {!club ? (
            <div className="rounded-2xl border border-amber-500/40 bg-amber-950/20 p-6 text-center text-sm text-amber-200">
              Assuma um clube para gerenciar as categorias de base.
            </div>
          ) : (
            <>
              <section className="grid gap-4 md:grid-cols-3">
                <div className="rounded-2xl border border-slate-800 bg-slate-900/80 p-4 space-y-1.5">
                  <p className="text-xs font-bold uppercase text-cyan-300">Estrutura da Base</p>
                  <p className="text-lg font-black text-white">
                    Nível {youthLevel}/{MAX_YOUTH_LEVEL} — {youthLvlInfo.name}
                  </p>
                  <p className="text-xs text-slate-400">
                    Jovens no CT: <strong className="text-white">{youthSquad.length}/{MAX_YOUTH_SQUAD}</strong> • Caixa livre: {formatCurrency(availableCash)}
                  </p>
                </div>

                <div className="rounded-2xl border border-slate-800 bg-slate-900/80 p-4 flex flex-col justify-between gap-2">
                  <div>
                    <p className="text-xs font-bold text-white flex items-center gap-1.5">
                      <Sparkles className="h-3.5 w-3.5 text-amber-400" />
                      Evoluir Centro de Formação
                    </p>
                    <p className="text-[11px] text-slate-400 mt-0.5">
                      {youthLvlQuote.valid
                        ? `Nível ${youthLvlQuote.nextLevel} (${youthLvlQuote.label}) revela garotos mais fortes e acelera a evolução anual.`
                        : 'Sua base já atingiu o nível mundial máximo!'}
                    </p>
                  </div>
                  {youthLvlQuote.valid && (
                    <button
                      type="button"
                      disabled={availableCash < youthLvlQuote.cost}
                      onClick={() => onSend({ type: 'club:upgrade_youth_academy' })}
                      className="min-h-[38px] rounded-xl bg-amber-400 px-3 py-1.5 text-xs font-black text-slate-950 hover:bg-amber-300 disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer"
                    >
                      Evoluir ({formatCurrency(youthLvlQuote.cost)})
                    </button>
                  )}
                </div>

                <div className="rounded-2xl border border-slate-800 bg-slate-900/80 p-4 flex flex-col justify-between gap-2">
                  <div>
                    <p className="text-xs font-bold text-white flex items-center gap-1.5">
                      <Search className="h-3.5 w-3.5 text-cyan-400" />
                      Peneira / Olheiros
                    </p>
                    <p className="text-[11px] text-slate-400 mt-0.5">
                      Busca até 2 novas promessas (15–18 anos) para o seu Sub-20. Limite de{' '}
                      <strong className="text-cyan-300">
                        {youthScoutsUsed}/{MAX_YOUTH_SCOUTS_PER_SEASON}
                      </strong>{' '}
                      por temporada (cooldown {YOUTH_SCOUT_COOLDOWN} rodadas).
                    </p>
                  </div>
                  <button
                    type="button"
                    disabled={
                      youthScoutLimitReached ||
                      youthSquad.length >= MAX_YOUTH_SQUAD ||
                      scoutCooldownRemaining > 0 ||
                      availableCash < youthScoutCost
                    }
                    onClick={() => onSend({ type: 'club:scout_youth' })}
                    className="min-h-[38px] rounded-xl bg-cyan-400 px-3 py-1.5 text-xs font-black text-slate-950 hover:bg-cyan-300 disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer"
                  >
                    {youthScoutLimitReached
                      ? `Limite anual atingido (${MAX_YOUTH_SCOUTS_PER_SEASON}/${MAX_YOUTH_SCOUTS_PER_SEASON})`
                      : scoutCooldownRemaining > 0
                        ? `Disponível em ${scoutCooldownRemaining} rodada(s)`
                        : youthSquad.length >= MAX_YOUTH_SQUAD
                          ? 'Base Lotada (8/8)'
                          : `Fazer Peneira (${formatCurrency(youthScoutCost)})`}
                  </button>
                </div>
              </section>

              <section className="rounded-2xl border border-slate-800 bg-slate-900/80 overflow-hidden">
                <div className="border-b border-slate-800 px-4 py-3 flex items-center justify-between">
                  <h3 className="text-sm font-extrabold text-white">
                    Elenco Sub-20 / Promessas da Base
                  </h3>
                  <span className="text-[11px] text-slate-400">
                    Jovens evoluem automaticamente na virada de cada temporada até atingirem seu potencial.
                  </span>
                </div>
                {youthSquad.length === 0 ? (
                  <p className="p-6 text-center text-xs text-slate-400">
                    Nenhum jovem na base. Clique em <strong>Fazer Peneira</strong> para descobrir novos talentos!
                  </p>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full text-left border-collapse">
                      <thead className="bg-slate-950/90 text-[11px] uppercase tracking-wider text-slate-400">
                        <tr>
                          <th className="py-2.5 px-3">Pos</th>
                          <th className="py-2.5 px-3">Jovem</th>
                          <th className="py-2.5 px-2 text-right">Idade</th>
                          <th className="py-2.5 px-2 text-right">Força</th>
                          <th className="py-2.5 px-2 text-right">Potencial</th>
                          <th className="py-2.5 px-3 text-right">Salário</th>
                          <th className="py-2.5 px-3 text-right">Ações</th>
                        </tr>
                      </thead>
                      <tbody>
                        {youthSquad.map((p) => (
                          <tr
                            key={p.id}
                            className="border-b border-slate-800/70 hover:bg-slate-800/40"
                          >
                            <td className="py-2.5 px-3">
                              <span
                                className={`inline-block rounded border px-1.5 py-0.5 text-[10px] font-black ${POSITION_BADGE_CLASSES[p.position]}`}
                              >
                                {p.position}
                              </span>
                            </td>
                            <td className="py-2.5 px-3">
                              <div className="font-bold text-sm text-white flex items-center gap-1.5">
                                {p.name}
                                {p.potential >= 84 && (
                                  <span className="rounded bg-amber-400/20 px-1.5 py-0.5 text-[10px] font-black text-amber-300">
                                    Joia
                                  </span>
                                )}
                              </div>
                              <div className="text-[11px] text-slate-400">
                                {p.traits.map((t) => TRAIT_LABELS[t]).join(' • ')}
                              </div>
                            </td>
                            <td className="py-2.5 px-2 text-right text-xs text-slate-300 tabular-nums">
                              {p.age}a
                            </td>
                            <td className="py-2.5 px-2 text-right font-black text-emerald-400 tabular-nums">
                              {p.strength}
                            </td>
                            <td className="py-2.5 px-2 text-right font-black text-cyan-300 tabular-nums">
                              {p.potential}
                            </td>
                            <td className="py-2.5 px-3 text-right text-xs text-slate-300 tabular-nums">
                              {formatCurrency(p.salary)}
                            </td>
                            <td className="py-2.5 px-3 text-right">
                              <div className="inline-flex items-center gap-1.5">
                                <button
                                  type="button"
                                  onClick={() =>
                                    onSend({ type: 'club:promote_youth', prospectId: p.id })
                                  }
                                  className="inline-flex items-center gap-1 rounded-lg bg-emerald-500 px-2.5 py-1.5 text-[11px] font-black text-slate-950 hover:bg-emerald-400 cursor-pointer"
                                >
                                  <UserPlus className="h-3.5 w-3.5" /> Promover
                                </button>
                                <button
                                  type="button"
                                  onClick={() =>
                                    onSend({ type: 'club:release_youth', prospectId: p.id })
                                  }
                                  className="rounded-lg border border-slate-700 bg-slate-800 px-2 py-1.5 text-[11px] font-bold text-slate-300 hover:bg-rose-500/20 hover:text-rose-200 cursor-pointer"
                                >
                                  Dispensar
                                </button>
                              </div>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </section>
            </>
          )}
        </div>
      )}

      {/* SECTION 4: NEWS & CHAMPIONS GALLERY */}
      {section === 'NEWS' && (
        <div className="space-y-4">
          <section className="rounded-2xl border border-slate-800 bg-slate-900/70 p-4 space-y-3">
            <h2 className="flex items-center gap-2 text-sm font-extrabold text-white">
              <Newspaper className="h-4 w-4 text-amber-400" />
              Notícias da Liga &amp; Mercado
            </h2>
            <div className="space-y-2 max-h-[520px] overflow-y-auto pr-1">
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
                    <div>
                      {room.world.worldMode === 'EUROPE'
                        ? `${room.world.primaryLeagueName ?? 'Liga'}:`
                        : 'Série A:'}{' '}
                      <strong>{rec.serieA}</strong>
                    </div>
                    {room.world.worldMode !== 'EUROPE' && (
                      <div>Série B: <strong>{rec.serieB}</strong></div>
                    )}
                    <div>Copa: <strong>{rec.copaDoBrasil}</strong></div>
                    {rec.championsLeague && (
                      <div>Champions League: <strong className="text-sky-300">{rec.championsLeague}</strong></div>
                    )}
                    {rec.europaLeague && (
                      <div>Europa League: <strong className="text-indigo-300">{rec.europaLeague}</strong></div>
                    )}
                    {rec.libertadores && (
                      <div>Libertadores: <strong className="text-amber-300">{rec.libertadores}</strong></div>
                    )}
                    {rec.sulAmericana && (
                      <div>Sul-Americana: <strong>{rec.sulAmericana}</strong></div>
                    )}
                    {rec.copaAmerica && (
                      <div>Copa América: <strong className="text-emerald-300">{rec.copaAmerica}</strong></div>
                    )}
                    {rec.awards?.goldenBall && (
                      <div>
                        🏅 Bola de Ouro:{' '}
                        <strong className="text-yellow-300">{rec.awards.goldenBall.playerName}</strong>
                      </div>
                    )}
                    {rec.awards?.topScorer && (
                      <div>
                        ⚽ Artilheiro:{' '}
                        <strong className="text-emerald-300">
                          {rec.awards.topScorer.playerName} ({rec.awards.topScorer.goals}G)
                        </strong>
                      </div>
                    )}
                  </div>
                ))}
              </div>
            </section>
          )}
        </div>
      )}
    </div>
  );
}

function SubTabButton({
  active,
  onClick,
  icon,
  label,
  badge,
}: {
  active: boolean;
  onClick: () => void;
  icon: React.ReactNode;
  label: string;
  badge?: number;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={`inline-flex min-h-[38px] items-center gap-1.5 rounded-xl px-3.5 py-1.5 text-xs font-extrabold transition cursor-pointer ${
        active
          ? 'bg-sky-500 text-slate-950 shadow'
          : 'bg-slate-900 border border-slate-800 text-slate-300 hover:bg-slate-800'
      }`}
    >
      {icon}
      <span>{label}</span>
      {badge && badge > 0 ? (
        <span className="rounded-full bg-amber-400 px-1.5 py-0.5 text-[10px] font-black text-slate-950">
          {badge}
        </span>
      ) : null}
    </button>
  );
}
