import type { Position, Trait } from '@footbras/shared';

export function formatCurrency(value: number): string {
  const abs = Math.abs(value);
  const sign = value < 0 ? '-' : '';
  if (abs >= 1_000_000) {
    return `${sign}R$ ${(abs / 1_000_000).toFixed(2).replace('.', ',')}M`;
  }
  if (abs >= 1_000) {
    return `${sign}R$ ${Math.round(abs / 1_000)} mil`;
  }
  return `${sign}R$ ${abs}`;
}

export function getContrastTextColor(hexColor: string): '#FFFFFF' | '#0F172A' {
  const clean = hexColor.replace('#', '');
  if (clean.length !== 6) return '#FFFFFF';
  const r = parseInt(clean.slice(0, 2), 16);
  const g = parseInt(clean.slice(2, 4), 16);
  const b = parseInt(clean.slice(4, 6), 16);
  const luminance = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
  return luminance > 0.62 ? '#0F172A' : '#FFFFFF';
}

export const POSITION_BADGE_CLASSES: Record<Position, string> = {
  GOL: 'bg-amber-500/20 text-amber-300 border-amber-500/40',
  LAT: 'bg-sky-500/20 text-sky-300 border-sky-500/40',
  ZAG: 'bg-indigo-500/20 text-indigo-300 border-indigo-500/40',
  MEI: 'bg-emerald-500/20 text-emerald-300 border-emerald-500/40',
  ATA: 'bg-rose-500/20 text-rose-300 border-rose-500/40',
};

export const TRAIT_LABELS: Record<Trait, string> = {
  FINALIZACAO: 'Finalização',
  ARMACAO: 'Armação',
  DESARME: 'Desarme',
  VELOCIDADE: 'Velocidade',
  DRIBLE: 'Drible',
  CABECEIO: 'Cabeceio',
  DEFESA: 'Defesa',
  PASSE: 'Passe',
  ESTRELA: '⭐ Estrela',
};
