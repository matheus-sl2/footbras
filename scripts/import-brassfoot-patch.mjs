import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { gunzipSync } from 'node:zlib';

const BFPATCH_DIR =
  process.argv[2] ??
  'C:/Users/mathe/.gemini/antigravity/brain/45d7e8c9-7a78-4584-b9de-8f5876a823e2/scratch/bfpatch';
const EAFC_CSV =
  'C:/Users/mathe/.gemini/antigravity/brain/45d7e8c9-7a78-4584-b9de-8f5876a823e2/scratch/dataset/ea_fc26_players.csv';
const TM_PLAYERS_GZ =
  'C:/Users/mathe/.gemini/antigravity/brain/45d7e8c9-7a78-4584-b9de-8f5876a823e2/scratch/tm/players.csv.gz';
const BR_PATH = resolve(process.cwd(), 'data/default-pack/brazil-clubs.json');
const FOREIGN_PATH = resolve(process.cwd(), 'data/default-pack/foreign-leagues.json');

const r20 = JSON.parse(readFileSync(resolve(BFPATCH_DIR, 'rosters-2026.6.20.json'), 'utf8'));
const su = JSON.parse(readFileSync(resolve(BFPATCH_DIR, 'super-update-world-2026.json'), 'utf8'));
const cat = JSON.parse(
  gunzipSync(readFileSync(resolve(BFPATCH_DIR, 'catalog.json.gz'))).toString('utf8'),
);
const br26 = JSON.parse(readFileSync(resolve(BFPATCH_DIR, '2026-brazil.json'), 'utf8'));

const brPack = JSON.parse(readFileSync(BR_PATH, 'utf8'));
const foreignPack = existsSync(FOREIGN_PATH)
  ? JSON.parse(readFileSync(FOREIGN_PATH, 'utf8'))
  : null;

function norm(s) {
  return (s || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

function hashStr(str) {
  let h = 2166136261 >>> 0;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619) >>> 0;
  }
  return h >>> 0;
}

function posCodeToPosition(code, primaryPosition) {
  const pp = (primaryPosition || '').toLowerCase();
  if (pp.includes('goalkeeper')) return 'GOL';
  if (pp.includes('left back') || pp.includes('right back') || pp.includes('wing back')) return 'LAT';
  if (pp.includes('centre back') || pp.includes('center back')) return 'ZAG';
  if (pp.includes('midfield')) return 'MEI';
  if (pp.includes('forward') || pp.includes('striker') || pp.includes('winger')) return 'ATA';
  switch (Number(code)) {
    case 0:
      return 'GOL';
    case 1:
      return 'LAT';
    case 2:
      return 'ZAG';
    case 3:
      return 'MEI';
    case 4:
      return 'ATA';
    default:
      return 'MEI';
  }
}

const COUNTRY_NAME_TO_ISO = {
  brazil: 'BR',
  argentina: 'AR',
  uruguay: 'UY',
  colombia: 'CO',
  paraguay: 'PY',
  chile: 'CL',
  ecuador: 'EC',
  peru: 'PE',
  bolivia: 'BO',
  venezuela: 'VE',
  portugal: 'PT',
  spain: 'ES',
  italy: 'IT',
  france: 'FR',
  germany: 'DE',
  england: 'GB',
  netherlands: 'NL',
  mexico: 'MX',
  'united states': 'US',
  japan: 'JP',
  angola: 'AO',
  nigeria: 'NG',
  cameroon: 'CM',
  'ivory coast': 'CI',
  senegal: 'SN',
  ghana: 'GH',
  panama: 'PA',
  'costa rica': 'CR',
  honduras: 'HN',
};

function nationalityToIso(nat) {
  if (!nat) return 'BR';
  const clean = nat.trim();
  if (clean.length === 2) return clean.toUpperCase();
  return COUNTRY_NAME_TO_ISO[clean.toLowerCase()] ?? 'BR';
}

const SU_TRAIT_MAP = {
  Reflexo: 'DEFESA',
  'Defesa de pênalti': 'DEFESA',
  'Saída do gol': 'DEFESA',
  Finalização: 'FINALIZACAO',
  Velocidade: 'VELOCIDADE',
  Cruzamento: 'PASSE',
  Passe: 'PASSE',
  Desarme: 'DESARME',
  Marcação: 'DESARME',
  Cabeceio: 'CABECEIO',
  Armação: 'ARMACAO',
  Colocação: 'ARMACAO',
  Drible: 'DRIBLE',
  Resistência: 'VELOCIDADE',
};

