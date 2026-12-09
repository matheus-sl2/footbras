import {
  Check,
  Copy,
  FastForward,
  Flag,
  LogOut,
  ShieldAlert,
  Users,
  Wifi,
  WifiOff,
  X,
} from 'lucide-react';
import { useState } from 'react';
import type { ClientMessage, ClientRoomState, QuickSimMode } from '@footbras/shared';
import { formatCurrency, getContrastTextColor } from '../lib/format';
import { ClubBadge } from './ClubBadge';

interface TopBarProps {
  room: ClientRoomState;
  wsStatus: 'connecting' | 'connected' | 'disconnected';
  onSend: (msg: ClientMessage) => void;
  onLeave: () => void;
}

export function TopBar({ room, wsStatus, onSend, onLeave }: TopBarProps) {
  const [copied, setCopied] = useState(false);
  const [simMenuOpen, setSimMenuOpen] = useState(false);
  const [confirmSimMode, setConfirmSimMode] = useState<QuickSimMode | null>(null);
  const viewer = room.managers[room.viewerManagerId];
  const isBrazilStatePhase =
    room.world.worldMode !== 'EUROPE' && room.world.currentRound <= 9;

  const triggerQuickSim = (mode: QuickSimMode, needsConfirm: boolean) => {
    if (needsConfirm && confirmSimMode !== mode) {
      setConfirmSimMode(mode);
      return;
    }
    setConfirmSimMode(null);
    setSimMenuOpen(false);
    onSend({ type: 'round:quick_simulate', mode });
  };
  const club = viewer?.clubId ? room.world.clubs[viewer.clubId] : undefined;
  const nationalTeam = viewer?.nationalTeamId
    ? room.world.nationalTeams?.[viewer.nationalTeamId]
    : undefined;
  const headerBg = club?.primaryColor ?? nationalTeam?.primaryColor ?? '#065F46';
  const headerText = getContrastTextColor(headerBg);

  const availableCash = club ? Math.max(0, club.cash - club.reservedFunds) : 0;
  const managersList = Object.values(room.managers);
  const roundLabel =
    room.world.roundLabels?.[room.world.currentRound] ??
    `Rodada ${room.world.currentRound}/${room.world.totalRounds}`;

  const handleCopyCode = async () => {
    try {
      await navigator.clipboard.writeText(room.code);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      // Fallback ignored
    }
  };

  return (
    <header className="sticky top-0 z-30 border-b border-slate-800 shadow-lg">
      <div
        className="px-4 py-3 transition-colors"
        style={{ backgroundColor: headerBg, color: headerText }}
      >
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            {club ? (
              <ClubBadge
                shortName={club.shortName}
                primaryColor={club.primaryColor}
                secondaryColor={club.secondaryColor}
                size="md"
              />
            ) : (
              <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-white/15 font-black">
                FB
              </div>
            )}
            <div className="min-w-0">
              <div className="flex items-center gap-2 flex-wrap">
                <h1 className="truncate text-lg font-extrabold tracking-tight">
                  {club ? club.name : room.phase === 'LOBBY' ? room.name : 'Sem Clube (Desempregado)'}
                </h1>
                {club && (
                  <span className="rounded-md bg-black/25 px-2 py-0.5 text-xs font-bold uppercase">
                    Série {club.division}
                  </span>
                )}
                {nationalTeam && (
                  <span className="inline-flex items-center gap-1 rounded-md bg-black/30 px-2 py-0.5 text-xs font-bold">
                    <Flag className="h-3 w-3" />
                    {nationalTeam.shortName}
                  </span>
                )}
                <span className="rounded-md bg-black/20 px-2 py-0.5 text-xs font-semibold">
                  {room.world.seasonYear} • R{room.world.currentRound}/{room.world.totalRounds} ({roundLabel})
                </span>
              </div>
              {club ? (
                <div className="mt-0.5 flex flex-wrap items-center gap-x-4 gap-y-0.5 text-xs opacity-90 tabular-nums">
                  <span>
                    Caixa livre: <strong>{formatCurrency(availableCash)}</strong>
                  </span>
                  {club.reservedFunds > 0 && (
                    <span>
                      Reservado: <strong>{formatCurrency(club.reservedFunds)}</strong>
                    </span>
                  )}
                  <span>
                    Confiança: <strong>{club.boardConfidence}%</strong>
                  </span>
                </div>
              ) : room.phase !== 'LOBBY' ? (
                <p className="mt-0.5 text-xs font-bold opacity-95">
                  Acesse a aba &quot;Carreira &amp; Seleção&quot; para aceitar uma proposta de clube.
                </p>
              ) : null}
            </div>
          </div>

          <div className="flex items-center gap-2 flex-wrap">
            <button
              type="button"
              onClick={handleCopyCode}
              className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg bg-black/25 px-3 py-1.5 text-xs font-bold hover:bg-black/35 focus-visible:outline-2 focus-visible:outline-white cursor-pointer"
              title="Copiar código da sala"
            >
              {copied ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
              <span>{room.code}</span>
            </button>

            <span
              className="inline-flex items-center gap-1 rounded-lg bg-black/20 px-2.5 py-2 text-xs font-semibold"
              title={wsStatus === 'connected' ? 'Conectado' : 'Reconectando'}
            >
              {wsStatus === 'connected' ? (
                <Wifi className="h-3.5 w-3.5 text-emerald-300" />
              ) : (
                <WifiOff className="h-3.5 w-3.5 text-amber-300" />
              )}
            </span>

            {room.phase === 'BETWEEN_ROUNDS' && viewer && (
              <button
                type="button"
                onClick={() =>
                  onSend({ type: 'round:toggle_ready', ready: !viewer.ready })
                }
                title={
                  viewer.ready
                    ? 'Você já está pronto! Clique para cancelar.'
                    : 'Marcar que você está pronto para iniciar a rodada'
                }
                className={`inline-flex min-h-[44px] items-center gap-2 rounded-xl px-4 py-2 text-sm font-black shadow-md transition active:scale-95 cursor-pointer focus-visible:outline-2 focus-visible:outline-white ${
                  viewer.ready
                    ? 'bg-rose-600 text-white hover:bg-rose-500 ring-2 ring-rose-300/60'
                    : 'bg-emerald-500 text-slate-950 hover:bg-emerald-400'
                }`}
              >
                {viewer.ready ? (
                  <>
                    <span>Não Pronto</span>
                    <X className="h-4 w-4 stroke-[3]" />
                  </>
                ) : (
                  <>
                    <Check className="h-4 w-4 stroke-[3]" />
                    <span>PRONTO PARA JOGAR</span>
                  </>
                )}
              </button>
            )}

            <button
              type="button"
              onClick={onLeave}
              className="inline-flex min-h-[40px] items-center gap-1 rounded-lg bg-black/25 px-3 py-1.5 text-xs font-bold hover:bg-black/40 cursor-pointer"
              title="Sair da sala (seu save continua salvo)"
            >
              <LogOut className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">Sair</span>
            </button>
          </div>
        </div>
      </div>

      {/* Online managers status strip */}
      <div className="bg-slate-900/95 px-4 py-2 border-t border-slate-800/80">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-2 text-xs">
          <div className="flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center gap-1 text-slate-400 font-semibold">
              <Users className="h-3.5 w-3.5" />
              Técnicos:
            </span>
            {managersList.map((m) => {
              const mClub = m.clubId ? room.world.clubs[m.clubId] : undefined;
              const mNt = m.nationalTeamId
                ? room.world.nationalTeams?.[m.nationalTeamId]
                : undefined;
              return (
                <span
                  key={m.id}
                  className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 font-medium ${
                    m.ready
                      ? 'border-emerald-500/40 bg-emerald-500/15 text-emerald-300'
                      : m.connected
                        ? 'border-slate-700 bg-slate-800 text-slate-200'
                        : 'border-slate-800 bg-slate-900 text-slate-500'
                  }`}
                >
                  <span
                    className={`h-2 w-2 rounded-full ${
                      m.connected ? 'bg-emerald-400' : 'bg-slate-600'
                    }`}
                  />
                  <span>{m.name}</span>
                  {mClub && (
                    <span className="text-[11px] opacity-75">({mClub.shortName})</span>
                  )}
                  {mNt && (
                    <span className="text-[10px] text-amber-300 font-bold">
                      [{mNt.shortName}]
                    </span>
                  )}
                  {m.aiTakeover && (
                    <span className="text-[10px] uppercase text-amber-400">IA</span>
                  )}
                  {room.phase === 'BETWEEN_ROUNDS' && !m.aiTakeover && (
                    <span className="text-[10px] font-bold">
                      {m.ready ? '• Pronto' : '• Mexendo'}
                    </span>
                  )}
                </span>
              );
            })}
          </div>

          {viewer?.isHost && room.phase === 'BETWEEN_ROUNDS' && (
            <div className="flex flex-wrap items-center gap-2 relative">
              {/* Quick Simulate Menu (Host) */}
              <div className="relative">
                <button
                  type="button"
                  onClick={() => {
                    setSimMenuOpen((v) => !v);
                    setConfirmSimMode(null);
                  }}
                  className="inline-flex items-center gap-1 rounded-md border border-sky-500/40 bg-sky-500/15 px-2.5 py-1 text-[11px] font-bold text-sky-200 hover:bg-sky-500/25 cursor-pointer"
                  title="Simular rodada atual ou pular campeonatos inteiros (ex: Estaduais)"
                >
                  <FastForward className="h-3.5 w-3.5" />
                  Simular Rápido
                </button>

                {simMenuOpen && (
                  <div className="absolute right-0 mt-1.5 w-64 rounded-xl border border-slate-700 bg-slate-900 p-2 shadow-2xl z-50 space-y-1.5">
                    <div className="flex items-center justify-between px-1.5 pb-1 border-b border-slate-800">
                      <span className="text-[10px] font-black uppercase tracking-wider text-sky-300">
                        Simulação Rápida (Criador)
                      </span>
                      <button
                        type="button"
                        onClick={() => {
                          setSimMenuOpen(false);
                          setConfirmSimMode(null);
                        }}
                        className="text-slate-400 hover:text-white cursor-pointer"
                        aria-label="Fechar menu de simulação"
                      >
                        <X className="h-3.5 w-3.5" />
                      </button>
                    </div>

                    <button
                      type="button"
                      onClick={() => triggerQuickSim('CURRENT_ROUND', false)}
                      className="w-full rounded-lg bg-slate-800/80 hover:bg-slate-800 px-2.5 py-2 text-left transition cursor-pointer"
                    >
                      <p className="text-xs font-extrabold text-white">
                        ⚡ Simular esta rodada (R{room.world.currentRound})
                      </p>
                      <p className="text-[10px] text-slate-400">
                        Calcula os placares na hora sem abrir o telão ao vivo.
                      </p>
                    </button>

                    {isBrazilStatePhase && (
                      <button
                        type="button"
                        onClick={() => triggerQuickSim('SKIP_STATE', true)}
                        className={`w-full rounded-lg border px-2.5 py-2 text-left transition cursor-pointer ${
                          confirmSimMode === 'SKIP_STATE'
                            ? 'border-emerald-400 bg-emerald-500/25'
                            : 'border-emerald-500/40 bg-emerald-950/40 hover:bg-emerald-950/70'
                        }`}
                      >
                        <p className="text-xs font-extrabold text-emerald-300">
                          {confirmSimMode === 'SKIP_STATE'
                            ? 'Confirmar: Pular Estaduais agora?'
                            : '⏩ Pular Estaduais (ir p/ Brasileirão)'}
                        </p>
                        <p className="text-[10px] text-slate-300">
                          Simula até a R9 e vai direto para a 1ª rodada do Brasileirão.
                        </p>
                      </button>
                    )}

                    <button
                      type="button"
                      onClick={() => triggerQuickSim('NEXT_5_ROUNDS', true)}
                      className={`w-full rounded-lg px-2.5 py-2 text-left transition cursor-pointer ${
                        confirmSimMode === 'NEXT_5_ROUNDS'
                          ? 'bg-sky-500/25 border border-sky-400'
                          : 'bg-slate-800/80 hover:bg-slate-800'
                      }`}
                    >
                      <p className="text-xs font-extrabold text-sky-200">
                        {confirmSimMode === 'NEXT_5_ROUNDS'
                          ? 'Confirmar: Simular 5 rodadas?'
                          : '⏭️ Simular próximas 5 rodadas'}
                      </p>
                      <p className="text-[10px] text-slate-400">
                        Avança o calendário rapidamente mantendo tudo atualizado.
                      </p>
                    </button>

                    <button
                      type="button"
                      onClick={() => triggerQuickSim('REST_OF_SEASON', true)}
                      className={`w-full rounded-lg border px-2.5 py-2 text-left transition cursor-pointer ${
                        confirmSimMode === 'REST_OF_SEASON'
                          ? 'border-rose-400 bg-rose-500/25'
                          : 'border-rose-500/30 bg-rose-950/30 hover:bg-rose-950/50'
                      }`}
                    >
                      <p className="text-xs font-extrabold text-rose-200">
                        {confirmSimMode === 'REST_OF_SEASON'
                          ? 'Confirmar: Simular fim da temporada?'
                          : '🏁 Simular até o fim da temporada'}
                      </p>
                      <p className="text-[10px] text-slate-400">
                        Simula todas as rodadas restantes até a definição dos campeões.
                      </p>
                    </button>
                  </div>
                )}
              </div>

              {managersList.length > 1 && (
                <button
                  type="button"
                  onClick={() => onSend({ type: 'round:force_advance' })}
                  className="inline-flex items-center gap-1 rounded-md border border-amber-500/30 bg-amber-500/10 px-2.5 py-1 text-[11px] font-semibold text-amber-300 hover:bg-amber-500/20 cursor-pointer"
                  title="Iniciar rodada mesmo se algum técnico ainda não marcou Pronto"
                >
                  <ShieldAlert className="h-3 w-3" />
                  Forçar início da rodada
                </button>
              )}
            </div>
          )}
        </div>
      </div>
    </header>
  );
}
