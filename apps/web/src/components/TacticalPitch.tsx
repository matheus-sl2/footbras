import { useState } from 'react';
import {
  FORMATION_LAYOUT,
  getPositionCompatibility,
} from '@footbras/engine';
import type { Formation, Player } from '@footbras/shared';

interface TacticalPitchProps {
  formation: Formation;
  lineupIds: string[];
  players: Record<string, Player>;
  primaryColor: string;
  secondaryColor: string;
  selectedPlayerId: string | null;
  hoveredPlayerId?: string | null;
  captainId?: string | null;
  yellowCardedIds?: string[];
  injuredIds?: string[];
  sentOffCount?: number;
  onSlotClick: (slotIndex: number, player: Player | null) => void;
  onSlotHover?: (slotIndex: number, player: Player | null) => void;
  onDropPlayerOnSlot?: (
    sourcePlayerId: string,
    targetSlotIndex: number,
    targetPlayer: Player | null,
  ) => void;
}

function shortPlayerName(name: string): string {
  const parts = name.trim().split(/\s+/);
  if (parts.length === 1) return parts[0]!.slice(0, 12);
  const first = parts[0]!;
  const last = parts[parts.length - 1]!;
  if (last.length <= 11 && !['Júnior', 'Junior', 'Filho', 'Neto'].includes(last)) {
    return last;
  }
  return `${first.slice(0, 1)}. ${last}`.slice(0, 13);
}

export function JerseyIcon({
  primaryColor,
  secondaryColor,
  isGoalkeeper = false,
  size = 38,
}: {
  primaryColor: string;
  secondaryColor: string;
  isGoalkeeper?: boolean;
  size?: number;
}) {
  const bodyColor = isGoalkeeper ? '#16a34a' : primaryColor;
  const accentColor = isGoalkeeper ? '#0f172a' : secondaryColor;
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 48 48"
      aria-hidden="true"
      className="drop-shadow-[0_3px_5px_rgba(0,0,0,0.65)] shrink-0"
    >
      {/* Jersey silhouette */}
      <path
        d="M15 7 L20 5 C22 8 26 8 28 5 L33 7 L43 15 L38 23 L33 19 L33 43 L15 43 L15 19 L10 23 L5 15 Z"
        fill={bodyColor}
        stroke="rgba(255,255,255,0.45)"
        strokeWidth="1.4"
        strokeLinejoin="round"
      />
      {/* Center vertical stripe */}
      <rect x="21.5" y="9" width="5" height="33.5" fill={accentColor} opacity="0.9" />
      {/* Collar accent */}
      <path
        d="M19.5 6 C22 10 26 10 28.5 6"
        fill="none"
        stroke={accentColor}
        strokeWidth="2.2"
        strokeLinecap="round"
      />
      {/* Sleeve trim */}
      <path d="M7.5 19.5 L11.5 22.5" stroke={accentColor} strokeWidth="2" />
      <path d="M40.5 19.5 L36.5 22.5" stroke={accentColor} strokeWidth="2" />
    </svg>
  );
}

export function computeEffectiveDelta(
  player: Player,
  slotPosition?: Player['position'],
): number {
  const energyBonus = player.energy >= 85 ? 2 : player.energy >= 65 ? 0 : player.energy >= 45 ? -2 : -5;
  const moraleBonus = player.morale >= 80 ? 2 : player.morale >= 60 ? 0 : -2;
  if (!slotPosition) return energyBonus + moraleBonus;
  const compat = getPositionCompatibility(player.position, slotPosition);
  if (compat.fit === 'NATURAL') return energyBonus + moraleBonus;
  if (compat.fit === 'ADAPTED') return -Math.max(2, Math.round(player.strength * 0.06));
  return -Math.max(8, Math.round(player.strength * (1 - compat.factor)));
}

