import type { DivisionId, Position, Trait } from './types.js';

export interface PackPlayerEntry {
  id?: string;
  name: string;
  nationality?: string;
  position: Position;
  age: number;
  strength: number;
  traits?: Trait[];
  salary?: number;
  marketValue?: number;
}

export interface PackClubEntry {
  id: string;
  name: string;
  shortName: string;
  state: string;
  country?: string;
  division: DivisionId;
  primaryColor: string;
  secondaryColor: string;
  reputation: number;
  stadiumName: string;
  stadiumCapacity: number;
  initialCash: number;
  players?: PackPlayerEntry[];
}

export interface PackForeignClubEntry {
  id: string;
  name: string;
  shortName: string;
  country: string;
  leagueName?: string;
  primaryColor: string;
  secondaryColor: string;
  reputation: number;
  stadiumName: string;
  stadiumCapacity: number;
  initialCash: number;
  players?: PackPlayerEntry[];
}

export interface ClubPackData {
  name: string;
  version: string;
  clubs: PackClubEntry[];
  foreignClubs?: PackForeignClubEntry[];
}

const VALID_DIVISIONS = new Set<DivisionId>(['A', 'B', 'C', 'D']);

export function validateClubPack(data: unknown): {
  valid: boolean;
  errors: string[];
  pack?: ClubPackData;
} {
  const errors: string[] = [];
  if (!data || typeof data !== 'object') {
    return { valid: false, errors: ['Pacote inválido: esperado objeto JSON.'] };
  }

  const obj = data as Record<string, unknown>;
  if (typeof obj.name !== 'string' || !obj.name.trim()) {
    errors.push('Campo "name" obrigatório.');
  }
  if (!Array.isArray(obj.clubs)) {
    errors.push('Campo "clubs" deve ser uma lista.');
    return { valid: false, errors };
  }

  const counts: Record<DivisionId, number> = { A: 0, B: 0, C: 0, D: 0 };
  const ids = new Set<string>();

  for (let i = 0; i < obj.clubs.length; i++) {
    const club = obj.clubs[i] as Record<string, unknown>;
    if (!club || typeof club !== 'object') {
      errors.push(`Clube na posição ${i} inválido.`);
      continue;
    }
    if (typeof club.id !== 'string' || !club.id.trim()) {
      errors.push(`Clube #${i} sem "id" válido.`);
    } else if (ids.has(club.id)) {
      errors.push(`ID duplicado: ${club.id}.`);
    } else {
      ids.add(club.id);
    }
    if (typeof club.name !== 'string' || !club.name.trim()) {
      errors.push(`Clube ${String(club.id ?? i)} sem nome.`);
    }
    if (!VALID_DIVISIONS.has(club.division as DivisionId)) {
      errors.push(`Clube ${String(club.id ?? i)} com divisão inválida.`);
    } else {
      counts[club.division as DivisionId]++;
    }
  }

  for (const div of ['A', 'B', 'C', 'D'] as const) {
    if (counts[div] < 4 || counts[div] % 2 !== 0) {
      errors.push(
        `Série ${div} precisa de quantidade par (>= 4) de clubes (atual: ${counts[div]}).`,
      );
    }
  }

  if (errors.length > 0) {
    return { valid: false, errors };
  }

  return {
    valid: true,
    errors: [],
    pack: data as ClubPackData,
  };
}
