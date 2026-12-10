import { ArrowLeftRight, Check, Handshake, RotateCcw, Search, Tag, UserMinus, X } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import type {
  ClientMessage,
  ClientRoomState,
  OfferType,
  Player,
  Position,
} from '@footbras/shared';
import {
  formatCurrency,
  POSITION_BADGE_CLASSES,
  TRAIT_LABELS,
} from '../lib/format';

interface MarketTabProps {
  room: ClientRoomState;
  onSend: (msg: ClientMessage) => void;
}

export function MarketTab({ room, onSend }: MarketTabProps) {
  const [search, setSearch] = useState('');
  const [posFilter, setPosFilter] = useState<Position | 'ALL'>('ALL');
  const [originFilter, setOriginFilter] = useState<string>('ALL');
  const [natFilter, setNatFilter] = useState<string>('ALL');
  const [minOvr, setMinOvr] = useState<string>('');
  const [maxOvr, setMaxOvr] = useState<string>('');
  const [minAge, setMinAge] = useState<string>('');
  const [maxAge, setMaxAge] = useState<string>('');
  const [maxValueFilter, setMaxValueFilter] = useState<string>('ALL');
  const [sortBy, setSortBy] = useState<'OVR_DESC' | 'VALUE_ASC' | 'AGE_ASC' | 'GOALS_DESC'>('OVR_DESC');

  const foreignLeagues = useMemo(() => {
    const set = new Set<string>();
    for (const c of Object.values(room.world.clubs)) {
      if (c.isForeign && c.leagueName) set.add(c.leagueName);
    }
    return Array.from(set).sort((a, b) => a.localeCompare(b));
  }, [room.world.clubs]);

  const nationalities = useMemo(() => {
    const set = new Set<string>();
    for (const p of Object.values(room.world.players)) {
      if (p.nationality) set.add(p.nationality.toUpperCase());
    }
    return Array.from(set).sort((a, b) => a.localeCompare(b));
  }, [room.world.players]);

  const [modalPlayer, setModalPlayer] = useState<Player | null>(null);
  const [offerType, setOfferType] = useState<OfferType>('BUY');
  const [offerAmount, setOfferAmount] = useState<number>(0);
  const [offerSalary, setOfferSalary] = useState<number>(0);
  const [loanRounds, setLoanRounds] = useState<number>(20);
  const [wageSharePct, setWageSharePct] = useState<number>(100);
  const [swapPlayerIds, setSwapPlayerIds] = useState<string[]>([]);
  const [counterOfferId, setCounterOfferId] = useState<string | null>(null);
  const [counterAmount, setCounterAmount] = useState<number>(0);
  const [confirmReleaseId, setConfirmReleaseId] = useState<string | null>(null);
  const dialogRef = useRef<HTMLDialogElement | null>(null);

  const viewer = room.managers[room.viewerManagerId];
  const myClub = viewer?.clubId ? room.world.clubs[viewer.clubId] : undefined;

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (modalPlayer && !dialog.open) {
      dialog.showModal();
    } else if (!modalPlayer && dialog.open) {
      dialog.close();
    }
  }, [modalPlayer]);

  const mySentPending = useMemo(() => {
    if (!myClub) return [];
    return Object.values(room.world.offers).filter(
      (o) =>
        o.fromClubId === myClub.id &&
        o.status === 'PENDING' &&
        o.awaitingClubId !== myClub.id,
    );
  }, [myClub, room.world.offers]);

  const receivedPending = useMemo(() => {
    if (!myClub) return [];
    return Object.values(room.world.offers).filter((o) => {
      if (o.status !== 'PENDING' || o.targetType !== 'HUMAN_CLUB') return false;
      const awaiting = o.awaitingClubId ?? o.toClubId;
      return awaiting === myClub.id;
    });
  }, [myClub, room.world.offers]);

  const recentResolved = useMemo(() => {
    if (!myClub) return [];
    return Object.values(room.world.offers)
      .filter(
        (o) =>
          o.status !== 'PENDING' &&
          (o.fromClubId === myClub.id || o.toClubId === myClub.id),
      )
      .slice(-8)
      .reverse();
  }, [myClub, room.world.offers]);

  const filteredPlayers = useMemo(() => {
    if (!myClub) return [];
    const q = search.trim().toLowerCase();
    const minOvrNum = minOvr !== '' ? Number(minOvr) : null;
    const maxOvrNum = maxOvr !== '' ? Number(maxOvr) : null;
    const minAgeNum = minAge !== '' ? Number(minAge) : null;
    const maxAgeNum = maxAge !== '' ? Number(maxAge) : null;
    const maxValNum =
      maxValueFilter === 'ALL'
        ? null
        : maxValueFilter === 'AFFORDABLE'
          ? Math.max(0, myClub.cash - myClub.reservedFunds)
          : Number(maxValueFilter);

    return Object.values(room.world.players)
      .filter((p) => p.clubId !== myClub.id)
      .filter((p) => (posFilter === 'ALL' ? true : p.position === posFilter))
      .filter((p) => (natFilter === 'ALL' ? true : (p.nationality || 'BR').toUpperCase() === natFilter))
      .filter((p) => (minOvrNum !== null && !Number.isNaN(minOvrNum) ? p.strength >= minOvrNum : true))
      .filter((p) => (maxOvrNum !== null && !Number.isNaN(maxOvrNum) ? p.strength <= maxOvrNum : true))
      .filter((p) => (minAgeNum !== null && !Number.isNaN(minAgeNum) ? p.age >= minAgeNum : true))
      .filter((p) => (maxAgeNum !== null && !Number.isNaN(maxAgeNum) ? p.age <= maxAgeNum : true))
      .filter((p) => {
        if (maxValNum === null || Number.isNaN(maxValNum)) return true;
        const effectivePrice = p.clubId === null ? 0 : p.marketValue;
        return effectivePrice <= maxValNum;
      })
      .filter((p) => {
        if (originFilter === 'FREE') return p.clubId === null;
        if (originFilter === 'LISTED') return p.listedForSale;
        if (originFilter === 'ALL') return true;
        if (originFilter === 'FOREIGN_ALL') {
          const c = p.clubId ? room.world.clubs[p.clubId] : undefined;
          return Boolean(c?.isForeign);
        }
        if (originFilter.startsWith('LEAGUE:')) {
          const targetLeague = originFilter.slice('LEAGUE:'.length);
          const c = p.clubId ? room.world.clubs[p.clubId] : undefined;
          return c?.leagueName === targetLeague;
        }
        const c = p.clubId ? room.world.clubs[p.clubId] : undefined;
        return !c?.isForeign && c?.division === originFilter;
      })
      .filter((p) => {
        if (!q) return true;
        const c = p.clubId ? room.world.clubs[p.clubId] : undefined;
        const clubName = c?.name.toLowerCase() ?? 'livre';
        const leagueName = c?.leagueName?.toLowerCase() ?? '';
        const nat = (p.nationality ?? 'BR').toLowerCase();
        return (
          p.name.toLowerCase().includes(q) ||
          clubName.includes(q) ||
          leagueName.includes(q) ||
          nat === q
        );
      })
      .sort((a, b) => {
        if (sortBy === 'VALUE_ASC') return a.marketValue - b.marketValue || b.strength - a.strength;
        if (sortBy === 'AGE_ASC') return a.age - b.age || b.strength - a.strength;
        if (sortBy === 'GOALS_DESC') return b.goalsSeason - a.goalsSeason || b.strength - a.strength;
        return b.strength - a.strength;
      })
      .slice(0, 80);
  }, [
    myClub,
    room.world.players,
    room.world.clubs,
    search,
    posFilter,
    originFilter,
    natFilter,
    minOvr,
    maxOvr,
    minAge,
    maxAge,
    maxValueFilter,
    sortBy,
  ]);

  const hasActiveFilters =
    search !== '' ||
    posFilter !== 'ALL' ||
    originFilter !== 'ALL' ||
    natFilter !== 'ALL' ||
    minOvr !== '' ||
    maxOvr !== '' ||
    minAge !== '' ||
    maxAge !== '' ||
    maxValueFilter !== 'ALL' ||
    sortBy !== 'OVR_DESC';

  const clearMarketFilters = () => {
    setSearch('');
    setPosFilter('ALL');
    setOriginFilter('ALL');
    setNatFilter('ALL');
    setMinOvr('');
    setMaxOvr('');
    setMinAge('');
    setMaxAge('');
    setMaxValueFilter('ALL');
    setSortBy('OVR_DESC');
  };

  const mySquad = useMemo(() => {
    if (!myClub) return [];
    return Object.values(room.world.players)
      .filter((p) => p.clubId === myClub.id)
      .sort((a, b) => b.strength - a.strength);
  }, [myClub, room.world.players]);

  const loanedInPlayers = useMemo(
    () => mySquad.filter((p) => Boolean(p.loan)),
    [mySquad],
  );

  const loanedOutPlayers = useMemo(() => {
    if (!myClub) return [];
    return Object.values(room.world.players)
      .filter((p) => p.loan?.parentClubId === myClub.id)
      .sort((a, b) => b.strength - a.strength);
  }, [myClub, room.world.players]);

  if (!myClub) {
    return (
      <div className="rounded-2xl border border-amber-500/40 bg-amber-950/20 p-6 text-center text-sm text-amber-200">
        Você está sem clube no momento. Acesse a aba <strong>Carreira &amp; Seleção</strong> para assumir um time antes de negociar jogadores.
      </div>
    );
  }

  const availableCash = Math.max(0, myClub.cash - myClub.reservedFunds);

  const openOfferModal = (player: Player, initialMode: OfferType = 'BUY') => {
    const mode: OfferType = player.clubId === null ? 'BUY' : initialMode;
    setModalPlayer(player);
    setOfferType(mode);
    setSwapPlayerIds([]);
    if (mode === 'LOAN') {
      const suggestedLoanFee = Math.max(
        50_000,
        Math.round((player.marketValue * (player.listedForSale ? 0.1 : 0.16)) / 10_000) * 10_000,
      );
      setOfferAmount(suggestedLoanFee);
      setOfferSalary(player.salary);
      setLoanRounds(20);
      setWageSharePct(player.listedForSale ? 75 : 100);
    } else {
      const suggestedFee =
        player.clubId === null
          ? 0
          : player.listedForSale
            ? player.marketValue
            : Math.round(player.marketValue * 1.18);
      setOfferAmount(suggestedFee);
      setOfferSalary(Math.round(player.salary * 1.1));
    }
  };

  const switchOfferMode = (nextMode: OfferType) => {
    if (!modalPlayer || modalPlayer.clubId === null) return;
    setOfferType(nextMode);
    if (nextMode === 'LOAN') {
      const suggestedLoanFee = Math.max(
        50_000,
        Math.round((modalPlayer.marketValue * (modalPlayer.listedForSale ? 0.1 : 0.16)) / 10_000) * 10_000,
      );
      setOfferAmount(suggestedLoanFee);
      setLoanRounds(20);
      setWageSharePct(modalPlayer.listedForSale ? 75 : 100);
    } else {
      setOfferAmount(
        modalPlayer.listedForSale
          ? modalPlayer.marketValue
          : Math.round(modalPlayer.marketValue * 1.18),
      );
      setOfferSalary(Math.round(modalPlayer.salary * 1.1));
    }
  };

  const submitOffer = (e: React.FormEvent) => {
    e.preventDefault();
    if (!modalPlayer) return;
    const isLoan = modalPlayer.clubId !== null && offerType === 'LOAN';
    onSend({
      type: 'transfer:make_offer',
      playerId: modalPlayer.id,
      amount: modalPlayer.clubId === null ? 0 : offerAmount,
      offeredSalary: isLoan ? modalPlayer.salary : offerSalary,
      offerType: isLoan ? 'LOAN' : 'BUY',
      loanRounds: isLoan ? loanRounds : undefined,
      wageSharePct: isLoan ? wageSharePct : undefined,
      swapPlayerIds: !isLoan && swapPlayerIds.length > 0 ? swapPlayerIds : undefined,
    });
    setSwapPlayerIds([]);
    setModalPlayer(null);
  };

  return (
    <div className="space-y-6">
      {/* Cash + Pending Human Offers */}
      <div className="grid gap-4 md:grid-cols-3">
        <div className="rounded-2xl border border-slate-800 bg-slate-900/80 p-4">
          <p className="text-xs font-bold uppercase text-slate-400">Caixa Livre para Compras</p>
          <p className="mt-1 text-2xl font-black text-emerald-400 tabular-nums">
            {formatCurrency(availableCash)}
          </p>
          <p className="mt-1 text-xs text-slate-400 tabular-nums">
            Reservado em propostas pendentes: {formatCurrency(myClub.reservedFunds)}
          </p>
        </div>

        <div className="md:col-span-2 rounded-2xl border border-slate-800 bg-slate-900/80 p-4 space-y-2">
          <h3 className="text-xs font-black uppercase tracking-wider text-amber-300">
            Negociações Aguardando Sua Resposta ({receivedPending.length})
          </h3>
          {receivedPending.length === 0 ? (
            <p className="text-xs text-slate-400">
              Nenhuma proposta ou contra-proposta aguardando sua resposta.
            </p>
          ) : (
            <div className="space-y-2">
              {receivedPending.map((offer) => {
                const p = room.world.players[offer.playerId];
                const buyer = room.world.clubs[offer.fromClubId];
                const seller = offer.toClubId ? room.world.clubs[offer.toClubId] : null;
                if (!p || !buyer) return null;
                const isCounterToMeAsBuyer = offer.fromClubId === myClub.id;
                const isBuyerHuman = Object.values(room.managers).some(
                  (m) => !m.aiTakeover && m.clubId === offer.fromClubId,
                );
                const swapNames = (offer.swapPlayerIds ?? [])
                  .map((id) => room.world.players[id]?.name)
                  .filter(Boolean);
                const isCountering = counterOfferId === offer.id;
                return (
                  <div
                    key={offer.id}
                    className="rounded-xl border border-amber-500/30 bg-amber-950/20 px-3 py-2.5 space-y-2"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <div className="text-xs space-y-0.5">
                        <div>
                          <span
                            className={`mr-1.5 rounded px-1.5 py-0.5 text-[10px] font-black ${
                              (offer.offerType ?? 'BUY') === 'LOAN'
                                ? 'bg-indigo-500/30 text-indigo-200'
                                : 'bg-emerald-500/20 text-emerald-300'
                            }`}
                          >
                            {(offer.offerType ?? 'BUY') === 'LOAN' ? 'EMPRÉSTIMO' : 'COMPRA'}
                          </span>
                          {(offer.counterCount ?? 0) > 0 && (
                            <span className="mr-1.5 rounded bg-sky-500/25 px-1.5 py-0.5 text-[10px] font-black text-sky-200">
                              CONTRA-PROPOSTA #{offer.counterCount}
                            </span>
                          )}
                          {!isBuyerHuman && !isCounterToMeAsBuyer && (
                            <span className="mr-1.5 rounded bg-slate-700 px-1.5 py-0.5 text-[10px] font-black text-slate-200">
                              CLUBE IA
                            </span>
                          )}
                          {isCounterToMeAsBuyer ? (
                            <>
                              <span className="font-extrabold text-white">{seller?.name ?? 'Clube'}</span> fez contra-proposta por{' '}
                              <span className="font-extrabold text-amber-300">{p.name}</span>: pede{' '}
                              <strong className="text-emerald-300">{formatCurrency(offer.amount)}</strong>
                            </>
                          ) : (
                            <>
                              <span className="font-extrabold text-white">{buyer.name}</span> quer{' '}
                              <span className="font-extrabold text-amber-300">{p.name}</span> (Força {p.strength}) por{' '}
                              <strong className="text-emerald-300">{formatCurrency(offer.amount)}</strong>
                            </>
                          )}
                          {(offer.offerType ?? 'BUY') === 'LOAN' && (
                            <span className="text-indigo-200">
                              {' '}• {offer.loanRounds ?? 20} rodadas • {offer.wageSharePct ?? 100}% salário
                            </span>
                          )}
                        </div>
                        {swapNames.length > 0 && (
                          <div className="text-[11px] font-bold text-sky-300 flex items-center gap-1">
                            <ArrowLeftRight className="h-3 w-3 shrink-0" />
                            Troca incluída: {swapNames.join(', ')}
                          </div>
                        )}
                      </div>
                      <div className="flex flex-wrap gap-1.5">
                        <button
                          type="button"
                          onClick={() => {
                            setCounterOfferId(null);
                            onSend({ type: 'transfer:respond_offer', offerId: offer.id, accept: true });
                          }}
                          className="inline-flex min-h-[34px] items-center gap-1 rounded-lg bg-emerald-500 px-3 py-1 text-xs font-black text-slate-950 hover:bg-emerald-400 cursor-pointer"
                        >
                          <Check className="h-3.5 w-3.5" /> Aceitar
                        </button>
                        {(offer.counterCount ?? 0) < 6 && (isBuyerHuman || isCounterToMeAsBuyer) && (
                          <button
                            type="button"
                            onClick={() => {
                              if (isCountering) {
                                setCounterOfferId(null);
                              } else {
                                setCounterOfferId(offer.id);
                                setCounterAmount(
                                  Math.round(
                                    offer.amount * (isCounterToMeAsBuyer ? 0.9 : 1.15),
                                  ),
                                );
                              }
                            }}
                            className="inline-flex min-h-[34px] items-center gap-1 rounded-lg bg-sky-500/20 border border-sky-400/50 px-2.5 py-1 text-xs font-bold text-sky-200 hover:bg-sky-500/30 cursor-pointer"
                          >
                            <ArrowLeftRight className="h-3.5 w-3.5" /> Contra-proposta
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => {
                            setCounterOfferId(null);
                            onSend({ type: 'transfer:respond_offer', offerId: offer.id, accept: false });
                          }}
                          className="inline-flex min-h-[34px] items-center gap-1 rounded-lg bg-rose-500/20 border border-rose-500/40 px-3 py-1 text-xs font-bold text-rose-200 hover:bg-rose-500/30 cursor-pointer"
                        >
                          <X className="h-3.5 w-3.5" /> Recusar
                        </button>
                      </div>
                    </div>

                    {isCountering && (
                      <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-amber-500/20">
                        <label className="text-[11px] font-bold text-slate-300">
                          Novo valor (R$):
                        </label>
                        <input
                          type="number"
                          min={0}
                          step={50000}
                          value={counterAmount}
                          onChange={(e) => setCounterAmount(Number(e.target.value))}
                          className="w-40 min-h-[34px] rounded-lg border border-sky-500/40 bg-slate-950 px-2.5 text-xs font-bold text-white tabular-nums"
                        />
                        <button
                          type="button"
                          onClick={() => {
                            onSend({
                              type: 'transfer:counter_offer',
                              offerId: offer.id,
                              amount: Math.max(0, Math.round(counterAmount)),
                            });
                            setCounterOfferId(null);
                          }}
                          className="min-h-[34px] rounded-lg bg-sky-400 px-3 py-1 text-xs font-black text-slate-950 hover:bg-sky-300 cursor-pointer"
                        >
                          Enviar Contra-proposta
                        </button>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>

      {/* Sent pending & recent results */}
      {(mySentPending.length > 0 || recentResolved.length > 0) && (
        <div className="grid gap-4 md:grid-cols-2">
          <div className="rounded-2xl border border-slate-800 bg-slate-900/70 p-4 space-y-2">
            <h3 className="text-xs font-black uppercase tracking-wider text-sky-300">
              Suas Propostas Pendentes ({mySentPending.length})
            </h3>
            {mySentPending.length === 0 ? (
              <p className="text-xs text-slate-400">Nenhuma proposta aguardando virada.</p>
            ) : (
              mySentPending.map((o) => {
                const p = room.world.players[o.playerId];
                const seller = o.toClubId ? room.world.clubs[o.toClubId] : null;
                return (
                  <div
                    key={o.id}
                    className="flex items-center justify-between gap-2 rounded-xl border border-slate-800 bg-slate-950/60 px-3 py-2 text-xs"
                  >
                    <div>
                      <p className="font-bold text-white flex items-center gap-1.5">
                        <span
                          className={`rounded px-1.5 py-0.5 text-[10px] font-black ${
                            (o.offerType ?? 'BUY') === 'LOAN'
                              ? 'bg-indigo-500/30 text-indigo-200'
                              : 'bg-emerald-500/20 text-emerald-300'
                          }`}
                        >
                          {(o.offerType ?? 'BUY') === 'LOAN' ? 'EMP' : 'COMPRA'}
                        </span>
                        {p?.name} <span className="text-slate-400">({seller?.shortName ?? 'Livre'})</span>
                      </p>
                      <p className="text-slate-400 tabular-nums">
                        {(o.offerType ?? 'BUY') === 'LOAN'
                          ? `Taxa ${formatCurrency(o.amount)} • ${o.loanRounds ?? 20} rodadas • ${o.wageSharePct ?? 100}% salário`
                          : `Taxa ${formatCurrency(o.amount)} • Salário ${formatCurrency(o.offeredSalary)}`}
                        {o.swapPlayerIds && o.swapPlayerIds.length > 0 && (
                          <span className="block text-sky-300">
                            + Troca: {o.swapPlayerIds.map((id) => room.world.players[id]?.name).filter(Boolean).join(', ')}
                          </span>
                        )}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => onSend({ type: 'transfer:cancel_offer', offerId: o.id })}
                      className="rounded-lg bg-slate-800 px-2.5 py-1.5 text-xs font-bold text-slate-300 hover:bg-slate-700 cursor-pointer"
                    >
                      Cancelar
                    </button>
                  </div>
                );
              })
            )}
          </div>

          <div className="rounded-2xl border border-slate-800 bg-slate-900/70 p-4 space-y-2">
            <h3 className="text-xs font-black uppercase tracking-wider text-slate-300">
              Últimos Desfechos
            </h3>
            {recentResolved.length === 0 ? (
              <p className="text-xs text-slate-400">Nenhuma negociação concluída ainda.</p>
            ) : (
              recentResolved.map((o) => (
                <div
                  key={o.id}
                  className="rounded-xl border border-slate-800 bg-slate-950/50 px-3 py-2 text-xs"
                >
                  <span
                    className={`mr-2 rounded px-1.5 py-0.5 text-[10px] font-black ${
                      o.status === 'ACCEPTED'
                        ? 'bg-emerald-500/20 text-emerald-300'
                        : 'bg-rose-500/20 text-rose-300'
                    }`}
                  >
                    {o.status === 'ACCEPTED' ? 'FECHADO' : o.status === 'REJECTED' ? 'RECUSADO' : 'CANCELADO'}
                  </span>
                  <span className="text-slate-200">{o.resolutionNote}</span>
                </div>
              ))
            )}
          </div>
        </div>
      )}

      {/* Search Market */}
      <section className="rounded-2xl border border-slate-800 bg-slate-900/70 overflow-hidden">
        <div className="border-b border-slate-800 p-4 flex flex-wrap items-center justify-between gap-3">
          <div className="relative flex-1 min-w-[220px]">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400" />
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Buscar jogador, clube, liga ou país (ex: Real Madrid, BR)..."
              aria-label="Buscar jogador, clube, liga ou país"
              className="w-full min-h-[42px] rounded-xl border border-slate-700 bg-slate-950 pl-9 pr-3 text-sm text-white placeholder:text-slate-500 focus:border-emerald-500 focus:outline-none"
            />
          </div>

          <div className="flex flex-wrap gap-2">
            <select
              aria-label="Filtrar por posição"
              value={posFilter}
              onChange={(e) => setPosFilter(e.target.value as Position | 'ALL')}
              className="min-h-[42px] rounded-xl border border-slate-700 bg-slate-950 px-3 text-xs font-bold text-white"
            >
              <option value="ALL">Todas posições</option>
              <option value="GOL">Goleiro (GOL)</option>
              <option value="LAT">Lateral (LAT)</option>
              <option value="ZAG">Zagueiro (ZAG)</option>
              <option value="MEI">Meio (MEI)</option>
              <option value="ATA">Atacante (ATA)</option>
            </select>

            <select
              aria-label="Filtrar por origem"
              value={originFilter}
              onChange={(e) => setOriginFilter(e.target.value)}
              className="min-h-[42px] rounded-xl border border-slate-700 bg-slate-950 px-3 text-xs font-bold text-white"
            >
              <option value="ALL">Todos os clubes</option>
              <option value="FREE">Jogadores Livres</option>
              <option value="LISTED">À Venda</option>
              <optgroup label="Brasil">
                <option value="A">Brasileirão Série A</option>
                <option value="B">Brasileirão Série B</option>
                <option value="C">Brasileirão Série C</option>
                <option value="D">Brasileirão Série D</option>
              </optgroup>
              {foreignLeagues.length > 0 && (
                <optgroup label="Ligas Estrangeiras (EA FC 26)">
                  <option value="FOREIGN_ALL">Todos Estrangeiros</option>
                  {foreignLeagues.map((lg) => (
                    <option key={lg} value={`LEAGUE:${lg}`}>
                      {lg}
                    </option>
                  ))}
                </optgroup>
              )}
            </select>
          </div>

          {/* Advanced Filters: Overall, Age, Nationality, Sort */}
          <div className="w-full flex flex-wrap items-center gap-2 pt-2 border-t border-slate-800/80 text-xs">
            <select
              aria-label="Filtrar por nacionalidade"
              value={natFilter}
              onChange={(e) => setNatFilter(e.target.value)}
              className="min-h-[36px] rounded-lg border border-slate-700 bg-slate-950 px-2.5 text-xs font-bold text-white"
            >
              <option value="ALL">Todas nacionalidades</option>
              {nationalities.map((nat) => (
                <option key={nat} value={nat}>
                  País: {nat}
                </option>
              ))}
            </select>

            <div className="inline-flex items-center gap-1 rounded-lg border border-slate-700 bg-slate-950 px-2 py-1">
              <span className="text-[11px] font-bold text-slate-400">OVR</span>
              <input
                type="number"
                min={30}
                max={99}
                placeholder="Mín"
                aria-label="Overall mínimo"
                value={minOvr}
                onChange={(e) => setMinOvr(e.target.value)}
                className="w-12 bg-transparent text-center text-xs font-bold text-white placeholder:text-slate-600 focus:outline-none tabular-nums"
              />
              <span className="text-slate-600">–</span>
              <input
                type="number"
                min={30}
                max={99}
                placeholder="Máx"
                aria-label="Overall máximo"
                value={maxOvr}
                onChange={(e) => setMaxOvr(e.target.value)}
                className="w-12 bg-transparent text-center text-xs font-bold text-white placeholder:text-slate-600 focus:outline-none tabular-nums"
              />
            </div>

            <div className="inline-flex items-center gap-1 rounded-lg border border-slate-700 bg-slate-950 px-2 py-1">
              <span className="text-[11px] font-bold text-slate-400">Idade</span>
              <input
                type="number"
                min={16}
                max={45}
                placeholder="Mín"
                aria-label="Idade mínima"
                value={minAge}
                onChange={(e) => setMinAge(e.target.value)}
                className="w-12 bg-transparent text-center text-xs font-bold text-white placeholder:text-slate-600 focus:outline-none tabular-nums"
              />
              <span className="text-slate-600">–</span>
              <input
                type="number"
                min={16}
                max={45}
                placeholder="Máx"
                aria-label="Idade máxima"
                value={maxAge}
                onChange={(e) => setMaxAge(e.target.value)}
                className="w-12 bg-transparent text-center text-xs font-bold text-white placeholder:text-slate-600 focus:outline-none tabular-nums"
              />
            </div>

            <select
              aria-label="Filtrar por valor máximo"
              value={maxValueFilter}
              onChange={(e) => setMaxValueFilter(e.target.value)}
              className="min-h-[36px] rounded-lg border border-slate-700 bg-slate-950 px-2.5 text-xs font-bold text-white"
            >
              <option value="ALL">Qualquer valor</option>
              <option value="AFFORDABLE">Cabe no meu caixa ({formatCurrency(availableCash)})</option>
              <option value="500000">Até R$ 500 mil</option>
              <option value="1000000">Até R$ 1M</option>
              <option value="2000000">Até R$ 2M</option>
              <option value="5000000">Até R$ 5M</option>
              <option value="10000000">Até R$ 10M</option>
              <option value="25000000">Até R$ 25M</option>
              <option value="50000000">Até R$ 50M</option>
              <option value="100000000">Até R$ 100M</option>
            </select>

            <select
              aria-label="Ordenar jogadores"
              value={sortBy}
              onChange={(e) => setSortBy(e.target.value as typeof sortBy)}
              className="min-h-[36px] rounded-lg border border-slate-700 bg-slate-950 px-2.5 text-xs font-bold text-white"
            >
              <option value="OVR_DESC">Ordenar: Maior Overall</option>
              <option value="VALUE_ASC">Ordenar: Menor Preço</option>
              <option value="AGE_ASC">Ordenar: Mais Jovens</option>
              <option value="GOALS_DESC">Ordenar: Mais Gols</option>
            </select>

            {hasActiveFilters && (
              <button
                type="button"
                onClick={clearMarketFilters}
                className="min-h-[36px] rounded-lg border border-rose-500/40 bg-rose-500/15 px-2.5 text-xs font-bold text-rose-200 hover:bg-rose-500/25 cursor-pointer"
              >
                Limpar filtros
              </button>
            )}
          </div>
        </div>

        <div className="overflow-x-auto max-h-[500px]">
          <table className="w-full text-left border-collapse">
            <thead className="sticky top-0 bg-slate-950/95 text-[11px] uppercase tracking-wider text-slate-400">
              <tr>
                <th className="py-2.5 px-3">Pos</th>
                <th className="py-2.5 px-3">Jogador</th>
                <th className="py-2.5 px-3">Clube</th>
                <th className="py-2.5 px-2 text-right">Ida</th>
                <th className="py-2.5 px-2 text-right">Força</th>
                <th className="py-2.5 px-3 text-right">Valor</th>
                <th className="py-2.5 px-3 text-right">Ação</th>
              </tr>
            </thead>
            <tbody>
              {filteredPlayers.map((p) => {
                const owner = p.clubId ? room.world.clubs[p.clubId] : undefined;
                const isHumanOwner =
                  owner &&
                  Object.values(room.managers).some(
                    (m) => m.clubId === owner.id && !m.aiTakeover,
                  );
                return (
                  <tr
                    key={p.id}
                    className="border-b border-slate-800/80 hover:bg-slate-800/40"
                  >
                    <td className="py-2 px-3">
                      <span
                        className={`inline-block rounded border px-1.5 py-0.5 text-[10px] font-black ${POSITION_BADGE_CLASSES[p.position]}`}
                      >
                        {p.position}
                      </span>
                    </td>
                    <td className="py-2 px-3">
                      <div className="font-bold text-sm text-white flex items-center gap-1.5 flex-wrap">
                        {p.name}
                        {p.loan && (
                          <span className="rounded bg-indigo-500/20 px-1.5 py-0.5 text-[10px] font-bold text-indigo-200">
                            Emprestado ({room.world.clubs[p.loan.parentClubId]?.shortName ?? '?'})
                          </span>
                        )}
                        {p.listedForSale && (
                          <span className="rounded bg-emerald-500/20 px-1.5 py-0.5 text-[10px] font-bold text-emerald-300">
                            À venda
                          </span>
                        )}
                      </div>
                      <div className="text-[11px] text-slate-400">
                        {p.nationality || 'BR'} • {p.traits.map((t) => TRAIT_LABELS[t]).join(' • ')}
                      </div>
                    </td>
                    <td className="py-2 px-3 text-xs">
                      {owner ? (
                        <div>
                          <span className="text-slate-200 font-semibold">
                            {owner.name}{' '}
                            {isHumanOwner && (
                              <span className="ml-1 rounded bg-amber-500/20 px-1.5 py-0.5 text-[10px] text-amber-300">
                                Amigo
                              </span>
                            )}
                          </span>
                          {owner.leagueName && (
                            <span className="block text-[10px] text-slate-400">
                              {owner.leagueName} ({owner.country})
                            </span>
                          )}
                        </div>
                      ) : (
                        <span className="text-emerald-400 font-bold">Sem Clube</span>
                      )}
                    </td>
                    <td className="py-2 px-2 text-right text-xs text-slate-300 tabular-nums">
                      {p.age}a
                    </td>
                    <td className="py-2 px-2 text-right font-black text-emerald-400 tabular-nums">
                      {p.strength}
                    </td>
                    <td className="py-2 px-3 text-right text-xs text-slate-200 tabular-nums">
                      {p.clubId === null ? 'Passe livre' : formatCurrency(p.marketValue)}
                    </td>
                    <td className="py-2 px-3 text-right">
                      {p.loan ? (
                        <span className="text-[11px] font-bold text-slate-500">Emprestado</span>
                      ) : (
                        <div className="inline-flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => openOfferModal(p, 'BUY')}
                            className="min-h-[34px] rounded-lg bg-emerald-500 px-2.5 py-1 text-xs font-black text-slate-950 hover:bg-emerald-400 cursor-pointer"
                          >
                            Comprar
                          </button>
                          {p.clubId !== null && (
                            <button
                              type="button"
                              onClick={() => openOfferModal(p, 'LOAN')}
                              className="min-h-[34px] rounded-lg border border-indigo-400/50 bg-indigo-500/20 px-2.5 py-1 text-xs font-bold text-indigo-200 hover:bg-indigo-500/30 cursor-pointer"
                            >
                              Empréstimo
                            </button>
                          )}
                        </div>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </section>

      {/* Active Loans (In & Out) */}
      {(loanedInPlayers.length > 0 || loanedOutPlayers.length > 0) && (
        <section className="grid gap-4 md:grid-cols-2">
          <div className="rounded-2xl border border-indigo-500/30 bg-indigo-950/20 p-4 space-y-2.5">
            <h3 className="flex items-center gap-2 text-xs font-black uppercase tracking-wider text-indigo-200">
              <Handshake className="h-4 w-4 text-indigo-400" />
              Emprestados no Seu Elenco ({loanedInPlayers.length})
            </h3>
            {loanedInPlayers.length === 0 ? (
              <p className="text-xs text-slate-400">Nenhum jogador emprestado no seu clube.</p>
            ) : (
              loanedInPlayers.map((p) => {
                const parent = p.loan ? room.world.clubs[p.loan.parentClubId] : undefined;
                return (
                  <div
                    key={p.id}
                    className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-800 bg-slate-950/70 px-3 py-2 text-xs"
                  >
                    <div>
                      <p className="font-bold text-white">
                        {p.position} • {p.name} (Força {p.strength})
                      </p>
                      <p className="text-[11px] text-slate-400">
                        Origem: {parent?.name ?? 'N/D'} • Volta em {p.loan?.returnSeasonYear} R{p.loan?.returnRound} • Você paga {p.loan?.wageSharePct}% do salário
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => onSend({ type: 'transfer:return_loan', playerId: p.id })}
                      className="inline-flex items-center gap-1 rounded-lg border border-rose-500/40 bg-rose-500/15 px-2.5 py-1.5 text-[11px] font-bold text-rose-200 hover:bg-rose-500/25 cursor-pointer"
                    >
                      <RotateCcw className="h-3 w-3" /> Devolver
                    </button>
                  </div>
                );
              })
            )}
          </div>

          <div className="rounded-2xl border border-slate-800 bg-slate-900/70 p-4 space-y-2.5">
            <h3 className="flex items-center gap-2 text-xs font-black uppercase tracking-wider text-slate-300">
              <Handshake className="h-4 w-4 text-emerald-400" />
              Jogadores Seus Emprestados Fora ({loanedOutPlayers.length})
            </h3>
            {loanedOutPlayers.length === 0 ? (
              <p className="text-xs text-slate-400">Nenhum atleta seu emprestado a outros clubes.</p>
            ) : (
              loanedOutPlayers.map((p) => {
                const currentClub = p.clubId ? room.world.clubs[p.clubId] : undefined;
                return (
                  <div
                    key={p.id}
                    className="rounded-xl border border-slate-800 bg-slate-950/60 px-3 py-2 text-xs"
                  >
                    <p className="font-bold text-white">
                      {p.position} • {p.name} (Força {p.strength}) → {currentClub?.name ?? 'N/D'}
                    </p>
                    <p className="text-[11px] text-slate-400">
                      Retorna em {p.loan?.returnSeasonYear} R{p.loan?.returnRound} • Destino paga {p.loan?.wageSharePct}% do salário
                    </p>
                  </div>
                );
              })
            )}
          </div>
        </section>
      )}

      {/* List own players for sale or release */}
      <section className="rounded-2xl border border-slate-800 bg-slate-900/70 p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="flex items-center gap-2 text-sm font-extrabold text-white">
            <Tag className="h-4 w-4 text-amber-400" />
            Gerenciar Seu Elenco (Colocar à Venda ou Liberar)
          </h3>
          <span className="text-[11px] text-slate-400">
            Jogadores &quot;À venda&quot; recebem propostas de clubes da IA e amigos • Mínimo de 15 atletas no elenco ({mySquad.length} atuais)
          </span>
        </div>
        <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
          {mySquad
            .filter((p) => !p.loan)
            .map((p) => {
              const isConfirmingRelease = confirmReleaseId === p.id;
              return (
                <div
                  key={p.id}
                  className={`flex items-center justify-between gap-2 rounded-xl border px-3 py-2 text-xs ${
                    p.listedForSale
                      ? 'border-amber-400/60 bg-amber-500/10'
                      : 'border-slate-800 bg-slate-950/70'
                  }`}
                >
                  <div className="min-w-0">
                    <p className="font-bold text-white truncate">
                      <span className="text-slate-400 mr-1">{p.position}</span>
                      {p.name}{' '}
                      <span className="text-emerald-400 font-black">({p.strength})</span>
                    </p>
                    <p className="text-[10px] text-slate-400 tabular-nums">
                      Salário {formatCurrency(p.salary)} • Valor {formatCurrency(p.marketValue)}
                    </p>
                  </div>
                  <div className="flex items-center gap-1 shrink-0">
                    {isConfirmingRelease ? (
                      <>
                        <button
                          type="button"
                          onClick={() => {
                            onSend({ type: 'transfer:release_player', playerId: p.id });
                            setConfirmReleaseId(null);
                          }}
                          className="rounded-lg bg-rose-600 px-2 py-1 text-[10px] font-black text-white hover:bg-rose-500 cursor-pointer"
                        >
                          Confirmar?
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmReleaseId(null)}
                          className="rounded-lg bg-slate-800 px-2 py-1 text-[10px] font-bold text-slate-300 hover:bg-slate-700 cursor-pointer"
                        >
                          Não
                        </button>
                      </>
                    ) : (
                      <>
                        <button
                          type="button"
                          onClick={() =>
                            onSend({
                              type: 'transfer:toggle_list',
                              playerId: p.id,
                              listed: !p.listedForSale,
                            })
                          }
                          className={`rounded-lg border px-2 py-1 text-[10px] font-black transition cursor-pointer ${
                            p.listedForSale
                              ? 'border-amber-400 bg-amber-400 text-slate-950'
                              : 'border-slate-700 bg-slate-800 text-slate-300 hover:border-amber-400/60'
                          }`}
                        >
                          {p.listedForSale ? 'À venda' : 'Vender'}
                        </button>
                        <button
                          type="button"
                          disabled={mySquad.length <= 15}
                          onClick={() => setConfirmReleaseId(p.id)}
                          title={
                            mySquad.length <= 15
                              ? 'Elenco mínimo de 15 jogadores atingido'
                              : `Liberar ${p.name} sem custos`
                          }
                          className="inline-flex items-center gap-0.5 rounded-lg border border-rose-500/40 bg-rose-500/10 px-2 py-1 text-[10px] font-bold text-rose-200 hover:bg-rose-500/25 disabled:opacity-35 disabled:cursor-not-allowed cursor-pointer"
                        >
                          <UserMinus className="h-3 w-3" />
                          Liberar
                        </button>
                      </>
                    )}
                  </div>
                </div>
              );
            })}
        </div>
      </section>

      {/* Accessible native <dialog> for Offer */}
      <dialog
        ref={dialogRef}
        onClose={() => setModalPlayer(null)}
        className="m-auto w-full max-w-md rounded-2xl border border-slate-700 bg-slate-900 p-6 text-slate-100 shadow-2xl"
      >
        {modalPlayer && (
          <form onSubmit={submitOffer} className="space-y-4">
            <div className="flex items-start justify-between gap-2">
              <div>
                <h3 className="text-lg font-black text-white">
                  Proposta por {modalPlayer.name}
                </h3>
                <p className="text-xs text-slate-400">
                  {modalPlayer.position} • Força {modalPlayer.strength} • {modalPlayer.age} anos •{' '}
                  {modalPlayer.clubId
                    ? room.world.clubs[modalPlayer.clubId]?.name
                    : 'Sem clube'}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setModalPlayer(null)}
                className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-800 hover:text-white cursor-pointer"
                aria-label="Fechar"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {modalPlayer.clubId !== null && (
              <div className="grid grid-cols-2 gap-2 rounded-xl bg-slate-950 p-1 border border-slate-800">
                <button
                  type="button"
                  onClick={() => switchOfferMode('BUY')}
                  className={`min-h-[38px] rounded-lg text-xs font-black transition cursor-pointer ${
                    offerType === 'BUY'
                      ? 'bg-emerald-500 text-slate-950'
                      : 'text-slate-300 hover:bg-slate-800'
                  }`}
                >
                  Compra Definitiva
                </button>
                <button
                  type="button"
                  onClick={() => switchOfferMode('LOAN')}
                  className={`min-h-[38px] rounded-lg text-xs font-black transition cursor-pointer ${
                    offerType === 'LOAN'
                      ? 'bg-indigo-500 text-white'
                      : 'text-slate-300 hover:bg-slate-800'
                  }`}
                >
                  Empréstimo
                </button>
              </div>
            )}

            {modalPlayer.clubId !== null && (
              <div>
                <label
                  htmlFor="offer-amount"
                  className="block text-xs font-bold text-slate-300 mb-1"
                >
                  {offerType === 'LOAN'
                    ? `Taxa de empréstimo (R$) — Valor de mercado: ${formatCurrency(modalPlayer.marketValue)}`
                    : `Valor de transferência (R$) — Ref: ${formatCurrency(modalPlayer.marketValue)}`}
                </label>
                <input
                  id="offer-amount"
                  type="number"
                  min={0}
                  step={offerType === 'LOAN' ? 25000 : 50000}
                  value={offerAmount}
                  onChange={(e) => setOfferAmount(Number(e.target.value))}
                  className="w-full min-h-[44px] rounded-xl border border-slate-700 bg-slate-950 px-3 text-sm font-bold text-white tabular-nums"
                />
                <p className="mt-1 text-[11px] text-slate-400">
                  Caixa livre atual: {formatCurrency(availableCash)} (será reservado até a resposta).
                </p>
              </div>
            )}

            {modalPlayer.clubId !== null && offerType === 'LOAN' ? (
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label
                    htmlFor="loan-rounds"
                    className="block text-xs font-bold text-slate-300 mb-1"
                  >
                    Duração (rodadas)
                  </label>
                  <select
                    id="loan-rounds"
                    value={loanRounds}
                    onChange={(e) => setLoanRounds(Number(e.target.value))}
                    className="w-full min-h-[44px] rounded-xl border border-slate-700 bg-slate-950 px-3 text-xs font-bold text-white"
                  >
                    <option value={12}>12 rodadas (Curto)</option>
                    <option value={20}>20 rodadas (Meia temp.)</option>
                    <option value={38}>38 rodadas (1 temporada)</option>
                    <option value={50}>50 rodadas (Longo)</option>
                  </select>
                </div>
                <div>
                  <label
                    htmlFor="loan-wage-share"
                    className="block text-xs font-bold text-slate-300 mb-1"
                  >
                    Salário pago por você
                  </label>
                  <select
                    id="loan-wage-share"
                    value={wageSharePct}
                    onChange={(e) => setWageSharePct(Number(e.target.value))}
                    className="w-full min-h-[44px] rounded-xl border border-slate-700 bg-slate-950 px-3 text-xs font-bold text-white"
                  >
                    <option value={50}>50% ({formatCurrency(Math.round(modalPlayer.salary * 0.5))}/mês)</option>
                    <option value={75}>75% ({formatCurrency(Math.round(modalPlayer.salary * 0.75))}/mês)</option>
                    <option value={100}>100% ({formatCurrency(modalPlayer.salary)}/mês)</option>
                  </select>
                </div>
              </div>
            ) : (
              <div>
                <label
                  htmlFor="offer-salary"
                  className="block text-xs font-bold text-slate-300 mb-1"
                >
                  Salário mensal oferecido (R$) — Atual: {formatCurrency(modalPlayer.salary)}
                </label>
                <input
                  id="offer-salary"
                  type="number"
                  min={2000}
                  step={2000}
                  value={offerSalary}
                  onChange={(e) => setOfferSalary(Number(e.target.value))}
                  className="w-full min-h-[44px] rounded-xl border border-slate-700 bg-slate-950 px-3 text-sm font-bold text-white tabular-nums"
                />
              </div>
            )}

            {/* Player-Swap + Cash selector (BUY offers to clubs only) */}
            {modalPlayer.clubId !== null && offerType === 'BUY' && (
              <div className="space-y-1.5">
                <div className="flex items-center justify-between">
                  <label className="text-xs font-bold text-sky-300 flex items-center gap-1">
                    <ArrowLeftRight className="h-3.5 w-3.5" />
                    Envolver jogadores na troca (opcional, até 2)
                  </label>
                  {swapPlayerIds.length > 0 && (
                    <span className="text-[11px] font-bold text-emerald-300 tabular-nums">
                      +{' '}
                      {formatCurrency(
                        swapPlayerIds.reduce(
                          (s, id) => s + (room.world.players[id]?.marketValue ?? 0),
                          0,
                        ),
                      )}
                    </span>
                  )}
                </div>
                <div className="max-h-28 overflow-y-auto rounded-xl border border-slate-800 bg-slate-950 p-2 flex flex-wrap gap-1.5">
                  {mySquad
                    .filter((p) => !p.loan)
                    .map((p) => {
                      const selected = swapPlayerIds.includes(p.id);
                      const disabled = !selected && swapPlayerIds.length >= 2;
                      return (
                        <button
                          key={p.id}
                          type="button"
                          disabled={disabled}
                          onClick={() =>
                            setSwapPlayerIds((prev) =>
                              prev.includes(p.id)
                                ? prev.filter((id) => id !== p.id)
                                : prev.length < 2
                                  ? [...prev, p.id]
                                  : prev,
                            )
                          }
                          className={`rounded-lg border px-2 py-1 text-[11px] font-bold transition cursor-pointer disabled:opacity-40 ${
                            selected
                              ? 'border-sky-400 bg-sky-500/25 text-sky-200'
                              : 'border-slate-800 bg-slate-900 text-slate-300 hover:border-slate-600'
                          }`}
                        >
                          {p.position} {p.name} ({p.strength})
                        </button>
                      );
                    })}
                </div>
              </div>
            )}

            {modalPlayer.clubId !== null && offerType === 'BUY' && (() => {
              const seller = room.world.clubs[modalPlayer.clubId];
              const rank = (c: { division: string; reputation: number }) =>
                c.division === 'A' ? 4 : c.division === 'B' ? 3 : c.division === 'C' ? 2 : c.division === 'D' ? 1 : c.reputation >= 76 ? 4 : c.reputation >= 68 ? 3 : 2;
              const gap = seller ? Math.max(0, rank(seller) - rank(myClub)) : 0;
              if (gap <= 0) return null;
              return (
                <div className="rounded-xl border border-amber-500/40 bg-amber-950/30 p-2.5 text-[11px] text-amber-200">
                  <strong>⚠️ Divisão superior (+{gap}):</strong> Contratar um atleta de patamar acima exige taxa e salário bem maiores para convencê-lo a descer de divisão.
                </div>
              );
            })()}

            <div className="rounded-xl border border-sky-500/30 bg-sky-950/30 p-3 text-[11px] text-sky-200">
              {offerType === 'LOAN' ? (
                <>
                  <strong>Regra de empréstimo:</strong> O jogador volta automaticamente ao clube dono ao término do prazo. Em disputa com outro amigo na mesma rodada, compra definitiva tem prioridade; entre empréstimos vence maior taxa e maior % salarial.
                </>
              ) : (
                <>
                  <strong>Regra de disputa:</strong> Se outro técnico da sala também tentar contratar este jogador da IA/livre na mesma rodada, vence quem oferecer maior valor (ou maior salário em caso de empate técnico).
                </>
              )}
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setModalPlayer(null)}
                className="min-h-[42px] rounded-xl border border-slate-700 px-4 py-2 text-xs font-bold text-slate-300 hover:bg-slate-800 cursor-pointer"
              >
                Cancelar
              </button>
              <button
                type="submit"
                className="min-h-[42px] rounded-xl bg-emerald-500 px-5 py-2 text-xs font-black text-slate-950 hover:bg-emerald-400 cursor-pointer"
              >
                Enviar Proposta
              </button>
            </div>
          </form>
        )}
      </dialog>
    </div>
  );
}
