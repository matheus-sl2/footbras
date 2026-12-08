import fs from 'node:fs';
import path from 'node:path';

const CSV_PATH =
  'C:/Users/mathe/.gemini/antigravity/brain/45d7e8c9-7a78-4584-b9de-8f5876a823e2/scratch/dataset/ea_fc26_players.csv';
const OUT_PATH = path.resolve(
  'c:/FOOTBRAS/data/default-pack/foreign-leagues.json',
);

const INCLUDED_LEAGUES = new Set([
  // South America (active in Libertadores / Sul-Americana + ready for future leagues)
  'LPF',
  'Libertadores',
  'Sudamericana',
  // Major World Leagues (for Transfer Market, National Teams & future foreign leagues)
  'Premier League',
  'LALIGA EA SPORTS',
  'Serie A Enilive',
  'Bundesliga',
  "Ligue 1 McDonald's",
  'Liga Portugal',
  'Eredivisie',
  'ROSHN Saudi League',
  'MLS',
]);

const LEAGUE_DEFAULT_COUNTRY = {
  LPF: 'AR',
  'Premier League': 'EN',
  'LALIGA EA SPORTS': 'ES',
  'Serie A Enilive': 'IT',
  Bundesliga: 'DE',
  "Ligue 1 McDonald's": 'FR',
  'Liga Portugal': 'PT',
  Eredivisie: 'NL',
  'ROSHN Saudi League': 'SA',
  MLS: 'US',
};

const NATIONALITY_TO_CODE = {
  Brazil: 'BR',
  Argentina: 'AR',
  Uruguay: 'UY',
  Colombia: 'CO',
  Chile: 'CL',
  Paraguay: 'PY',
  Ecuador: 'EC',
  Peru: 'PE',
  Bolivia: 'BO',
  Venezuela: 'VE',
  England: 'EN',
  Spain: 'ES',
  France: 'FR',
  Germany: 'DE',
  Italy: 'IT',
  Portugal: 'PT',
  Netherlands: 'NL',
  Belgium: 'BE',
  Croatia: 'HR',
  'United States': 'US',
  Mexico: 'MX',
  'Saudi Arabia': 'SA',
  Egypt: 'EG',
  Morocco: 'MA',
  Senegal: 'SN',
  Nigeria: 'NG',
  Japan: 'JP',
  'Korea Republic': 'KR',
  Norway: 'NO',
  Sweden: 'SE',
  Denmark: 'DK',
  Switzerland: 'CH',
  Austria: 'AT',
  Poland: 'PL',
  Serbia: 'RS',
  Scotland: 'SC',
  Wales: 'WA',
  'Republic of Ireland': 'IE',
  Turkey: 'TR',
  'Türkiye': 'TR',
  Ukraine: 'UA',
  Canada: 'CA',
  Australia: 'AU',
};

const KNOWN_CLUB_COLORS = {
  'Real Madrid': ['#F8FAFC', '#FACC15'],
  'FC Barcelona': ['#1D4ED8', '#B91C1C'],
  'Atlético de Madrid': ['#DC2626', '#1E3A8A'],
  'Manchester City': ['#38BDF8', '#FFFFFF'],
  Liverpool: ['#C8102E', '#FFFFFF'],
  Arsenal: ['#DC2626', '#FFFFFF'],
  Chelsea: ['#1D4ED8', '#FFFFFF'],
  'Manchester Utd': ['#B91C1C', '#111111'],
  'Tottenham Hotspur': ['#1E293B', '#FFFFFF'],
  'FC Bayern München': ['#DC2626', '#FFFFFF'],
  'Borussia Dortmund': ['#FACC15', '#111111'],
  'Bayer 04 Leverkusen': ['#18181B', '#DC2626'],
  'Paris SG': ['#1E3A8A', '#DC2626'],
  Inter: ['#1D4ED8', '#111111'],
  'Milano FC': ['#B91C1C', '#111111'],
  Juventus: ['#18181B', '#FFFFFF'],
  Napoli: ['#0284C7', '#FFFFFF'],
  'SL Benfica': ['#DC2626', '#FFFFFF'],
  'FC Porto': ['#1D4ED8', '#FFFFFF'],
  'Sporting CP': ['#15803D', '#FFFFFF'],
  Ajax: ['#DC2626', '#FFFFFF'],
  PSV: ['#B91C1C', '#FFFFFF'],
  'Inter Miami CF': ['#EC4899', '#111111'],
  'Al Hilal': ['#1D4ED8', '#FFFFFF'],
  'Al Nassr': ['#FACC15', '#1D4ED8'],
  'Al Ittihad': ['#CA8A04', '#111111'],
  'Al Ahli': ['#15803D', '#FFFFFF'],
  'River Plate': ['#D91E18', '#FFFFFF'],
  'Boca Juniors': ['#003B73', '#FACC15'],
  'Racing Club': ['#38BDF8', '#FFFFFF'],
  Estudiantes: ['#DC2626', '#FFFFFF'],
  'Vélez Sarsfield': ['#1D4ED8', '#FFFFFF'],
  'San Lorenzo': ['#1E3A8A', '#DC2626'],
  Peñarol: ['#FACC15', '#111111'],
  Nacional: ['#1D4ED8', '#DC2626'],
  'Atl. Nacional': ['#15803D', '#FFFFFF'],
  'Colo-Colo': ['#1F2937', '#FFFFFF'],
  Olimpia: ['#18181B', '#FFFFFF'],
  'Cerro Porteño': ['#B91C1C', '#1D4ED8'],
  'LDU Quito': ['#1E293B', '#DC2626'],
  IDV: ['#1E3A8A', '#EC4899'],
};

