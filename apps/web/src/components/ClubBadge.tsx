import { getContrastTextColor } from '../lib/format';

interface ClubBadgeProps {
  shortName: string;
  primaryColor: string;
  secondaryColor: string;
  size?: 'sm' | 'md' | 'lg';
}

export function ClubBadge({
  shortName,
  primaryColor,
  secondaryColor,
  size = 'md',
}: ClubBadgeProps) {
  const dims =
    size === 'sm'
      ? 'w-8 h-8 text-[10px]'
      : size === 'lg'
        ? 'w-14 h-14 text-sm'
        : 'w-10 h-10 text-xs';

  const textColor = getContrastTextColor(primaryColor);

  return (
    <div
      className={`${dims} relative inline-flex shrink-0 items-center justify-center rounded-xl font-black tracking-tight shadow-sm border-2 select-none overflow-hidden`}
      style={{
        backgroundColor: primaryColor,
        borderColor: secondaryColor,
        color: textColor,
      }}
      aria-hidden="true"
    >
      <span
        className="absolute inset-x-0 bottom-0 h-1.5 opacity-85"
        style={{ backgroundColor: secondaryColor }}
      />
      <span className="relative z-10 leading-none">{shortName}</span>
    </div>
  );
}
