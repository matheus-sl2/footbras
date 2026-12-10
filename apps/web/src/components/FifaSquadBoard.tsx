import {
  ArrowLeftRight,
  BookmarkCheck,
  Flame,
  FolderOpen,
  Smile,
  Wand2,
  X,
  Zap,
} from 'lucide-react';
import { useMemo, useState } from 'react';
import {
  FORMATION_LAYOUT,
  FORMATION_SLOTS,
  getPositionCompatibility,
} from '@footbras/engine';
import type {
  ClubTactics,
  Formation,
  MarkingStyle,
  Player,
  Position,
  TacticalStyle,
  TrainingFocus,
} from '@footbras/shared';
import {
  formatCurrency,
  POSITION_BADGE_CLASSES,
  TRAIT_LABELS,
} from '../lib/format';
import {
  computeEffectiveDelta,
  JerseyIcon,
  TacticalPitch,
} from './TacticalPitch';

type BoardSubTab = 'SQUAD' | 'FORMATIONS' | 'TACTICS' | 'ROLES';

const TRAINING_OPTIONS: Array<{
  value: TrainingFocus;
  label: string;
  badge: string;
  desc: string;
}> = [
  {
    value: 'EQUILIBRADO',
    label: 'Equilibrado',
    badge: 'Padrão',
    desc: 'Rotina balanceada sem bônus ou penalidades específicas.',
  },
  {
    value: 'FISICO',
    label: 'Recuperação Física',
    badge: '+12⚡/rodada',
    desc: 'Acelera a recuperação de energia de todo o elenco entre as partidas.',
  },
  {
    value: 'ATAQUE',
    label: 'Finalização & Ataque',
    badge: '+3% ATK',
    desc: 'Aumenta o poder ofensivo da equipe durante as partidas.',
  },
  {
    value: 'DEFESA',
    label: 'Compactação Defensiva',
    badge: '+3% DEF / +2% GOL',
    desc: 'Fortalece o sistema defensivo e o goleiro nos jogos.',
  },
  {
    value: 'JOVENS',
    label: 'Desenvolvimento de Jovens',
    badge: 'Sub-22 +OVR',
    desc: 'Aumenta a chance semanal de evolução de força e moral dos atletas Sub-22.',
  },
];

const FORMATIONS: Formation[] = [
  '4-4-2',
  '4-3-3',
  '3-5-2',
  '4-5-1',
  '5-3-2',
  '4-2-3-1',
];

const STYLES: Array<{ value: TacticalStyle; label: string; desc: string }> = [
  {
    value: 'DEFENSIVO',
    label: 'Defensivo',
    desc: 'Reforça zaga e goleiro, priorizando contra-ataques.',
  },
  {
    value: 'EQUILIBRADO',
    label: 'Equilibrado',
    desc: 'Distribuição balanceada entre ataque e defesa.',
  },
  {
    value: 'OFENSIVO',
    label: 'Ofensivo',
    desc: 'Pressiona no ataque e aumenta criação de chances.',
  },
];

const MARKINGS: Array<{ value: MarkingStyle; label: string; desc: string }> = [
  { value: 'LEVE', label: 'Leve', desc: 'Menos cartões e desgaste físico.' },
  { value: 'NORMAL', label: 'Normal', desc: 'Intensidade padrão de desarme.' },
  {
    value: 'PESADA',
    label: 'Pesada',
    desc: 'Mais firmeza defensiva, maior risco de faltas e cartões.',
  },
];

interface PlayerAttributes {
  pace: number;
  shooting: number;
  passing: number;
  dribbling: number;
  defending: number;
  physical: number;
}

function derivePlayerAttributes(p: Player): PlayerAttributes {
  const s = p.strength;
  const clamp = (v: number) => Math.max(28, Math.min(99, Math.round(v)));
  const has = (t: string) => p.traits.includes(t as Player['traits'][number]);
  const ageSpeed = p.age <= 24 ? 5 : p.age >= 33 ? -6 : 0;
  const agePhys = p.age >= 24 && p.age <= 31 ? 4 : p.age <= 19 ? -4 : 0;

  let pace = s + ageSpeed + (has('VELOCIDADE') ? 9 : 0);
  let shooting = s + (has('FINALIZACAO') ? 10 : 0) + (has('ESTRELA') ? 4 : 0);
  let passing = s + (has('PASSE') || has('ARMACAO') ? 9 : 0);
  let dribbling = s + (has('DRIBLE') ? 10 : 0) + (has('ESTRELA') ? 3 : 0);
  let defending = s + (has('DESARME') || has('DEFESA') ? 10 : 0);
  let physical = s + agePhys + (has('CABECEIO') ? 7 : 0);

  if (p.position === 'GOL') {
    pace -= 20;
    shooting -= 35;
    dribbling -= 24;
    passing -= 8;
    defending += 7;
    physical += 3;
  } else if (p.position === 'ZAG') {
    pace -= 6;
    shooting -= 24;
    dribbling -= 16;
    passing -= 5;
    defending += 7;
    physical += 6;
  } else if (p.position === 'LAT') {
    pace += 6;
    shooting -= 14;
    dribbling -= 2;
    passing += 2;
    defending += 3;
    physical += 1;
  } else if (p.position === 'MEI') {
    pace += 1;
    shooting -= 2;
    passing += 7;
    dribbling += 5;
    defending -= 6;
    physical -= 2;
  } else if (p.position === 'ATA') {
    pace += 5;
    shooting += 8;
    dribbling += 5;
    passing -= 4;
    defending -= 28;
    physical += 2;
  }

  return {
    pace: clamp(pace),
    shooting: clamp(shooting),
    passing: clamp(passing),
    dribbling: clamp(dribbling),
    defending: clamp(defending),
    physical: clamp(physical),
  };
}