const POS_DEFAULT_TRAITS = {
  GOL: ['DEFESA', 'PASSE'],
  LAT: ['VELOCIDADE', 'PASSE', 'DESARME'],
  ZAG: ['DESARME', 'CABECEIO', 'PASSE'],
  MEI: ['ARMACAO', 'PASSE', 'DESARME', 'DRIBLE'],
  ATA: ['FINALIZACAO', 'VELOCIDADE', 'CABECEIO', 'DRIBLE'],
};

function deriveTraits(position, rawTraits, seedKey) {
  const mapped = [];
  for (const t of rawTraits || []) {
    const m = SU_TRAIT_MAP[t];
    if (m && !mapped.includes(m)) mapped.push(m);
  }
  if (mapped.length >= 1) return mapped.slice(0, 2);
  const pool = POS_DEFAULT_TRAITS[position] || ['PASSE'];
  const h = hashStr(seedKey);
  const t1 = pool[h % pool.length];
  const t2 = pool[(h >>> 4) % pool.length];
  return t1 === t2 ? [t1] : [t1, t2];
}

function ageFromBirthDate(birthDate, fallbackSeed) {
  if (birthDate && /^\d{4}-\d{2}-\d{2}$/.test(birthDate)) {
    const yr = Number(birthDate.slice(0, 4));
    const age = 2026 - yr;
    if (age >= 16 && age <= 42) return age;
  }
  const h = hashStr(fallbackSeed);
  return 19 + (h % 14); // 19..32
}

const DIV_STRENGTH_RANGE = {
  A: [69, 82],
  B: [61, 73],
  C: [53, 65],
  D: [46, 58],
};

function computeMarketValue(strength, age) {
  const factor = Math.pow(Math.max(1, strength - 30) / 10, 2.55);
  const ageMult = age <= 23 ? 1.25 : age <= 28 ? 1.1 : age <= 32 ? 0.85 : 0.55;
  return Math.max(60_000, Math.round((factor * 195_000 * ageMult) / 10_000) * 10_000);
}

// ============================================================
// Load EA FC 26 & Transfermarkt rating indexes for cross-matching
// ============================================================
function parseCsv(text) {
  const rows = [];
  let row = [];
  let cell = '';
  let inQuotes = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (inQuotes) {
      if (ch === '"' && text[i + 1] === '"') {
        cell += '"';
        i++;
      } else if (ch === '"') {
        inQuotes = false;
      } else {
        cell += ch;
      }
    } else if (ch === '"') {
      inQuotes = true;
    } else if (ch === ',') {
      row.push(cell);
      cell = '';
    } else if (ch === '\n') {
      row.push(cell);
      rows.push(row);
      row = [];
      cell = '';
    } else if (ch !== '\r') {
      cell += ch;
    }
  }
  if (cell.length > 0 || row.length > 0) {
    row.push(cell);
    rows.push(row);
  }
  return rows;
}

function isoDob(raw) {
  if (!raw) return '';
  const mIso = String(raw).match(/^(\d{4}-\d{2}-\d{2})/);
  if (mIso) return mIso[1];
  const mUs = String(raw).match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})/);
  if (mUs) {
    return `${mUs[3]}-${mUs[1].padStart(2, '0')}-${mUs[2].padStart(2, '0')}`;
  }
  return '';
}

function estimateStrengthFromTm(mvEur, peakEur, age) {
  const mv = Number(mvEur) || 0;
  const peak = Number(peakEur) || mv;
  const eff = Math.max(100_000, mv * 0.78 + peak * 0.22);
  const logScore = Math.log10(eff);
  let str = 55 + (logScore - 5.0) * 10.4;
  if (age <= 20 && mv >= 3_000_000) str += 1;
  return Math.max(48, Math.min(84, Math.round(str)));
}

const eafcByDobName = new Map();
const eafcByUniqueFull = new Map();
const eafcNameCounts = new Map();

if (existsSync(EAFC_CSV)) {
  const rows = parseCsv(readFileSync(EAFC_CSV, 'utf8'));
  const hdr = rows[0] || [];
  const idx = Object.fromEntries(hdr.map((h, i) => [h, i]));
  for (let i = 1; i < rows.length; i++) {
    const r = rows[i];
    if (r.length < 15) continue;
    const dob = isoDob(r[idx.birthdate]);
    const common = (r[idx.commonName] || '').trim();
    const full = `${(r[idx.firstName] || '').trim()} ${(r[idx.lastName] || '').trim()}`.trim();
    const ovr = Number(r[idx.overallRating]) || 0;
    if (!ovr) continue;
    const nat = nationalityToIso(r[idx.nationalityName]);
    const rec = { ovr, dob, nat };
    if (dob) {
      eafcByDobName.set(`${dob}|${norm(full)}`, rec);
      if (common) eafcByDobName.set(`${dob}|${norm(common)}`, rec);
    }
    const fn = norm(full);
    if (fn.includes(' ')) {
      eafcNameCounts.set(fn, (eafcNameCounts.get(fn) || 0) + 1);
      eafcByUniqueFull.set(fn, rec);
    }
  }
}