export function TacticalPitch({
  formation,
  lineupIds,
  players,
  primaryColor,
  secondaryColor,
  selectedPlayerId,
  hoveredPlayerId = null,
  captainId = null,
  yellowCardedIds = [],
  injuredIds = [],
  sentOffCount = 0,
  onSlotClick,
  onSlotHover,
  onDropPlayerOnSlot,
}: TacticalPitchProps) {
  const [dragOverSlot, setDragOverSlot] = useState<number | null>(null);
  const layout = FORMATION_LAYOUT[formation];
  const yellowSet = new Set(yellowCardedIds);
  const injuredSet = new Set(injuredIds);

  return (
    <div
      className="relative w-full aspect-[16/11.2] min-h-[300px] sm:min-h-[340px] rounded-xl border border-[#243b6b]/80 overflow-hidden select-none shadow-2xl"
      style={{
        background:
          'radial-gradient(ellipse at 50% 45%, #10254a 0%, #0a1936 62%, #071229 100%)',
      }}
    >
      {/* FIFA-style blueprint tactical pitch lines */}
      <svg
        viewBox="0 0 160 112"
        preserveAspectRatio="none"
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 h-full w-full"
      >
        {/* Subtle horizontal pitch bands */}
        <rect x="0" y="0" width="160" height="22.4" fill="rgba(59,130,246,0.035)" />
        <rect x="0" y="44.8" width="160" height="22.4" fill="rgba(59,130,246,0.035)" />
        <rect x="0" y="89.6" width="160" height="22.4" fill="rgba(59,130,246,0.035)" />

        {/* Outer line */}
        <rect
          x="5"
          y="4"
          width="150"
          height="104"
          fill="none"
          stroke="rgba(148,185,255,0.28)"
          strokeWidth="0.7"
        />
        {/* Halfway line */}
        <line
          x1="5"
          y1="56"
          x2="155"
          y2="56"
          stroke="rgba(148,185,255,0.24)"
          strokeWidth="0.7"
        />
        {/* Center circle */}
        <circle
          cx="80"
          cy="56"
          r="15"
          fill="none"
          stroke="rgba(148,185,255,0.24)"
          strokeWidth="0.7"
        />
        <circle cx="80" cy="56" r="1.2" fill="rgba(148,185,255,0.35)" />

        {/* Top penalty area (Attack) */}
        <rect
          x="44"
          y="4"
          width="72"
          height="18"
          fill="none"
          stroke="rgba(148,185,255,0.24)"
          strokeWidth="0.7"
        />
        <rect
          x="62"
          y="4"
          width="36"
          height="7"
          fill="none"
          stroke="rgba(148,185,255,0.24)"
          strokeWidth="0.7"
        />
        <path
          d="M 67 22 A 14 14 0 0 0 93 22"
          fill="none"
          stroke="rgba(148,185,255,0.24)"
          strokeWidth="0.7"
        />

        {/* Bottom penalty area (Defense / Goalkeeper) */}
        <rect
          x="44"
          y="90"
          width="72"
          height="18"
          fill="none"
          stroke="rgba(148,185,255,0.28)"
          strokeWidth="0.7"
        />
        <rect
          x="62"
          y="101"
          width="36"
          height="7"
          fill="none"
          stroke="rgba(148,185,255,0.28)"
          strokeWidth="0.7"
        />
        <path
          d="M 67 90 A 14 14 0 0 1 93 90"
          fill="none"
          stroke="rgba(148,185,255,0.28)"
          strokeWidth="0.7"
        />
      </svg>

      {/* Top-left formation pill */}
      <div className="pointer-events-none absolute top-2 left-2.5 rounded bg-[#0c1d3d]/90 border border-[#35548c]/60 px-2 py-0.5 text-[10px] font-black tracking-wider text-lime-300">
        {formation}
      </div>

      {sentOffCount > 0 && (
        <div className="pointer-events-none absolute top-2 right-2.5 rounded bg-rose-950/90 border border-rose-500/50 px-2 py-0.5 text-[10px] font-black text-rose-200">
          🟥 {sentOffCount} expulso{sentOffCount > 1 ? 's' : ''}
        </div>
      )}

      {/* 11 Tactical Slots */}
      {layout.map((slot) => {
        const playerId = lineupIds[slot.index];
        const player = playerId ? players[playerId] ?? null : null;
        const isSelected = Boolean(player && selectedPlayerId === player.id);
        const isHovered = Boolean(player && hoveredPlayerId === player.id);
        const canReceiveSwap = Boolean(
          selectedPlayerId && (!player || selectedPlayerId !== player.id),
        );
        const isDragOver = dragOverSlot === slot.index;
        const compat = player
          ? getPositionCompatibility(player.position, slot.position)
          : null;
        const delta = player ? computeEffectiveDelta(player, slot.position) : 0;
        const hasYellow = Boolean(player && yellowSet.has(player.id));
        const isInjuredOnPitch = Boolean(
          player && (injuredSet.has(player.id) || player.injuredMatches > 0),
        );
        const isSuspendedOnPitch = Boolean(player && player.suspendedMatches > 0);

        return (
          <button
            key={slot.index}
            type="button"
            draggable={Boolean(player)}
            onMouseEnter={() => onSlotHover?.(slot.index, player)}
            onFocus={() => onSlotHover?.(slot.index, player)}
            onDragStart={(e) => {
              if (!player) return;
              e.dataTransfer.setData('text/plain', player.id);
              e.dataTransfer.effectAllowed = 'move';
            }}
            onDragOver={(e) => {
              e.preventDefault();
              e.dataTransfer.dropEffect = 'move';
              if (dragOverSlot !== slot.index) setDragOverSlot(slot.index);
            }}
            onDragLeave={() => {
              if (dragOverSlot === slot.index) setDragOverSlot(null);
            }}
            onDrop={(e) => {
              e.preventDefault();
              setDragOverSlot(null);
              const sourceId = e.dataTransfer.getData('text/plain');
              if (sourceId && onDropPlayerOnSlot) {
                onDropPlayerOnSlot(sourceId, slot.index, player);
              }
            }}
            onClick={() => onSlotClick(slot.index, player)}
            style={{ left: `${slot.x}%`, top: `${slot.y}%` }}
            className={`absolute -translate-x-1/2 -translate-y-1/2 flex flex-col items-center w-[90px] sm:w-[104px] cursor-pointer focus:outline-none transition-transform ${
              isSelected || isDragOver
                ? 'scale-110 z-30'
                : isHovered
                  ? 'scale-105 z-20'
                  : 'hover:scale-105 z-10'
            }`}
          >
            {player ? (
              <>
                {/* Main Jersey Row: Status dot | Jersey | OVR + Delta */}
                <div className="relative flex items-center justify-center gap-0.5">
                  {/* Left mini status column (Energy/Morale & Card) */}
                  <div className="flex flex-col items-center gap-0.5 mr-0.5">
                    {hasYellow ? (
                      <span
                        className="h-3 w-2 rounded-[1px] bg-amber-300 shadow"
                        title="Cartão amarelo"
                      />
                    ) : (
                      <span
                        className={`h-2 w-2 rounded-full ${
                          player.morale >= 75
                            ? 'bg-emerald-400'
                            : player.morale >= 50
                              ? 'bg-amber-300'
                              : 'bg-rose-500'
                        }`}
                        title={`Moral ${player.morale}`}
                      />
                    )}
                    <span className="text-[8px] font-black text-sky-300/90 leading-none">
                      {slot.roleLabel}
                    </span>
                  </div>

                  {/* Jersey SVG with Out-of-Position exclamation badge (FIFA style!) */}
                  <div
                    className={`relative rounded-lg p-0.5 transition ${
                      isSelected
                        ? 'ring-2 ring-lime-300 bg-lime-300/15'
                        : isDragOver
                          ? 'ring-2 ring-emerald-300 bg-emerald-400/20'
                          : canReceiveSwap && isHovered
                            ? 'ring-2 ring-sky-300/80 bg-sky-400/15'
                            : ''
                    }`}
                  >
                    <JerseyIcon
                      primaryColor={primaryColor}
                      secondaryColor={secondaryColor}
                      isGoalkeeper={slot.position === 'GOL'}
                      size={34}
                    />
                    {isSuspendedOnPitch ? (
                      <span
                        className="absolute -top-1 -right-1 flex h-4 px-1 items-center justify-center rounded bg-rose-600 text-[8px] font-black text-white shadow-md ring-1 ring-white"
                        title={`Suspenso (${player.suspendedMatches}j) — substitua antes do jogo!`}
                      >
                        SUSP
                      </span>
                    ) : isInjuredOnPitch ? (
                      <span
                        className="absolute -top-1 -right-1 flex h-4 w-4 items-center justify-center rounded-full bg-rose-600 text-[9px] font-black text-white shadow-md ring-1 ring-white"
                        title="Jogador lesionado! Substitua-o."
                      >
                        +
                      </span>
                    ) : compat && compat.fit !== 'NATURAL' && (
                      <span
                        className={`absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 flex h-4 w-4 items-center justify-center rounded-full text-[10px] font-black shadow-md ring-1 ring-slate-950 ${
                          compat.fit === 'OUT_OF_POS'
                            ? 'bg-rose-500 text-white'
                            : 'bg-amber-400 text-slate-950'
                        }`}
                        title={
                          compat.fit === 'OUT_OF_POS'
                            ? 'Fora de posição'
                            : 'Posição adaptada'
                        }
                      >
                        !
                      </span>
                    )}
                  </div>

                  {/* Right OVR + Delta column (FIFA style!) */}
                  <div className="flex flex-col items-start leading-none ml-0.5">
                    <span
                      className={`text-[9px] font-black tabular-nums ${
                        delta > 0
                          ? 'text-lime-400'
                          : delta < 0
                            ? 'text-rose-400'
                            : 'text-slate-400'
                      }`}
                    >
                      {delta > 0 ? `+${delta}` : delta < 0 ? `${delta}` : '+0'}
                    </span>
                    <span className="text-xs sm:text-[13px] font-black text-white tabular-nums drop-shadow">
                      {player.strength}
                    </span>
                  </div>
                </div>

                {/* Stamina thin bar */}
                <div className="mt-0.5 h-[3px] w-14 rounded-full bg-slate-900/90 overflow-hidden">
                  <div
                    className={`h-full ${
                      player.energy >= 70
                        ? 'bg-emerald-400'
                        : player.energy >= 45
                          ? 'bg-amber-400'
                          : 'bg-rose-500'
                    }`}
                    style={{
                      width: `${Math.max(8, Math.min(100, Math.round(player.energy)))}%`,
                    }}
                  />
                </div>

                {/* Nameplate — iconic FIFA lime highlight when selected + Captain C badge */}
                <div
                  className={`mt-0.5 max-w-full inline-flex items-center gap-1 rounded px-1.5 py-[1px] text-[10px] font-extrabold shadow transition ${
                    isSelected
                      ? 'bg-lime-300 text-slate-950 ring-1 ring-lime-200'
                      : isDragOver
                        ? 'bg-emerald-400 text-slate-950'
                        : 'bg-[#07142e]/85 text-slate-100'
                  }`}
                >
                  {captainId === player.id && (
                    <span
                      className="inline-flex h-3.5 w-3.5 shrink-0 items-center justify-center rounded-sm bg-amber-400 text-[9px] font-black text-slate-950 leading-none"
                      title="Capitão do time (+1.8% força coletiva)"
                    >
                      C
                    </span>
                  )}
                  <span className="truncate">{shortPlayerName(player.name)}</span>
                </div>
              </>
            ) : (
              <div className="flex flex-col items-center gap-0.5">
                <div
                  className={`flex h-9 w-9 items-center justify-center rounded-full border-2 border-dashed text-[10px] font-black ${
                    canReceiveSwap
                      ? 'border-lime-300 bg-lime-300/15 text-lime-200'
                      : 'border-sky-400/35 bg-[#07142e]/60 text-slate-400'
                  }`}
                >
                  {slot.roleLabel}
                </div>
                <span className="rounded bg-[#07142e]/80 px-1.5 text-[9px] font-bold text-slate-400">
                  Vazio
                </span>
              </div>
            )}
          </button>
        );
      })}
    </div>
  );
}