function RadarHexagon({ attrs }: { attrs: PlayerAttributes }) {
  const values = [
    { label: 'RIT', val: attrs.pace, angle: -90 },
    { label: 'FIN', val: attrs.shooting, angle: -30 },
    { label: 'PAS', val: attrs.passing, angle: 30 },
    { label: 'DRI', val: attrs.dribbling, angle: 90 },
    { label: 'DEF', val: attrs.defending, angle: 150 },
    { label: 'FIS', val: attrs.physical, angle: 210 },
  ];

  const cx = 60;
  const cy = 54;
  const rMax = 34;

  const toPt = (deg: number, ratio: number) => {
    const rad = (deg * Math.PI) / 180;
    return `${(cx + Math.cos(rad) * rMax * ratio).toFixed(1)},${(
      cy +
      Math.sin(rad) * rMax * ratio
    ).toFixed(1)}`;
  };

  const polyPoints = values.map((v) => toPt(v.angle, v.val / 100)).join(' ');

  return (
    <svg viewBox="0 0 120 108" className="w-28 h-24 shrink-0" aria-hidden="true">
      {[1, 0.66, 0.33].map((ring) => (
        <polygon
          key={ring}
          points={values.map((v) => toPt(v.angle, ring)).join(' ')}
          fill="none"
          stroke="rgba(148,185,255,0.22)"
          strokeWidth="0.8"
        />
      ))}
      {values.map((v) => (
        <line
          key={v.label}
          x1={cx}
          y1={cy}
          x2={toPt(v.angle, 1).split(',')[0]}
          y2={toPt(v.angle, 1).split(',')[1]}
          stroke="rgba(148,185,255,0.16)"
          strokeWidth="0.7"
        />
      ))}
      <polygon
        points={polyPoints}
        fill="rgba(190,242,100,0.22)"
        stroke="#bef264"
        strokeWidth="1.8"
      />
      {values.map((v) => {
        const rad = (v.angle * Math.PI) / 180;
        const lx = cx + Math.cos(rad) * (rMax + 11);
        const ly = cy + Math.sin(rad) * (rMax + 10) + 3;
        return (
          <text
            key={v.label}
            x={lx}
            y={ly}
            textAnchor="middle"
            fill="#cbd5e1"
            fontSize="7.5"
            fontWeight="700"
          >
            {v.label}
          </text>
        );
      })}
    </svg>
  );
}

function MiniFormationPreview({
  formation,
  active,
}: {
  formation: Formation;
  active: boolean;
}) {
  const layout = FORMATION_LAYOUT[formation];
  return (
    <div
      className={`relative w-full aspect-[4/3] rounded-lg border overflow-hidden ${
        active
          ? 'border-lime-300 bg-[#102954]'
          : 'border-[#243b6b] bg-[#091733]'
      }`}
    >
      <div className="absolute inset-x-2 top-1/2 h-px bg-sky-300/20" />
      {layout.map((s) => (
        <span
          key={s.index}
          style={{ left: `${s.x}%`, top: `${s.y}%` }}
          className={`absolute -translate-x-1/2 -translate-y-1/2 h-2 w-2 rounded-full ${
            s.position === 'GOL'
              ? 'bg-emerald-400'
              : active
                ? 'bg-lime-300'
                : 'bg-sky-300'
          }`}
        />
      ))}
    </div>
  );
}

export interface FifaSquadBoardProps {
  mode: 'PREMATCH' | 'LIVE';
  tactics: ClubTactics;
  lineupIds: string[];
  benchIds: string[];
  reserveIds?: string[];
  players: Record<string, Player>;
  clubsMap?: Record<string, { name: string; shortName: string }>;
  primaryColor: string;
  secondaryColor: string;
  selectedPlayerId: string | null;
  yellowCardedIds?: string[];
  injuredIds?: string[];
  sentOffCount?: number;
  substitutionsMade?: number;
  maxSubstitutions?: number;
  errorMessage?: string | null;
  onSelectPlayer: (playerId: string | null) => void;
  onSwapOrSub: (idA: string, idB: string) => void;
  onMoveToSlot?: (playerId: string, targetSlotIndex: number) => void;
  onPromoteToOpenSlot?: (playerId: string, target: 'LINEUP' | 'BENCH') => void;
  onUpdateTactics: (partial: Partial<ClubTactics>) => void;
  onAutoLineup?: () => void;
  hasSavedPreset?: boolean;
  onSavePreset?: () => void;
  onLoadPreset?: () => void;
  trainingFocus?: TrainingFocus;
  captainId?: string | null;
  penaltyTakerId?: string | null;
  onSetTraining?: (focus: TrainingFocus) => void;
  onSetRoles?: (roles: { captainId?: string | null; penaltyTakerId?: string | null }) => void;
}