const tmByDobName = new Map();
const tmByUniqueFull = new Map();
const tmNameCounts = new Map();
const LATAM_COUNTRIES = new Set([
  'brazil', 'argentina', 'uruguay', 'colombia', 'paraguay',
  'chile', 'ecuador', 'peru', 'bolivia', 'venezuela',
]);

if (existsSync(TM_PLAYERS_GZ)) {
  const text = gunzipSync(readFileSync(TM_PLAYERS_GZ)).toString('utf8');
  const rows = parseCsv(text);
  const hdr = rows[0] || [];
  const idx = Object.fromEntries(hdr.map((h, i) => [h, i]));
  for (let i = 1; i < rows.length; i++) {
    const r = rows[i];
    if (r.length < 10) continue;
    const dob = isoDob(r[idx.date_of_birth]);
    const name = (r[idx.name] || '').trim();
    const mv = Number(r[idx.market_value_in_eur]) || 0;
    const peak = Number(r[idx.highest_market_value_in_eur]) || mv;
    const ctry = (r[idx.country_of_citizenship] || '').trim().toLowerCase();
    if (!name || (mv === 0 && peak === 0)) continue;
    const age = dob ? 2026 - Number(dob.slice(0, 4)) : 25;
    const ovr = estimateStrengthFromTm(mv, peak, age);
    const rec = {
      ovr,
      dob,
      age: age >= 16 && age <= 42 ? age : 25,
      mvBrl: mv > 0 ? Math.max(80_000, Math.round((mv * 5.8) / 10_000) * 10_000) : null,
      isLatam: LATAM_COUNTRIES.has(ctry),
    };
    const nn = norm(name);
    if (dob) {
      tmByDobName.set(`${dob}|${nn}`, rec);
    }
    if (nn.includes(' ') && rec.isLatam) {
      tmNameCounts.set(nn, (tmNameCounts.get(nn) || 0) + 1);
      tmByUniqueFull.set(nn, rec);
    }
  }
}

const ratingMatchStats = { eafc: 0, tm: 0, divisionModel: 0 };

function lookupRealRating(p, clubDiv) {
  const dob = isoDob(p.birthDate);
  const fullNorm = norm(p.fullName || p.name);
  const shortNorm = norm(p.name);

  // 1. Exact DOB + Name in EA FC 26
  if (dob) {
    const eaHit = eafcByDobName.get(`${dob}|${fullNorm}`) ?? eafcByDobName.get(`${dob}|${shortNorm}`);
    if (eaHit) {
      ratingMatchStats.eafc++;
      return { strength: eaHit.ovr, age: p.age, marketValue: null, source: 'eafc' };
    }
    const tmHit = tmByDobName.get(`${dob}|${fullNorm}`) ?? tmByDobName.get(`${dob}|${shortNorm}`);
    if (tmHit) {
      ratingMatchStats.tm++;
      return { strength: tmHit.ovr, age: tmHit.age, marketValue: tmHit.mvBrl, source: 'tm' };
    }
  }

  // 2. Unique 2+ word full name match (LATAM-filtered in TM or unique in EA FC 26)
  if (fullNorm.includes(' ')) {
    if (eafcNameCounts.get(fullNorm) === 1) {
      const ea = eafcByUniqueFull.get(fullNorm);
      // Avoid matching huge European stars with same name into Série C/D
      const maxAllowed = clubDiv === 'B' ? 79 : clubDiv === 'C' ? 74 : 70;
      if (ea && ea.ovr <= maxAllowed) {
        ratingMatchStats.eafc++;
        return { strength: ea.ovr, age: p.age, marketValue: null, source: 'eafc' };
      }
    }
    if (tmNameCounts.get(fullNorm) === 1) {
      const tm = tmByUniqueFull.get(fullNorm);
      const maxAllowed = clubDiv === 'B' ? 78 : clubDiv === 'C' ? 72 : 68;
      if (tm && tm.ovr <= maxAllowed) {
        ratingMatchStats.tm++;
        return { strength: tm.ovr, age: tm.age, marketValue: tm.mvBrl, source: 'tm' };
      }
    }
  }

  ratingMatchStats.divisionModel++;
  return null;
}