const PALETTE = [
  ['#1D4ED8', '#FFFFFF'],
  ['#DC2626', '#FFFFFF'],
  ['#15803D', '#FFFFFF'],
  ['#CA8A04', '#111111'],
  ['#1E293B', '#FFFFFF'],
  ['#7C2D12', '#FFFFFF'],
  ['#0284C7', '#FFFFFF'],
  ['#6D28D9', '#FFFFFF'],
  ['#B91C1C', '#111111'],
  ['#0F766E', '#FFFFFF'],
];

function parseCsv(str) {
  const rows = [];
  let row = [];
  let cur = '';
  let inQ = false;
  for (let i = 0; i < str.length; i++) {
    const ch = str[i];
    if (inQ) {
      if (ch === '"' && str[i + 1] === '"') {
        cur += '"';
        i++;
      } else if (ch === '"') {
        inQ = false;
      } else {
        cur += ch;
      }
    } else {
      if (ch === '"') inQ = true;
      else if (ch === ',') {
        row.push(cur);
        cur = '';
      } else if (ch === '\n') {
        row.push(cur.replace(/\r$/, ''));
        rows.push(row);
        row = [];
        cur = '';
      } else cur += ch;
    }
  }
  if (cur.length || row.length) {
    row.push(cur);
    rows.push(row);
  }
  return rows;
}

function mapPosition(pos) {
  const p = (pos || '').toUpperCase().trim();
  if (p === 'GK') return 'GOL';
  if (p === 'LB' || p === 'RB' || p === 'LWB' || p === 'RWB') return 'LAT';
  if (p === 'CB') return 'ZAG';
  if (p === 'ST' || p === 'CF' || p === 'LW' || p === 'RW') return 'ATA';
  return 'MEI';
}

function computeAge(birthdateStr) {
  if (!birthdateStr) return 25;
  const parsed = new Date(birthdateStr);
  if (Number.isNaN(parsed.getTime())) return 25;
  const age = Math.floor(
    (new Date('2026-06-01').getTime() - parsed.getTime()) /
      (365.25 * 24 * 3600 * 1000),
  );
  return Math.max(16, Math.min(41, age));
}

function deriveTraits(row, idx, position, ovr) {
  const num = (col) => Number(row[idx[col]]) || 0;
  const traits = [];
  if (position === 'GOL') {
    if (num('gkReflexes') >= 75 || num('gkDiving') >= 75) traits.push('DEFESA');
    if (num('gkKicking') >= 72) traits.push('PASSE');
  } else {
    const candidates = [
      ['FINALIZACAO', num('finishing')],
      ['VELOCIDADE', num('pac')],
      ['ARMACAO', num('vision')],
      ['PASSE', num('shortPassing')],
      ['DRIBLE', num('dribbling')],
      ['DESARME', num('standingTackle')],
      ['CABECEIO', num('headingAccuracy')],
    ].sort((a, b) => b[1] - a[1]);
    if (candidates[0][1] >= 65) traits.push(candidates[0][0]);
    if (candidates[1][1] >= 68) traits.push(candidates[1][0]);
  }
  if (ovr >= 84 && !traits.includes('ESTRELA')) {
    if (traits.length >= 2) traits[1] = 'ESTRELA';
    else traits.push('ESTRELA');
  }
  if (traits.length === 0) {
    traits.push(position === 'GOL' ? 'DEFESA' : 'PASSE');
  }
  return traits.slice(0, 2);
}

function slugify(str) {
  return str
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');
}

function makeShortName(name) {
  const words = name
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-zA-Z0-9 ]/g, '')
    .split(/\s+/)
    .filter((w) => w && !['FC', 'SC', 'CD', 'CA', 'CF', 'AC', 'AS', 'DE', 'LA', 'EL'].includes(w.toUpperCase()));
  if (words.length >= 2) {
    return (words[0].slice(0, 2) + words[1].slice(0, 1)).toUpperCase();
  }
  return (words[0] || name.replace(/[^a-zA-Z]/g, '')).slice(0, 3).toUpperCase() || 'CLB';
}

function hashStr(s) {
  let h = 0;
  for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) >>> 0;
  return h;
}

const text = fs.readFileSync(CSV_PATH, 'utf8');
const rows = parseCsv(text);
const hdr = rows[0];
const idx = Object.fromEntries(hdr.map((h, i) => [h, i]));

const clubBuckets = new Map();