export function FifaSquadBoard({
  mode,
  tactics,
  lineupIds,
  benchIds,
  reserveIds = [],
  players,
  clubsMap,
  primaryColor,
  secondaryColor,
  selectedPlayerId,
  yellowCardedIds = [],
  injuredIds = [],
  sentOffCount = 0,
  substitutionsMade = 0,
  maxSubstitutions = 5,
  errorMessage,
  onSelectPlayer,
  onSwapOrSub,
  onMoveToSlot,
  onPromoteToOpenSlot,
  onUpdateTactics,
  onAutoLineup,
  hasSavedPreset = false,
  onSavePreset,
  onLoadPreset,
  trainingFocus = 'EQUILIBRADO',
  captainId = null,
  penaltyTakerId = null,
  onSetTraining,
  onSetRoles,
}: FifaSquadBoardProps) {
  const [subTab, setSubTab] = useState<BoardSubTab>('SQUAD');
  const [hoveredId, setHoveredId] = useState<string | null>(null);

  const layout = FORMATION_LAYOUT[tactics.formation];
  const slotsCount = FORMATION_SLOTS[tactics.formation];

  const lineupPlayers = lineupIds
    .map((id) => players[id])
    .filter((p): p is Player => Boolean(p));
  const benchPlayers = benchIds
    .map((id) => players[id])
    .filter((p): p is Player => Boolean(p));
  const reservePlayers = reserveIds
    .map((id) => players[id])
    .filter((p): p is Player => Boolean(p));

  const avgStrength =
    lineupPlayers.length > 0
      ? Math.round(
          lineupPlayers.reduce((sum, p) => sum + p.strength, 0) /
            lineupPlayers.length,
        )
      : 0;

  // Player shown in the FIFA Right-Side Inspector:
  // Hovered player if any, otherwise selected player, otherwise best starter (index 10 or 0)
  const inspectedId =
    hoveredId ?? selectedPlayerId ?? lineupIds[lineupIds.length - 1] ?? lineupIds[0] ?? null;
  const inspectedPlayer = inspectedId ? players[inspectedId] ?? null : null;
  const selectedPlayer = selectedPlayerId ? players[selectedPlayerId] ?? null : null;
  const comparingWithSelected = Boolean(
    selectedPlayer && inspectedPlayer && selectedPlayer.id !== inspectedPlayer.id,
  );

  const inspectedSlot = useMemo(() => {
    if (!inspectedPlayer) return null;
    const idx = lineupIds.indexOf(inspectedPlayer.id);
    return idx !== -1 ? layout[idx] ?? null : null;
  }, [inspectedPlayer, lineupIds, layout]);

  const inspectedAttrs = useMemo(
    () => (inspectedPlayer ? derivePlayerAttributes(inspectedPlayer) : null),
    [inspectedPlayer],
  );
  const selectedAttrs = useMemo(
    () => (selectedPlayer ? derivePlayerAttributes(selectedPlayer) : null),
    [selectedPlayer],
  );

  const isLiveSubDisabled = mode === 'LIVE' && substitutionsMade >= maxSubstitutions;

  const handleCardClick = (player: Player, group: 'BENCH' | 'RESERVE') => {
    const unavailable = player.suspendedMatches > 0 || player.injuredMatches > 0;
    // Block selecting unavailable players from Non-Listed Reserves, but allow clicking unavailable players already on BENCH to swap them out!
    if (unavailable && group === 'RESERVE') return;

    if (mode === 'PREMATCH' && lineupIds.length < 11 && onPromoteToOpenSlot) {
      onPromoteToOpenSlot(player.id, 'LINEUP');
      return;
    }

    if (!selectedPlayerId) {
      if (mode === 'LIVE' && isLiveSubDisabled) return;
      onSelectPlayer(player.id);
      return;
    }

    if (selectedPlayerId === player.id) {
      onSelectPlayer(null);
      return;
    }

    // If both are non-pitch in LIVE mode, switch selection
    if (mode === 'LIVE' && benchIds.includes(selectedPlayerId) && group === 'BENCH') {
      onSelectPlayer(player.id);
      return;
    }

    onSwapOrSub(selectedPlayerId, player.id);
  };

  const handlePitchClick = (slotIndex: number, targetPlayer: Player | null) => {
    if (!targetPlayer) {
      if (
        mode === 'LIVE' &&
        selectedPlayerId &&
        lineupIds.includes(selectedPlayerId) &&
        onMoveToSlot
      ) {
        onMoveToSlot(selectedPlayerId, slotIndex);
        return;
      }
      if (mode === 'PREMATCH' && selectedPlayerId && lineupIds.length < 11 && onPromoteToOpenSlot) {
        onPromoteToOpenSlot(selectedPlayerId, 'LINEUP');
      }
      return;
    }
    if (!selectedPlayerId) {
      onSelectPlayer(targetPlayer.id);
      return;
    }
    if (selectedPlayerId === targetPlayer.id) {
      onSelectPlayer(null);
      return;
    }
    onSwapOrSub(selectedPlayerId, targetPlayer.id);
  };

  const handlePitchDrop = (
    sourceId: string,
    slotIndex: number,
    targetPlayer: Player | null,
  ) => {
    if (!targetPlayer) {
      if (mode === 'LIVE' && lineupIds.includes(sourceId) && onMoveToSlot) {
        onMoveToSlot(sourceId, slotIndex);
        return;
      }
      if (mode === 'PREMATCH' && lineupIds.length < 11 && onPromoteToOpenSlot) {
        onPromoteToOpenSlot(sourceId, 'LINEUP');
      }
      return;
    }
    if (sourceId !== targetPlayer.id) {
      onSwapOrSub(sourceId, targetPlayer.id);
    }
  };

  const inspectedDelta = inspectedPlayer
    ? computeEffectiveDelta(inspectedPlayer, inspectedSlot?.position)
    : 0;
  const inspectedCompat =
    inspectedPlayer && inspectedSlot
      ? getPositionCompatibility(inspectedPlayer.position, inspectedSlot.position)
      : null;

  const statBars: Array<{
    key: keyof PlayerAttributes;
    label: string;
  }> = [
    { key: 'pace', label: 'Ritmo' },
    { key: 'shooting', label: 'Finalização' },
    { key: 'passing', label: 'Passe' },
    { key: 'dribbling', label: 'Drible' },
    { key: 'defending', label: 'Defesa' },
    { key: 'physical', label: 'Físico' },
  ];

  const moraleText = (m: number) =>
    m >= 82 ? 'Muito Feliz' : m >= 65 ? 'Satisfeito' : m >= 45 ? 'Neutro' : 'Insatisfeito';

  return (
    <div
      className="rounded-2xl border border-[#243b6b] overflow-hidden shadow-2xl"
      style={{
        background: 'linear-gradient(180deg, #0c1933 0%, #071126 100%)',
      }}
    >
      {/* FIFA Top Navigation Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#1f3560] bg-[#08132a]/90 px-4 pt-2.5">
        <div className="flex items-center gap-5">
          {(
            [
              { id: 'SQUAD', label: 'ELENCO' },
              { id: 'FORMATIONS', label: 'ESQUEMAS' },
              { id: 'TACTICS', label: 'TÁTICAS' },
              ...(mode === 'PREMATCH' && (onSetTraining || onSetRoles)
                ? [{ id: 'ROLES' as const, label: 'FUNÇÕES & TREINO' }]
                : []),
            ] as Array<{ id: BoardSubTab; label: string }>
          ).map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setSubTab(t.id)}
              className={`pb-2.5 text-xs sm:text-sm font-black tracking-wider uppercase transition cursor-pointer border-b-[3px] ${
                subTab === t.id
                  ? 'border-lime-300 text-lime-300'
                  : 'border-transparent text-slate-400 hover:text-white'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>

        <div className="flex items-center gap-2.5 pb-2 text-xs">
          <span className="rounded bg-[#11244a] border border-[#2a457a] px-2.5 py-1 font-black text-lime-300 tabular-nums">
            {tactics.formation} • {tactics.style}
          </span>
          <span className="rounded bg-[#11244a] border border-[#2a457a] px-2.5 py-1 font-black text-white tabular-nums">
            MÉDIA {avgStrength}
          </span>
          {mode === 'LIVE' ? (
            <span className="rounded bg-emerald-500/20 border border-emerald-400/40 px-2.5 py-1 font-black text-emerald-300 tabular-nums">
              SUBS {substitutionsMade}/{maxSubstitutions}
            </span>
          ) : (
            <div className="flex flex-wrap items-center gap-1.5">
              {onSavePreset && (
                <button
                  type="button"
                  onClick={onSavePreset}
                  className="inline-flex items-center gap-1 rounded-lg border border-sky-400/50 bg-sky-500/15 px-2.5 py-1 text-[11px] font-bold text-sky-200 hover:bg-sky-500/25 cursor-pointer"
                  title="Salvar a formação, titulares e banco atuais como padrão"
                >
                  <BookmarkCheck className="h-3.5 w-3.5" />
                  Salvar Padrão
                </button>
              )}
              {onLoadPreset && (
                <button
                  type="button"
                  disabled={!hasSavedPreset}
                  onClick={() => {
                    onSelectPlayer(null);
                    onLoadPreset();
                  }}
                  className="inline-flex items-center gap-1 rounded-lg border border-amber-400/50 bg-amber-500/15 px-2.5 py-1 text-[11px] font-bold text-amber-200 hover:bg-amber-500/25 disabled:opacity-35 disabled:cursor-not-allowed cursor-pointer"
                  title={
                    hasSavedPreset
                      ? 'Carregar sua escalação padrão salva'
                      : 'Salve uma escalação padrão primeiro'
                  }
                >
                  <FolderOpen className="h-3.5 w-3.5" />
                  Carregar Padrão
                </button>
              )}
              {onAutoLineup && (
                <button
                  type="button"
                  onClick={() => {
                    onSelectPlayer(null);
                    onAutoLineup();
                  }}
                  className="inline-flex items-center gap-1 rounded-lg bg-lime-300 px-2.5 py-1 text-[11px] font-black text-slate-950 hover:bg-lime-200 cursor-pointer"
                >
                  <Wand2 className="h-3.5 w-3.5" />
                  Auto-escalar
                </button>
              )}
            </div>
          )}
        </div>
      </div>

      {/* Active selection / error banners */}
      {selectedPlayer && (
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-lime-400/30 bg-lime-400/10 px-4 py-2 text-xs">
          <span className="font-bold text-lime-100">
            Selecionado:{' '}
            <span className="rounded bg-lime-300 px-1.5 py-0.5 font-black text-slate-950">
              {selectedPlayer.position} • {selectedPlayer.name} ({selectedPlayer.strength})
            </span>{' '}
            —{' '}
            {mode === 'LIVE'
              ? benchIds.includes(selectedPlayer.id)
                ? 'clique sobre um titular no campo para fazer a substituição.'
                : 'clique em outro titular ou em uma vaga vazia no campo (troca grátis), ou em um reserva abaixo (substituição).'
              : 'clique em qualquer posição no campo ou em outro jogador abaixo para trocar.'}
          </span>
          <button
            type="button"
            onClick={() => onSelectPlayer(null)}
            className="inline-flex items-center gap-1 rounded bg-[#14274e] px-2.5 py-1 text-[11px] font-bold text-slate-200 hover:bg-[#1e3769] cursor-pointer"
          >
            <X className="h-3 w-3" /> Cancelar
          </button>
        </div>
      )}

      {errorMessage && (
        <div
          role="alert"
          className="border-b border-rose-500/40 bg-rose-950/60 px-4 py-2 text-xs font-bold text-rose-200"
        >
          {errorMessage}
        </div>
      )}

      {/* MAIN FIFA 2-COLUMN BODY */}
      {subTab === 'SQUAD' && (
        <div className="grid gap-4 p-4 lg:grid-cols-12">
          {/* LEFT COLUMN: Tactical Pitch + Substitutes Grid + Reserves */}
          <div className="lg:col-span-7 space-y-4">
            {/* Quick Formation Switcher strip right above the pitch */}
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-1">
                {FORMATIONS.map((f) => (
                  <button
                    key={f}
                    type="button"
                    onClick={() => onUpdateTactics({ formation: f })}
                    className={`rounded-md px-2 py-1 text-[11px] font-black transition cursor-pointer ${
                      tactics.formation === f
                        ? 'bg-lime-300 text-slate-950 shadow'
                        : 'bg-[#102142] text-slate-300 hover:bg-[#193262]'
                    }`}
                  >
                    {f}
                  </button>
                ))}
              </div>
              <span className="text-[11px] text-slate-400">
                Clique ou arraste jogadores no campo
              </span>
            </div>

            <TacticalPitch
              formation={tactics.formation}
              lineupIds={lineupIds}
              players={players}
              primaryColor={primaryColor}
              secondaryColor={secondaryColor}
              selectedPlayerId={selectedPlayerId}
              hoveredPlayerId={hoveredId}
              captainId={captainId}
              yellowCardedIds={yellowCardedIds}
              injuredIds={injuredIds}
              sentOffCount={sentOffCount}
              onSlotClick={handlePitchClick}
              onSlotHover={(_idx, p) => setHoveredId(p?.id ?? null)}
              onDropPlayerOnSlot={handlePitchDrop}
            />

            {/* SUBSTITUTES (FIFA-style 4-column grid right below the pitch!) */}
            <div className="space-y-2">
              <div className="flex items-center justify-between border-b border-[#1f3560] pb-1">
                <h3 className="text-xs font-black tracking-wider uppercase text-lime-300">
                  RESERVAS ({benchPlayers.length}/{mode === 'LIVE' ? benchPlayers.length : 8})
                </h3>
                {mode === 'LIVE' && (
                  <span className="text-[11px] text-slate-400">
                    {isLiveSubDisabled
                      ? 'Limite de 5 substituições atingido'
                      : `Restam ${maxSubstitutions - substitutionsMade} substituição(ões)`}
                  </span>
                )}
              </div>

              {benchPlayers.length === 0 && !(mode === 'PREMATCH' && onPromoteToOpenSlot) ? (
                <p className="rounded-lg bg-[#0a1834] border border-[#1d3159] p-3 text-center text-xs text-slate-400">
                  Sem jogadores no banco de reservas.
                </p>
              ) : (
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                  {benchPlayers.map((p) => {
                    const isSelected = selectedPlayerId === p.id;
                    const delta = computeEffectiveDelta(p);
                    const disabled = mode === 'LIVE' && isLiveSubDisabled;
                    return (
                      <button
                        key={p.id}
                        type="button"
                        draggable={!disabled}
                        disabled={disabled}
                        onMouseEnter={() => setHoveredId(p.id)}
                        onFocus={() => setHoveredId(p.id)}
                        onDragStart={(e) => {
                          if (disabled) return;
                          e.dataTransfer.setData('text/plain', p.id);
                          e.dataTransfer.effectAllowed = 'move';
                        }}
                        onDragOver={(e) => {
                          if (mode !== 'PREMATCH') return;
                          e.preventDefault();
                          e.dataTransfer.dropEffect = 'move';
                        }}
                        onDrop={(e) => {
                          if (mode !== 'PREMATCH') return;
                          e.preventDefault();
                          const sourceId = e.dataTransfer.getData('text/plain');
                          if (sourceId && sourceId !== p.id) {
                            onSwapOrSub(sourceId, p.id);
                          }
                        }}
                        onClick={() => handleCardClick(p, 'BENCH')}
                        className={`flex flex-col justify-between rounded-lg border p-2 text-left transition disabled:opacity-40 cursor-pointer ${
                          isSelected
                            ? 'border-lime-300 bg-lime-300/15 ring-1 ring-lime-300'
                            : selectedPlayerId && !disabled
                              ? 'border-sky-400/50 bg-[#0d1f42] hover:border-lime-300'
                              : 'border-[#1d325b] bg-[#0a1834] hover:border-sky-400/60'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-1">
                          <div className="flex items-center gap-1">
                            <span
                              className={`rounded border px-1 py-0.5 text-[9px] font-black ${POSITION_BADGE_CLASSES[p.position]}`}
                            >
                              {p.position}
                            </span>
                            <JerseyIcon
                              primaryColor={primaryColor}
                              secondaryColor={secondaryColor}
                              isGoalkeeper={p.position === 'GOL'}
                              size={24}
                            />
                          </div>
                          <div className="text-right leading-none">
                            <span
                              className={`block text-[9px] font-black tabular-nums ${
                                delta >= 0 ? 'text-lime-400' : 'text-rose-400'
                              }`}
                            >
                              {delta >= 0 ? `+${delta}` : delta}
                            </span>
                            <span className="text-sm font-black text-white tabular-nums">
                              {p.strength}
                            </span>
                          </div>
                        </div>

                        <div className="mt-1.5 h-[3px] w-full rounded-full bg-slate-900 overflow-hidden">
                          <div
                            className={`h-full ${
                              p.energy >= 70
                                ? 'bg-emerald-400'
                                : p.energy >= 45
                                  ? 'bg-amber-400'
                                  : 'bg-rose-500'
                            }`}
                            style={{ width: `${Math.round(p.energy)}%` }}
                          />
                        </div>

                        <p
                          className={`mt-1 truncate text-[11px] font-extrabold ${
                            isSelected ? 'text-lime-300' : 'text-slate-100'
                          }`}
                        >
                          {p.name}
                        </p>
                        {(p.suspendedMatches > 0 || p.injuredMatches > 0) && (
                          <span className="mt-0.5 inline-block rounded bg-rose-600/90 px-1.5 py-0.5 text-[9px] font-black text-white">
                            {p.suspendedMatches > 0
                              ? `SUSP (${p.suspendedMatches}j)`
                              : `LES (${p.injuredMatches}j)`}
                          </span>
                        )}
                      </button>
                    );
                  })}

                  {/* Open bench slot when bench has fewer than 8 players in PREMATCH */}
                  {mode === 'PREMATCH' && benchPlayers.length < 8 && onPromoteToOpenSlot && (
                    <button
                      type="button"
                      onDragOver={(e) => {
                        e.preventDefault();
                        e.dataTransfer.dropEffect = 'move';
                      }}
                      onDrop={(e) => {
                        e.preventDefault();
                        const sourceId = e.dataTransfer.getData('text/plain');
                        if (sourceId && reserveIds.includes(sourceId)) {
                          onPromoteToOpenSlot(sourceId, 'BENCH');
                        }
                      }}
                      onClick={() => {
                        if (selectedPlayerId && reserveIds.includes(selectedPlayerId)) {
                          onPromoteToOpenSlot(selectedPlayerId, 'BENCH');
                        }
                      }}
                      className={`flex flex-col items-center justify-center rounded-lg border-2 border-dashed p-2 text-center min-h-[76px] transition ${
                        selectedPlayerId && reserveIds.includes(selectedPlayerId)
                          ? 'border-lime-300 bg-lime-300/15 text-lime-200 cursor-pointer hover:bg-lime-300/25'
                          : 'border-[#243b6b] bg-[#08142c]/70 text-slate-400'
                      }`}
                    >
                      <span className="text-sm font-black">+ Vaga</span>
                      <span className="text-[10px]">
                        {selectedPlayerId && reserveIds.includes(selectedPlayerId)
                          ? 'Clique p/ colocar no banco'
                          : 'Arraste um não relacionado'}
                      </span>
                    </button>
                  )}
                </div>
              )}
            </div>

            {/* NON-LISTED RESERVES (only in PREMATCH mode) */}
            {mode === 'PREMATCH' && reservePlayers.length > 0 && (
              <div className="space-y-2 pt-1">
                <div className="flex items-center justify-between border-b border-[#1f3560] pb-1">
                  <h3 className="text-xs font-black tracking-wider uppercase text-slate-400">
                    NÃO RELACIONADOS ({reservePlayers.length})
                  </h3>
                  <span className="text-[10px] text-slate-400">
                    Clique ou arraste para o campo ou reservas
                  </span>
                </div>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5 max-h-[220px] overflow-y-auto pr-1">
                  {reservePlayers.map((p) => {
                    const unavailable = p.suspendedMatches > 0 || p.injuredMatches > 0;
                    const isSelected = selectedPlayerId === p.id;
                    return (
                      <button
                        key={p.id}
                        type="button"
                        draggable={!unavailable}
                        disabled={unavailable}
                        onMouseEnter={() => setHoveredId(p.id)}
                        onFocus={() => setHoveredId(p.id)}
                        onDragStart={(e) => {
                          if (unavailable) return;
                          e.dataTransfer.setData('text/plain', p.id);
                          e.dataTransfer.effectAllowed = 'move';
                        }}
                        onClick={() => handleCardClick(p, 'RESERVE')}
                        className={`rounded-lg border px-2 py-1.5 text-left transition ${
                          unavailable
                            ? 'opacity-45 border-rose-500/30 bg-rose-950/20 cursor-not-allowed'
                            : isSelected
                              ? 'border-lime-300 bg-lime-300/15 cursor-pointer'
                              : 'border-[#1a2c50] bg-[#08142c] hover:border-sky-400/60 cursor-pointer'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-1">
                          <span
                            className={`rounded border px-1 py-0.5 text-[9px] font-black ${POSITION_BADGE_CLASSES[p.position]}`}
                          >
                            {p.position}
                          </span>
                          <span className="text-xs font-black text-emerald-400 tabular-nums">
                            {p.strength}
                          </span>
                        </div>
                        <p className="mt-1 truncate text-[11px] font-bold text-slate-200">
                          {p.name}
                        </p>
                        {!unavailable && benchPlayers.length < 8 && onPromoteToOpenSlot && (
                          <span
                            role="button"
                            tabIndex={0}
                            onClick={(e) => {
                              e.stopPropagation();
                              onPromoteToOpenSlot(p.id, 'BENCH');
                            }}
                            onKeyDown={(e) => {
                              if (e.key === 'Enter' || e.key === ' ') {
                                e.preventDefault();
                                e.stopPropagation();
                                onPromoteToOpenSlot(p.id, 'BENCH');
                              }
                            }}
                            className="mt-1 inline-block rounded bg-emerald-500/20 border border-emerald-400/40 px-1.5 py-0.5 text-[9px] font-black text-emerald-300 hover:bg-emerald-500/35"
                          >
                            + Banco
                          </span>
                        )}
                        {unavailable && (
                          <span className="block text-[9px] font-bold text-rose-300">
                            {p.injuredMatches > 0
                              ? `Lesionado (${p.injuredMatches}j)`
                              : `Suspenso (${p.suspendedMatches}j)`}
                          </span>
                        )}
                      </button>
                    );
                  })}
                </div>
              </div>
            )}
          </div>

          {/* RIGHT COLUMN: FIFA PLAYER INFO / COMPARISON PANEL */}
          <aside className="lg:col-span-5 rounded-xl border border-[#1f3560] bg-[#091630]/95 p-4 flex flex-col justify-between space-y-4 h-fit">
            {inspectedPlayer && inspectedAttrs ? (
              <>
                {/* Top Hero: Position + Jersey + OVR + Radar */}
                <div className="flex items-center justify-between gap-3 border-b border-[#1c325c] pb-3">
                  <div className="flex items-center gap-3 min-w-0">
                    <div className="flex flex-col items-center">
                      <span
                        className={`rounded border px-1.5 py-0.5 text-[10px] font-black ${POSITION_BADGE_CLASSES[inspectedPlayer.position]}`}
                      >
                        {inspectedSlot ? inspectedSlot.roleLabel : inspectedPlayer.position}
                      </span>
                      <div className="mt-1">
                        <JerseyIcon
                          primaryColor={primaryColor}
                          secondaryColor={secondaryColor}
                          isGoalkeeper={inspectedPlayer.position === 'GOL'}
                          size={44}
                        />
                      </div>
                    </div>

                    <div className="min-w-0">
                      <div className="flex items-baseline gap-1.5">
                        <span className="text-3xl font-black text-white tabular-nums leading-none">
                          {inspectedPlayer.strength}
                        </span>
                        <span
                          className={`text-sm font-black tabular-nums ${
                            inspectedDelta >= 0 ? 'text-lime-400' : 'text-rose-400'
                          }`}
                        >
                          {inspectedDelta >= 0 ? `+${inspectedDelta}` : inspectedDelta}
                        </span>
                      </div>
                      <h3 className="mt-1 text-base font-black text-white truncate">
                        {inspectedPlayer.name}
                      </h3>
                      <div className="flex flex-wrap items-center gap-1 mt-0.5">
                        <span className="text-[11px] text-slate-400">
                          {inspectedPlayer.age} anos • {inspectedPlayer.nationality || 'BR'}
                        </span>
                        {inspectedPlayer.loan && (
                          <span className="rounded bg-indigo-500/25 px-1.5 py-0.5 text-[9px] font-bold text-indigo-200">
                            EMP {clubsMap?.[inspectedPlayer.loan.parentClubId]?.shortName ?? ''}
                          </span>
                        )}
                        {inspectedPlayer.isYouthAcademy && (
                          <span className="rounded bg-cyan-500/20 px-1.5 py-0.5 text-[9px] font-bold text-cyan-300">
                            Base
                          </span>
                        )}
                      </div>
                    </div>
                  </div>

                  <RadarHexagon attrs={inspectedAttrs} />
                </div>

                {/* Section Divider Title (FIFA lime uppercase header!) */}
                <div className="text-center">
                  <p className="text-xs font-black tracking-widest uppercase text-lime-300">
                    {comparingWithSelected
                      ? `COMPARAÇÃO: ${inspectedPlayer.name} vs ${selectedPlayer!.name}`
                      : 'INFORMAÇÕES DO JOGADOR'}
                  </p>
                </div>

                {/* Core Status Rows (Position, Fitness, Morale, Season Stats) */}
                <div className="space-y-1.5 text-xs border-b border-[#1c325c] pb-3">
                  <div className="grid grid-cols-2 items-center">
                    <span className="font-bold text-white text-right pr-4">
                      {inspectedSlot
                        ? `${inspectedSlot.roleLabel} ◄ ${inspectedPlayer.position}`
                        : inspectedPlayer.position}
                      {inspectedCompat && inspectedCompat.fit !== 'NATURAL' && (
                        <span
                          className={`ml-1.5 text-[10px] font-black ${
                            inspectedCompat.fit === 'OUT_OF_POS'
                              ? 'text-rose-400'
                              : 'text-amber-300'
                          }`}
                        >
                          ({Math.round(inspectedCompat.factor * 100)}%)
                        </span>
                      )}
                    </span>
                    <span className="text-slate-400">Posição</span>
                  </div>

                  <div className="grid grid-cols-2 items-center">
                    <span className="inline-flex items-center justify-end gap-1 pr-4 font-black text-lime-300 tabular-nums">
                      {Math.round(inspectedPlayer.energy)}
                      <Zap className="h-3.5 w-3.5" />
                    </span>
                    <span className="text-slate-400">Energia</span>
                  </div>

                  <div className="grid grid-cols-2 items-center">
                    <span className="inline-flex items-center justify-end gap-1 pr-4 font-bold text-emerald-300">
                      {moraleText(inspectedPlayer.morale)}
                      <Smile className="h-3.5 w-3.5" />
                    </span>
                    <span className="text-slate-400">Moral</span>
                  </div>

                  <div className="grid grid-cols-2 items-center">
                    <span className="inline-flex items-center justify-end gap-1 pr-4 font-bold text-slate-200 tabular-nums">
                      {inspectedPlayer.goalsSeason}G / {inspectedPlayer.assistsSeason}A
                      <Flame className="h-3.5 w-3.5 text-amber-400" />
                    </span>
                    <span className="text-slate-400">Temporada</span>
                  </div>

                  {mode === 'PREMATCH' && (
                    <div className="grid grid-cols-2 items-center">
                      <span className="text-right pr-4 font-bold text-slate-200 tabular-nums">
                        {formatCurrency(inspectedPlayer.salary)}
                      </span>
                      <span className="text-slate-400">Salário / mês</span>
                    </div>
                  )}
                </div>

                {/* 6 FIFA Colored Attribute Bars + Comparison Diff */}
                <div className="space-y-2">
                  {statBars.map((bar) => {
                    const val = inspectedAttrs[bar.key];
                    const diff =
                      comparingWithSelected && selectedAttrs
                        ? val - selectedAttrs[bar.key]
                        : null;
                    const barColor =
                      val >= 80
                        ? 'bg-emerald-400'
                        : val >= 68
                          ? 'bg-lime-400'
                          : val >= 55
                            ? 'bg-amber-400'
                            : 'bg-rose-500';
                    return (
                      <div
                        key={bar.key}
                        className="grid grid-cols-[1fr_56px_88px] items-center gap-2 text-xs"
                      >
                        <div className="h-2 w-full rounded-full bg-[#13254a] overflow-hidden flex justify-end">
                          <div
                            className={`h-full rounded-full transition-all ${barColor}`}
                            style={{ width: `${val}%` }}
                          />
                        </div>
                        <div className="flex items-center gap-1 font-black tabular-nums">
                          <span className="text-white">{val}</span>
                          {diff !== null && diff !== 0 && (
                            <span
                              className={`text-[10px] ${
                                diff > 0 ? 'text-lime-400' : 'text-rose-400'
                              }`}
                            >
                              {diff > 0 ? `+${diff}` : diff}
                            </span>
                          )}
                        </div>
                        <span className="text-slate-300 font-semibold">{bar.label}</span>
                      </div>
                    );
                  })}
                </div>

                {/* Traits */}
                <div className="flex flex-wrap gap-1.5 pt-2 border-t border-[#1c325c]">
                  {inspectedPlayer.traits.map((t) => (
                    <span
                      key={t}
                      className="rounded-md border border-lime-300/30 bg-lime-300/10 px-2 py-0.5 text-[10px] font-extrabold text-lime-200"
                    >
                      ★ {TRAIT_LABELS[t]}
                    </span>
                  ))}
                </div>
              </>
            ) : (
              <p className="text-center text-xs text-slate-400 py-10">
                Passe o mouse ou clique em um jogador para ver seus detalhes.
              </p>
            )}
          </aside>
        </div>
      )}

      {/* FORMATIONS TAB (Visual Mini-Pitches like FIFA) */}
      {subTab === 'FORMATIONS' && (
        <div className="p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-sm font-black uppercase tracking-wider text-lime-300">
                Escolha o Esquema Tático
              </h3>
              <p className="text-xs text-slate-400">
                {mode === 'LIVE'
                  ? 'Ao trocar de esquema durante a partida, seus 11 jogadores em campo se reposicionam automaticamente.'
                  : 'Ao trocar de esquema, o time é ajustado automaticamente para as posições ideais.'}
              </p>
            </div>
            <span className="text-xs font-bold text-slate-300">
              Atual ({tactics.formation}): {slotsCount.GOL} GOL • {slotsCount.LAT} LAT • {slotsCount.ZAG} ZAG • {slotsCount.MEI} MEI • {slotsCount.ATA} ATA
            </span>
          </div>

          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {FORMATIONS.map((f) => {
              const active = tactics.formation === f;
              const cnt = FORMATION_SLOTS[f];
              return (
                <button
                  key={f}
                  type="button"
                  onClick={() => {
                    onUpdateTactics({ formation: f });
                    setSubTab('SQUAD');
                  }}
                  className={`rounded-xl border p-3 text-left space-y-2.5 transition cursor-pointer ${
                    active
                      ? 'border-lime-300 bg-lime-300/10 ring-1 ring-lime-300'
                      : 'border-[#1f3560] bg-[#0a1834] hover:border-sky-400/70'
                  }`}
                >
                  <div className="flex items-center justify-between">
                    <span
                      className={`text-base font-black ${
                        active ? 'text-lime-300' : 'text-white'
                      }`}
                    >
                      {f}
                    </span>
                    {active && (
                      <span className="rounded bg-lime-300 px-2 py-0.5 text-[10px] font-black text-slate-950">
                        ATIVO
                      </span>
                    )}
                  </div>
                  <MiniFormationPreview formation={f} active={active} />
                  <p className="text-[11px] text-slate-400">
                    {cnt.ZAG + cnt.LAT} Def • {cnt.MEI} Meio • {cnt.ATA} Ataque
                  </p>
                </button>
              );
            })}
          </div>
        </div>
      )}

      {/* TACTICS TAB */}
      {subTab === 'TACTICS' && (
        <div className="p-5 grid gap-5 md:grid-cols-2">
          <div className="space-y-3">
            <h3 className="flex items-center gap-2 text-xs font-black uppercase tracking-wider text-lime-300">
              <ArrowLeftRight className="h-4 w-4" />
              Postura de Jogo
            </h3>
            <div className="space-y-2">
              {STYLES.map((s) => {
                const active = tactics.style === s.value;
                return (
                  <button
                    key={s.value}
                    type="button"
                    onClick={() => onUpdateTactics({ style: s.value })}
                    className={`w-full rounded-xl border p-3 text-left transition cursor-pointer ${
                      active
                        ? 'border-lime-300 bg-lime-300/15'
                        : 'border-[#1f3560] bg-[#0a1834] hover:border-sky-400/60'
                    }`}
                  >
                    <p
                      className={`text-sm font-black ${
                        active ? 'text-lime-300' : 'text-white'
                      }`}
                    >
                      {s.label}
                    </p>
                    <p className="text-xs text-slate-400 mt-0.5">{s.desc}</p>
                  </button>
                );
              })}
            </div>
          </div>

          <div className="space-y-3">
            <h3 className="text-xs font-black uppercase tracking-wider text-sky-300">
              Intensidade de Marcação
            </h3>
            <div className="space-y-2">
              {MARKINGS.map((m) => {
                const active = tactics.marking === m.value;
                return (
                  <button
                    key={m.value}
                    type="button"
                    onClick={() => onUpdateTactics({ marking: m.value })}
                    className={`w-full rounded-xl border p-3 text-left transition cursor-pointer ${
                      active
                        ? 'border-sky-400 bg-sky-500/15'
                        : 'border-[#1f3560] bg-[#0a1834] hover:border-sky-400/60'
                    }`}
                  >
                    <p
                      className={`text-sm font-black ${
                        active ? 'text-sky-300' : 'text-white'
                      }`}
                    >
                      {m.label}
                    </p>
                    <p className="text-xs text-slate-400 mt-0.5">{m.desc}</p>
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {/* ROLES & WEEKLY TRAINING TAB */}
      {subTab === 'ROLES' && mode === 'PREMATCH' && (
        <div className="p-5 grid gap-6 lg:grid-cols-2">
          {/* Captain & Penalty Taker */}
          <div className="space-y-4">
            <h3 className="text-xs font-black uppercase tracking-wider text-lime-300">
              Funções em Campo
            </h3>

            <div className="rounded-xl border border-[#1f3560] bg-[#0a1834] p-4 space-y-3">
              <div>
                <label className="block text-xs font-bold text-amber-300 mb-1">
                  © Capitão da Equipe
                </label>
                <p className="text-[11px] text-slate-400 mb-2">
                  Quando escalado em campo, garante +1,8% de força coletiva (+2,5% se tiver a característica Estrela).
                </p>
                <select
                  value={captainId ?? ''}
                  onChange={(e) =>
                    onSetRoles?.({ captainId: e.target.value || null })
                  }
                  className="w-full min-h-[40px] rounded-lg border border-[#2a457a] bg-[#071126] px-3 text-sm font-bold text-white focus:border-lime-300 focus:outline-none"
                >
                  <option value="">Sem capitão definido</option>
                  {[...lineupPlayers, ...benchPlayers, ...reservePlayers].map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.position} • {p.name} (OVR {p.strength}
                      {p.traits.includes('ESTRELA') ? ' ★' : ''})
                    </option>
                  ))}
                </select>
              </div>

              <div className="pt-2 border-t border-[#1c3057]">
                <label className="block text-xs font-bold text-sky-300 mb-1">
                  ⚽ Cobrador Oficial de Pênaltis
                </label>
                <p className="text-[11px] text-slate-400 mb-2">
                  Abre a série nas disputas de pênaltis em mata-matas com +6% de precisão extra.
                </p>
                <select
                  value={penaltyTakerId ?? ''}
                  onChange={(e) =>
                    onSetRoles?.({ penaltyTakerId: e.target.value || null })
                  }
                  className="w-full min-h-[40px] rounded-lg border border-[#2a457a] bg-[#071126] px-3 text-sm font-bold text-white focus:border-sky-400 focus:outline-none"
                >
                  <option value="">Automático (melhor atacante)</option>
                  {[...lineupPlayers, ...benchPlayers, ...reservePlayers].map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.position} • {p.name} (OVR {p.strength}
                      {p.traits.includes('FINALIZACAO') ? ' 🎯' : ''})
                    </option>
                  ))}
                </select>
              </div>
            </div>
          </div>

          {/* Weekly Training Focus */}
          <div className="space-y-3">
            <h3 className="text-xs font-black uppercase tracking-wider text-sky-300">
              Foco de Treino Semanal
            </h3>
            <div className="space-y-2">
              {TRAINING_OPTIONS.map((opt) => {
                const active = trainingFocus === opt.value;
                return (
                  <button
                    key={opt.value}
                    type="button"
                    onClick={() => onSetTraining?.(opt.value)}
                    className={`w-full rounded-xl border p-3 text-left transition cursor-pointer ${
                      active
                        ? 'border-lime-300 bg-lime-300/15'
                        : 'border-[#1f3560] bg-[#0a1834] hover:border-sky-400/60'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span
                        className={`text-sm font-black ${
                          active ? 'text-lime-300' : 'text-white'
                        }`}
                      >
                        {opt.label}
                      </span>
                      <span className="rounded bg-[#11244a] border border-[#2a457a] px-2 py-0.5 text-[10px] font-black text-sky-200">
                        {opt.badge}
                      </span>
                    </div>
                    <p className="text-xs text-slate-400 mt-0.5">{opt.desc}</p>
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