// Build indexes from brassfoot-patch sources
const r20ByNorm = new Map();
for (const c of r20.clubs) {
  if ((c.country === 'Brazil' || /_bra\.ban/i.test(c.teamFile || '')) && (c.players?.length || 0) >= 11) {
    r20ByNorm.set(norm(c.name), c);
  }
}

const br26ById = new Map(br26.clubs.map((c) => [c.id, c]));
const catByClubId = new Map();
const catByNorm = new Map();
for (const [k, v] of Object.entries(cat.content.entities)) {
  if (!k.startsWith('roster_observation/')) continue;
  const f = v.fields;
  const cid = f.clubId?.value;
  if (!cid) continue;
  if (!catByClubId.has(cid)) catByClubId.set(cid, []);
  catByClubId.get(cid).push(f);
}
for (const [cid, list] of catByClubId.entries()) {
  const info = br26ById.get(cid);
  if (info) catByNorm.set(norm(info.name), list);
}

const suBrByNorm = new Map();
const suNonBrByNorm = new Map();
for (const [k, c] of Object.entries(su.clubs)) {
  if ((c.players?.length || 0) < 11) continue;
  const isBr = c.countryId === 27 || /_bra\.ban/i.test(k);
  if (isBr) {
    const key = norm(c.name);
    const prev = suBrByNorm.get(key);
    if (!prev || c.players.length > prev.players.length) suBrByNorm.set(key, c);
  } else {
    const key = norm(c.name);
    const prev = suNonBrByNorm.get(key);
    if (!prev || c.players.length > prev.players.length) suNonBrByNorm.set(key, c);
  }
}

// Existing clubs indexed by id and normalized name
const existingById = new Map(brPack.clubs.map((c) => [c.id, c]));
const existingByNorm = new Map(brPack.clubs.map((c) => [norm(c.name), c]));