for (let i = 1; i < rows.length; i++) {
  const r = rows[i];
  if (r.length < 20) continue;
  const leagueName = (r[idx.leagueName] || '').trim();
  const teamName = (r[idx.team] || '').trim();
  if (!INCLUDED_LEAGUES.has(leagueName) || !teamName) continue;

  const key = `${teamName}__${leagueName}`;
  if (!clubBuckets.has(key)) {
    clubBuckets.set(key, { teamName, leagueName, players: [] });
  }

  const commonName = (r[idx.commonName] || '').trim();
  const fullName =
    commonName || `${(r[idx.firstName] || '').trim()} ${(r[idx.lastName] || '').trim()}`.trim();
  const ovr = Math.max(45, Math.min(95, Number(r[idx.overallRating]) || 65));
  const position = mapPosition(r[idx.position]);
  const age = computeAge(r[idx.birthdate]);
  const natRaw = (r[idx.nationality] || '').trim();
  const nationality =
    NATIONALITY_TO_CODE[natRaw] || natRaw.slice(0, 2).toUpperCase() || 'XX';
  const traits = deriveTraits(r, idx, position, ovr);

  clubBuckets.get(key).players.push({
    id: `eafc-${r[idx.id]}`,
    name: fullName,
    nationality,
    position,
    age,
    strength: ovr,
    traits,
  });
}

// Keep clubs with at least 11 players, dedup club IDs
const foreignClubs = [];
const usedIds = new Set();

for (const bucket of clubBuckets.values()) {
  if (bucket.players.length < 11) continue;

  // Pick up to 20 best players ensuring at least 2 GKs
  const gks = bucket.players
    .filter((p) => p.position === 'GOL')
    .sort((a, b) => b.strength - a.strength);
  const outfield = bucket.players
    .filter((p) => p.position !== 'GOL')
    .sort((a, b) => b.strength - a.strength);

  const selected = [
    ...gks.slice(0, 2),
    ...outfield.slice(0, 18),
  ];

  // Infer country for Libertadores/Sudamericana clubs from majority player nationality
  let country = LEAGUE_DEFAULT_COUNTRY[bucket.leagueName];
  if (!country) {
    const counts = {};
    for (const p of bucket.players) {
      counts[p.nationality] = (counts[p.nationality] || 0) + 1;
    }
    const topNat = Object.entries(counts).sort((a, b) => b[1] - a[1])[0]?.[0];
    country = topNat || 'AR';
  }

  // Skip any Brazilian club if somehow present in foreign list
  if (country === 'BR') continue;

  let id = `ext-${slugify(bucket.teamName)}`;
  if (usedIds.has(id)) {
    id = `${id}-${country.toLowerCase()}`;
  }
  usedIds.add(id);

  const top11 = [...selected]
    .sort((a, b) => b.strength - a.strength)
    .slice(0, 11);
  const avgOvr = Math.round(
    top11.reduce((s, p) => s + p.strength, 0) / top11.length,
  );
  const reputation = Math.max(55, Math.min(96, avgOvr + 2));

  const colors =
    KNOWN_CLUB_COLORS[bucket.teamName] ||
    PALETTE[hashStr(bucket.teamName) % PALETTE.length];

  const initialCash = Math.round(
    Math.pow(Math.max(1, reputation - 45) / 10, 2.3) * 1_800_000,
  );

  foreignClubs.push({
    id,
    name: bucket.teamName,
    shortName: makeShortName(bucket.teamName),
    country,
    leagueName: bucket.leagueName,
    primaryColor: colors[0],
    secondaryColor: colors[1],
    reputation,
    stadiumName: `Estádio ${bucket.teamName}`,
    stadiumCapacity: reputation >= 85 ? 60000 : reputation >= 78 ? 42000 : 28000,
    initialCash,
    players: selected,
  });
}

foreignClubs.sort((a, b) => b.reputation - a.reputation);

const output = {
  source: 'EA FC 26 Dataset',
  leagues: [...INCLUDED_LEAGUES],
  foreignClubs,
};

fs.writeFileSync(OUT_PATH, JSON.stringify(output), 'utf8');

const totalPlayers = foreignClubs.reduce((s, c) => s + c.players.length, 0);
const byLeague = {};
const saClubs = foreignClubs.filter((c) =>
  ['AR', 'UY', 'CO', 'CL', 'PY', 'EC', 'PE', 'BO', 'VE'].includes(c.country),
);
const brPlayers = foreignClubs.flatMap((c) =>
  c.players.filter((p) => p.nationality === 'BR'),
);

for (const c of foreignClubs) {
  byLeague[c.leagueName] = (byLeague[c.leagueName] || 0) + 1;
}

console.log('Wrote:', OUT_PATH);
console.log('File size KB:', Math.round(fs.statSync(OUT_PATH).size / 1024));
console.log('Total foreign clubs:', foreignClubs.length);
console.log('Total foreign players:', totalPlayers);
console.log('South American clubs:', saClubs.length);
console.log('Real Brazilian players abroad:', brPlayers.length);
console.log('Top 10 Brazilian stars abroad:', brPlayers.sort((a,b)=>b.strength-a.strength).slice(0,10).map(p=>`${p.name} (${p.strength})`));
console.log('Clubs by league:', byLeague);