// Explicit club catalog metadata for new 2026 Série C & Série D clubs not previously in brazil-clubs.json
const EXTRA_CLUB_META = {
  'barra-sc': {
    id: 'barra-sc',
    name: 'Barra',
    shortName: 'BAR',
    state: 'SC',
    division: 'C',
    primaryColor: '#0284C7',
    secondaryColor: '#FFFFFF',
    reputation: 58,
    stadiumName: 'Arena Barra FC',
    stadiumCapacity: 5500,
    initialCash: 2_600_000,
  },
  maranhao: {
    id: 'maranhao',
    name: 'Maranhão',
    shortName: 'MAC',
    state: 'MA',
    division: 'C',
    primaryColor: '#1D4ED8',
    secondaryColor: '#DC2626',
    reputation: 57,
    stadiumName: 'Castelão (MA)',
    stadiumCapacity: 40149,
    initialCash: 2_400_000,
  },
  gama: {
    id: 'gama',
    name: 'Gama',
    shortName: 'GAM',
    state: 'DF',
    division: 'D',
    primaryColor: '#15803D',
    secondaryColor: '#FFFFFF',
    reputation: 55,
    stadiumName: 'Bezerrão',
    stadiumCapacity: 20310,
    initialCash: 1_500_000,
  },
  'brasil-pelotas': {
    id: 'brasil-pelotas',
    name: 'Brasil de Pelotas',
    shortName: 'BRA',
    state: 'RS',
    division: 'D',
    primaryColor: '#DC2626',
    secondaryColor: '#111111',
    reputation: 56,
    stadiumName: 'Bento Freitas',
    stadiumCapacity: 18000,
    initialCash: 1_600_000,
  },
  madureira: {
    id: 'madureira',
    name: 'Madureira',
    shortName: 'MAD',
    state: 'RJ',
    division: 'D',
    primaryColor: '#DC2626',
    secondaryColor: '#FACC15',
    reputation: 54,
    stadiumName: 'Conselheiro Galvão',
    stadiumCapacity: 5014,
    initialCash: 1_400_000,
  },
  luverdense: {
    id: 'luverdense',
    name: 'Luverdense',
    shortName: 'LUV',
    state: 'MT',
    division: 'D',
    primaryColor: '#16A34A',
    secondaryColor: '#FFFFFF',
    reputation: 54,
    stadiumName: 'Passo das Emas',
    stadiumCapacity: 10000,
    initialCash: 1_400_000,
  },
  'moto-club': {
    id: 'moto-club',
    name: 'Moto Club',
    shortName: 'MOT',
    state: 'MA',
    division: 'D',
    primaryColor: '#DC2626',
    secondaryColor: '#111111',
    reputation: 54,
    stadiumName: 'Castelão (MA)',
    stadiumCapacity: 40149,
    initialCash: 1_400_000,
  },
  'central-pe': {
    id: 'central-pe',
    name: 'Central',
    shortName: 'CEN',
    state: 'PE',
    division: 'D',
    primaryColor: '#111111',
    secondaryColor: '#FFFFFF',
    reputation: 53,
    stadiumName: 'Lacerdão',
    stadiumCapacity: 19478,
    initialCash: 1_300_000,
  },
  'marcilio-dias': {
    id: 'marcilio-dias',
    name: 'Marcílio Dias',
    shortName: 'MAR',
    state: 'SC',
    division: 'D',
    primaryColor: '#DC2626',
    secondaryColor: '#1D4ED8',
    reputation: 54,
    stadiumName: 'Gigantão das Avenidas',
    stadiumCapacity: 6010,
    initialCash: 1_400_000,
  },
  sousa: {
    id: 'sousa',
    name: 'Sousa',
    shortName: 'SOU',
    state: 'PB',
    division: 'D',
    primaryColor: '#15803D',
    secondaryColor: '#FFFFFF',
    reputation: 53,
    stadiumName: 'Marizão',
    stadiumCapacity: 12000,
    initialCash: 1_300_000,
  },
  jacuipense: {
    id: 'jacuipense',
    name: 'Jacuipense',
    shortName: 'JAC',
    state: 'BA',
    division: 'D',
    primaryColor: '#991B1B',
    secondaryColor: '#FFFFFF',
    reputation: 53,
    stadiumName: 'Valfredão',
    stadiumCapacity: 5000,
    initialCash: 1_300_000,
  },
  'velo-clube': {
    id: 'velo-clube',
    name: 'Velo Clube',
    shortName: 'VEL',
    state: 'SP',
    division: 'D',
    primaryColor: '#DC2626',
    secondaryColor: '#15803D',
    reputation: 55,
    stadiumName: 'Benitão',
    stadiumCapacity: 8136,
    initialCash: 1_500_000,
  },
  'fluminense-pi': {
    id: 'fluminense-pi',
    name: 'Fluminense-PI',
    shortName: 'FLU',
    state: 'PI',
    division: 'D',
    primaryColor: '#991B1B',
    secondaryColor: '#15803D',
    reputation: 52,
    stadiumName: 'Lindolfo Monteiro',
    stadiumCapacity: 5144,
    initialCash: 1_200_000,
  },
};

// Official 2026 Brazilian 80-club roster (20 A, 20 B, 20 C per CBF 2026 + 20 traditional Série D 2026 clubs)
const OFFICIAL_2026_LINEUP = [
  // Série A (20) — Official CBF 2026
  { id: 'flamengo', div: 'A' },
  { id: 'palmeiras', div: 'A' },
  { id: 'atletico-mg', div: 'A' },
  { id: 'botafogo', div: 'A' },
  { id: 'sao-paulo', div: 'A' },
  { id: 'internacional', div: 'A' },
  { id: 'gremio', div: 'A' },
  { id: 'corinthians', div: 'A' },
  { id: 'fluminense', div: 'A' },
  { id: 'cruzeiro', div: 'A' },
  { id: 'bahia', div: 'A' },
  { id: 'vasco', div: 'A' },
  { id: 'bragantino', div: 'A' },
  { id: 'santos', div: 'A' },
  { id: 'vitoria', div: 'A' },
  { id: 'mirassol', div: 'A' },
  { id: 'athletico-pr', div: 'A' },
  { id: 'coritiba', div: 'A' },
  { id: 'chapecoense', div: 'A' },
  { id: 'remo', div: 'A' },

  // Série B (20) — Official CBF 2026
  { id: 'fortaleza', div: 'B' },
  { id: 'ceara', div: 'B' },
  { id: 'juventude', div: 'B' },
  { id: 'sport', div: 'B' },
  { id: 'goias', div: 'B' },
  { id: 'america-mg', div: 'B' },
  { id: 'criciuma', div: 'B' },
  { id: 'atletico-go', div: 'B' },
  { id: 'cuiaba', div: 'B' },
  { id: 'novorizontino', div: 'B' },
  { id: 'vila-nova', div: 'B' },
  { id: 'avai', div: 'B' },
  { id: 'operario-pr', div: 'B' },
  { id: 'crb', div: 'B' },
  { id: 'botafogo-sp', div: 'B' },
  { id: 'athletic-mg', div: 'B' },
  { id: 'ponte-preta', div: 'B' },
  { id: 'londrina', div: 'B' },
  { id: 'nautico', div: 'B' },
  { id: 'sao-bernardo', div: 'B' },

  // Série C (20) — Official CBF 2026
  { id: 'paysandu', div: 'C' },
  { id: 'amazonas', div: 'C' },
  { id: 'ferroviaria', div: 'C' },
  { id: 'volta-redonda', div: 'C' },
  { id: 'guarani', div: 'C' },
  { id: 'ituano', div: 'C' },
  { id: 'brusque', div: 'C' },
  { id: 'figueirense', div: 'C' },
  { id: 'botafogo-pb', div: 'C' },
  { id: 'ypiranga-rs', div: 'C' },
  { id: 'caxias', div: 'C' },
  { id: 'confianca', div: 'C' },
  { id: 'floresta', div: 'C' },
  { id: 'anapolis', div: 'C' },
  { id: 'maringa', div: 'C' },
  { id: 'itabaiana', div: 'C' },
  { id: 'santa-cruz', div: 'C' },
  { id: 'inter-limeira', div: 'C' },
  { id: 'barra-sc', div: 'C' },
  { id: 'maranhao', div: 'C' },

  // Série D (20) — Official CBF 2026 with verified real squads in brassfoot-patch
  { id: 'abc', div: 'D' },
  { id: 'csa', div: 'D' },
  { id: 'retro', div: 'D' },
  { id: 'portuguesa', div: 'D' },
  { id: 'portuguesa-rj', div: 'D' },
  { id: 'sao-jose-rs', div: 'D' },
  { id: 'agua-santa', div: 'D' },
  { id: 'asa-arapiraca', div: 'D' },
  { id: 'manaus', div: 'D' },
  { id: 'treze', div: 'D' },
  { id: 'gama', div: 'D' },
  { id: 'brasil-pelotas', div: 'D' },
  { id: 'madureira', div: 'D' },
  { id: 'luverdense', div: 'D' },
  { id: 'moto-club', div: 'D' },
  { id: 'central-pe', div: 'D' },
  { id: 'marcilio-dias', div: 'D' },
  { id: 'sousa', div: 'D' },
  { id: 'jacuipense', div: 'D' },
  { id: 'velo-clube', div: 'D' },
];

// Explicit alias map from our club IDs -> brassfoot-patch source lookup keys
const SOURCE_ALIASES = {
  'america-mg': ['america mineiro', 'america mg'],
  'athletic-mg': ['athletic club', 'athletic mg', 'athletic'],
  'operario-pr': ['operario ferroviario', 'operario pr', 'operario'],
  sport: ['sport recife', 'sport'],
  'atletico-go': ['atletico goianiense', 'atletico go'],
  'botafogo-sp': ['botafogo sp', 'botafogo ribeirao preto'],
  'botafogo-pb': ['botafogo pb'],
  'ypiranga-rs': ['ypiranga rs', 'ypiranga'],
  'inter-limeira': ['inter de limeira', 'aa internacional de limeira'],
  portuguesa: ['portuguesa desportos', 'portuguesa'],
  'portuguesa-rj': ['portuguesa rj'],
  'sao-jose-rs': ['sao jose', 'sao jose rs'],
  'brasil-pelotas': ['gremio esportivo brasil', 'brasil de pelotas'],
  'barra-sc': ['barra'],
  maranhao: ['maranhao'],
  'central-pe': ['central'],
  'moto-club': ['moto club'],
  'marcilio-dias': ['marcilio dias'],
  'velo-clube': ['velo clube'],
  'agua-santa': ['agua santa'],
};

function findRosterForClub(club) {
  const candidates = [norm(club.name), ...(SOURCE_ALIASES[club.id] || [])];

  // Priority 1: rosters-2026.6.20 (has birthDate, nationality, exact primaryPosition)
  for (const key of candidates) {
    const hit = r20ByNorm.get(key);
    if (hit && hit.players.length >= 11) {
      return {
        source: '365scores-2026',
        raw: hit.players.map((p) => ({
          name: (p.shortName || p.fullName || '').trim(),
          fullName: (p.fullName || '').trim(),
          birthDate: p.birthDate || null,
          position: posCodeToPosition(p.positionCode, p.primaryPosition),
          age: ageFromBirthDate(p.birthDate, `${club.id}:${p.fullName}`),
          nationality: nationalityToIso(p.nationality),
          rawTraits: p.traits || [],
        })),
      };
    }
  }

  // Priority 2: catalog.json.gz (official 2026-12-08 CBF/roster observations for Série B & C)
  for (const key of candidates) {
    const hit = catByNorm.get(key);
    if (hit && hit.length >= 11) {
      // Also check if super-update has traits for players of this club
      let suClub = null;
      for (const sk of candidates) {
        if (suBrByNorm.has(sk)) {
          suClub = suBrByNorm.get(sk);
          break;
        }
      }
      const suTraitsByName = new Map();
      if (suClub) {
        for (const sp of suClub.players || []) {
          suTraitsByName.set(norm(sp.name), sp.traits || []);
        }
      }
      return {
        source: 'catalog-2026',
        raw: hit.map((f) => {
          const name = (f.name?.value || '').trim();
          return {
            name,
            fullName: name,
            position: posCodeToPosition(f.positionCode?.value, null),
            age: ageFromBirthDate(null, `${club.id}:${name}`),
            nationality: 'BR',
            rawTraits: suTraitsByName.get(norm(name)) || [],
          };
        }),
      };
    }
  }

  // Priority 3: super-update-world-2026 (Série D + traits)
  for (const key of candidates) {
    const hit = suBrByNorm.get(key);
    if (hit && hit.players.length >= 11) {
      return {
        source: 'super-update-2026',
        raw: hit.players.map((p) => ({
          name: (p.name || '').trim(),
          fullName: (p.name || '').trim(),
          position: posCodeToPosition(p.position, null),
          age: ageFromBirthDate(null, `${club.id}:${p.name}`),
          nationality: 'BR',
          rawTraits: p.traits || [],
        })),
      };
    }
  }

  return null;
}

function buildBalancedSquad(club, rawPlayers) {
  // Deduplicate by normalized name inside same club
  const seen = new Set();
  const clean = [];
  for (const p of rawPlayers) {
    if (!p.name) continue;
    const key = norm(p.name);
    if (seen.has(key)) continue;
    seen.add(key);
    clean.push(p);
  }

  // Ensure balanced selection up to 24 players keeping all positions covered
  const quotas = { GOL: 3, LAT: 4, ZAG: 4, MEI: 7, ATA: 6 };
  const byPos = { GOL: [], LAT: [], ZAG: [], MEI: [], ATA: [] };
  for (const p of clean) {
    byPos[p.position].push(p);
  }

  const chosen = [];
  const chosenSet = new Set();
  for (const pos of ['GOL', 'LAT', 'ZAG', 'MEI', 'ATA']) {
    for (const p of byPos[pos].slice(0, quotas[pos])) {
      chosen.push(p);
      chosenSet.add(p);
    }
  }
  // Fill remaining slots up to 24 if some positions had fewer than quota
  for (const p of clean) {
    if (chosen.length >= 24) break;
    if (!chosenSet.has(p)) {
      chosen.push(p);
      chosenSet.add(p);
    }
  }

  // Guarantee at least 2 goalkeepers if roster had only 0-1
  const gks = chosen.filter((p) => p.position === 'GOL');
  if (gks.length < 2) {
    const extraNeeded = 2 - gks.length;
    for (let i = 0; i < extraNeeded; i++) {
      chosen.push({
        name: `${club.shortName} Goleiro ${i + 1}`,
        position: 'GOL',
        age: 22 + i * 3,
        nationality: 'BR',
        rawTraits: ['Reflexo'],
      });
    }
  }

  const [minStr, maxStr] = DIV_STRENGTH_RANGE[club.division] || [52, 65];
  const repAdj = Math.round(((club.reputation - 60) / 35) * 4);

  // Assign ratings: real EA FC 26 / Transfermarkt rating when matched, deterministic division model otherwise
  const posCounter = { GOL: 0, LAT: 0, ZAG: 0, MEI: 0, ATA: 0 };
  return chosen.map((p, idx) => {
    const rankInPos = posCounter[p.position]++;
    const matched = lookupRealRating(p, club.division);
    let strength;
    let age = p.age;
    let marketValue;

    if (matched) {
      strength = matched.strength;
      age = matched.age ?? p.age;
      marketValue = matched.marketValue ?? computeMarketValue(strength, age);
    } else {
      const h = hashStr(`${club.id}:${p.name}:${idx}`);
      const spread = maxStr - minStr;
      const base = minStr + (h % Math.max(1, spread + 1));
      const starterBoost = rankInPos === 0 ? 3 : rankInPos === 1 ? 1 : rankInPos >= 4 ? -3 : 0;
      strength = Math.max(42, Math.min(88, base + repAdj + starterBoost));
      marketValue = computeMarketValue(strength, age);
    }

    const traits = deriveTraits(p.position, p.rawTraits, `${club.id}:${p.name}`);
    return {
      id: `bf26-${club.id}-${idx + 1}`,
      name: p.name,
      nationality: p.nationality || 'BR',
      position: p.position,
      age,
      strength,
      traits,
      marketValue,
    };
  });
}

// Assemble the updated 80 Brazilian clubs
const stats = { keptTM: 0, fromR20: 0, fromCat: 0, fromSU: 0, fallbackAuto: 0 };
const updatedClubs = [];

for (const slot of OFFICIAL_2026_LINEUP) {
  const baseClub = existingById.get(slot.id) ?? EXTRA_CLUB_META[slot.id];
  if (!baseClub) {
    throw new Error(`Metadados ausentes para o clube ${slot.id}`);
  }
  const club = {
    ...baseClub,
    division: slot.div,
  };

  // Adjust reputation & initialCash gently when a club moved division for 2026
  if (club.division === 'A' && club.reputation < 70) {
    club.reputation = 72;
    club.initialCash = Math.max(club.initialCash, 12_000_000);
  } else if (club.division === 'B' && club.reputation < 62) {
    club.reputation = 64;
    club.initialCash = Math.max(club.initialCash, 4_500_000);
  } else if (club.division === 'C' && club.reputation < 56) {
    club.reputation = 57;
    club.initialCash = Math.max(club.initialCash, 2_200_000);
  }

  // Keep existing Transfermarkt 2026 squads (Série A + 4 relegated Série B clubs) as they have real market values & calibrated ratings!
  const hasTmOrEafcSquad =
    Array.isArray(club.players) &&
    club.players.length >= 18 &&
    club.players.some((p) => String(p.id || '').startsWith('tm-') || String(p.id || '').startsWith('eafc-'));
  if (hasTmOrEafcSquad) {
    stats.keptTM++;
    updatedClubs.push(club);
    continue;
  }

  const found = findRosterForClub(club);
  if (found) {
    club.players = buildBalancedSquad(club, found.raw);
    if (found.source === '365scores-2026') stats.fromR20++;
    else if (found.source === 'catalog-2026') stats.fromCat++;
    else stats.fromSU++;
  } else {
    stats.fallbackAuto++;
    console.warn(`Sem elenco encontrado para ${club.name} (${club.id})`);
  }
  updatedClubs.push(club);
}

brPack.version = '2026.2.0';
brPack.name = 'Brasil Oficial 2026 — Séries A, B, C e D';
brPack.clubs = updatedClubs;
writeFileSync(BR_PATH, JSON.stringify(brPack, null, 2) + '\n', 'utf8');

// Also fill missing South American club(s) in foreign-leagues.json (e.g. Once Caldas)
let foreignFilled = 0;
if (foreignPack && Array.isArray(foreignPack.foreignClubs)) {
  for (const fc of foreignPack.foreignClubs) {
    if ((fc.players?.length || 0) >= 11) continue;
    const hit = suNonBrByNorm.get(norm(fc.name));
    if (hit) {
      const pseudoClub = { ...fc, division: 'B' };
      fc.players = buildBalancedSquad(
        pseudoClub,
        hit.players.map((p) => ({
          name: (p.name || '').trim(),
          position: posCodeToPosition(p.position, null),
          age: ageFromBirthDate(null, `${fc.id}:${p.name}`),
          nationality: fc.country,
          rawTraits: p.traits || [],
        })),
      );
      foreignFilled++;
    }
  }
  if (foreignFilled > 0) {
    writeFileSync(FOREIGN_PATH, JSON.stringify(foreignPack, null, 2) + '\n', 'utf8');
  }
}

const totalBrPlayers = updatedClubs.reduce((s, c) => s + (c.players?.length || 0), 0);
const byDiv = { A: 0, B: 0, C: 0, D: 0 };
for (const c of updatedClubs) byDiv[c.division]++;

console.log('=== IMPORTAÇÃO BRASFOOT MEGA PATCH 2026 CONCLUÍDA ===');
console.log('Clubes por divisão:', byDiv);
console.log('Fontes de elenco:', stats);
console.log('Origem dos overalls (56 clubes B/C/D):', ratingMatchStats);
console.log(`Total de jogadores reais no Brasil: ${totalBrPlayers}`);
console.log(`Clubes estrangeiros completados: ${foreignFilled}`);
