import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';

const EAFC_CSV =
  'C:/Users/mathe/.gemini/antigravity/brain/45d7e8c9-7a78-4584-b9de-8f5876a823e2/scratch/dataset/ea_fc26_players.csv';
const TM_DIR =
  'C:/Users/mathe/.gemini/antigravity/brain/45d7e8c9-7a78-4584-b9de-8f5876a823e2/scratch/tm';

const BRAZIL_JSON_PATH = path.resolve(
  'c:/FOOTBRAS/data/default-pack/brazil-clubs.json',
);
const FOREIGN_JSON_PATH = path.resolve(
  'c:/FOOTBRAS/data/default-pack/foreign-leagues.json',
);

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

function readGzCsv(filename) {
  const str = zlib
    .gunzipSync(fs.readFileSync(path.join(TM_DIR, filename)))
    .toString('utf8');
  const rows = parseCsv(str);
  const hdr = rows[0];
  const idx = Object.fromEntries(hdr.map((h, i) => [h, i]));
  return { hdr, idx, rows: rows.slice(1) };
}

function norm(s) {
  return (s || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

function isoDateFromAny(str) {
  if (!str) return '';
  if (/^\d{4}-\d{2}-\d{2}/.test(str)) return str.slice(0, 10);
  const d = new Date(str);
  if (Number.isNaN(d.getTime())) return '';
  return d.toISOString().slice(0, 10);
}

function computeAgeFromIso(iso) {
  if (!iso) return 25;
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return 25;
  const age = Math.floor(
    (new Date('2026-07-06').getTime() - d.getTime()) /
      (365.25 * 24 * 3600 * 1000),
  );
  return Math.max(16, Math.min(41, age));
}

const COUNTRY_NAME_TO_CODE = {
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
  'Korea, South': 'KR',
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
  Ireland: 'IE',
  'Republic of Ireland': 'IE',
  Turkey: 'TR',
  'Türkiye': 'TR',
  Ukraine: 'UA',
  Canada: 'CA',
  Australia: 'AU',
  Angola: 'AO',
  Panama: 'PA',
};

function mapTmPosition(position, subPosition) {
  const sub = (subPosition || '').toLowerCase();
  const pos = (position || '').toLowerCase();
  if (pos === 'goalkeeper' || sub === 'goalkeeper') return 'GOL';
  if (sub.includes('left-back') || sub.includes('right-back')) return 'LAT';
  if (sub.includes('centre-back') || pos === 'defender') return 'ZAG';
  if (
    sub.includes('forward') ||
    sub.includes('striker') ||
    sub.includes('winger') ||
    pos === 'attack'
  ) {
    return 'ATA';
  }
  return 'MEI';
}

function estimateStrengthFromMarketValue(mvEur, highestMvEur, age, caps) {
  const mv = Number(mvEur) || 0;
  const peak = Number(highestMvEur) || mv;
  // Blend current value (75%) with peak value (25%) so experienced stars like Neymar/Arrascaeta/Hulk keep realistic strength
  const effectiveEur = Math.max(150_000, mv * 0.78 + peak * 0.22);
  const logScore = Math.log10(effectiveEur); // 5.18 (150k) .. 8.3 (200M)
  let str = 56 + (logScore - 5.0) * 10.6;
  if (caps >= 30) str += 2;
  else if (caps >= 10) str += 1;
  if (age <= 20 && mv >= 5_000_000) str += 1;
  return Math.max(55, Math.min(91, Math.round(str)));
}

function defaultTraitsForPos(pos, strength, seedNum) {
  const map = {
    GOL: ['DEFESA', 'PASSE'],
    LAT: ['VELOCIDADE', 'DESARME', 'PASSE'],
    ZAG: ['DESARME', 'CABECEIO', 'PASSE'],
    MEI: ['ARMACAO', 'PASSE', 'DRIBLE', 'DESARME'],
    ATA: ['FINALIZACAO', 'VELOCIDADE', 'DRIBLE', 'CABECEIO'],
  };
  const pool = map[pos] || ['PASSE', 'VELOCIDADE'];
  const t1 = pool[seedNum % pool.length];
  const t2 =
    strength >= 82
      ? 'ESTRELA'
      : pool[(seedNum + 1) % pool.length];
  return t1 === t2 ? [t1] : [t1, t2];
}

// ============================================================
// 1. Load EA FC 26 lookup by (birthdate + normalized name)
// ============================================================
const eafcRows = parseCsv(fs.readFileSync(EAFC_CSV, 'utf8'));
const eHdr = eafcRows[0];
const eIdx = Object.fromEntries(eHdr.map((h, i) => [h, i]));

const eafcByBirthAndName = new Map();
const eafcByBirthAndLast = new Map();

for (let i = 1; i < eafcRows.length; i++) {
  const r = eafcRows[i];
  if (r.length < 20) continue;
  const dob = isoDateFromAny(r[eIdx.birthdate]);
  const common = (r[eIdx.commonName] || '').trim();
  const full = `${(r[eIdx.firstName] || '').trim()} ${(r[eIdx.lastName] || '').trim()}`.trim();
  const ovr = Number(r[eIdx.overallRating]) || 65;
  const rec = {
    id: `eafc-${r[eIdx.id]}`,
    name: common || full,
    fullName: full,
    dob,
    ovr,
  };
  if (dob) {
    eafcByBirthAndName.set(`${dob}|${norm(full)}`, rec);
    if (common) eafcByBirthAndName.set(`${dob}|${norm(common)}`, rec);
    const last = norm(r[eIdx.lastName]);
    if (last && !eafcByBirthAndLast.has(`${dob}|${last}`)) {
      eafcByBirthAndLast.set(`${dob}|${last}`, rec);
    }
  }
}

// ============================================================
// 2. Load Transfermarkt tables
// ============================================================
const tmClubs = readGzCsv('clubs.csv.gz');
const tmPlayers = readGzCsv('players.csv.gz');
const tmTransfers = readGzCsv('transfers.csv.gz');

// Build map of TM club_id -> club name & domestic_competition_id
const tmClubById = new Map();
for (const r of tmClubs.rows) {
  tmClubById.set(r[tmClubs.idx.club_id], {
    id: r[tmClubs.idx.club_id],
    name: r[tmClubs.idx.name],
    compId: r[tmClubs.idx.domestic_competition_id],
    lastSeason: Number(r[tmClubs.idx.last_season]) || 0,
  });
}

// Map our brazil-clubs.json IDs <-> Transfermarkt BRA1 club_ids
const TM_TO_OUR_BRA_ID = {
  '614': 'flamengo',
  '1023': 'palmeiras',
  '330': 'atletico-mg',
  '537': 'botafogo',
  '585': 'sao-paulo',
  '6600': 'internacional',
  '210': 'gremio',
  '199': 'corinthians',
  '2462': 'fluminense',
  '609': 'cruzeiro',
  '10010': 'bahia',
  '10870': 'fortaleza',
  '978': 'vasco',
  '8793': 'bragantino',
  '221': 'santos',
  '2125': 'vitoria',
  '10492': 'juventude',
  '8718': 'sport',
  '2029': 'ceara',
  '3876': 'mirassol',
  '679': 'athletico-pr',
  '776': 'coritiba',
  '10997': 'remo',
  '17776': 'chapecoense',
};

// Also build latest transfer per TM player_id (for accurate 2025/2026 club tracking)
const tmLatestTransfer = new Map();
for (const r of tmTransfers.rows) {
  const pid = r[tmTransfers.idx.player_id];
  const date = r[tmTransfers.idx.transfer_date] || '';
  const prev = tmLatestTransfer.get(pid);
  if (!prev || date > prev.date) {
    tmLatestTransfer.set(pid, {
      date,
      toClubId: r[tmTransfers.idx.to_club_id],
      toClubName: r[tmTransfers.idx.to_club_name],
      fromClubName: r[tmTransfers.idx.from_club_name],
    });
  }
}

// Index all TM players by dob+name for matching against foreign-leagues.json
const tmPlayerByDobName = new Map();
const tmPlayerByDobLast = new Map();
const tmPlayersByOurBraClub = new Map();

for (const r of tmPlayers.rows) {
  const pid = r[tmPlayers.idx.player_id];
  const name = (r[tmPlayers.idx.name] || '').trim();
  const lastSeason = Number(r[tmPlayers.idx.last_season]) || 0;
  const dob = isoDateFromAny(r[tmPlayers.idx.date_of_birth]);
  const curClubId = r[tmPlayers.idx.current_club_id];
  const curClubName = (r[tmPlayers.idx.current_club_name] || '').trim();
  const latestT = tmLatestTransfer.get(pid);
  // Use latest transfer if it's from 2025-07-01 onward and has a real toClubName
  const effectiveClubId =
    latestT && latestT.date >= '2025-07-01' && latestT.toClubId
      ? latestT.toClubId
      : curClubId;
  const effectiveClubName =
    latestT && latestT.date >= '2025-07-01' && latestT.toClubName
      ? latestT.toClubName
      : curClubName;

  const pObj = {
    tmId: pid,
    name,
    dob,
    lastSeason,
    effectiveClubId,
    effectiveClubName,
    curClubId,
    position: mapTmPosition(r[tmPlayers.idx.position], r[tmPlayers.idx.sub_position]),
    nationality:
      COUNTRY_NAME_TO_CODE[(r[tmPlayers.idx.country_of_citizenship] || '').trim()] ||
      'BR',
    mvEur: Number(r[tmPlayers.idx.market_value_in_eur]) || 0,
    highestMvEur: Number(r[tmPlayers.idx.highest_market_value_in_eur]) || 0,
    caps: Number(r[tmPlayers.idx.international_caps]) || 0,
  };

  if (dob && lastSeason >= 2024) {
    tmPlayerByDobName.set(`${dob}|${norm(name)}`, pObj);
    const parts = norm(name).split(' ');
    const last = parts[parts.length - 1];
    if (last && !tmPlayerByDobLast.has(`${dob}|${last}`)) {
      tmPlayerByDobLast.set(`${dob}|${last}`, pObj);
    }
  }

  // Group players belonging to our Brazilian clubs
  const ourBraId = TM_TO_OUR_BRA_ID[effectiveClubId] || TM_TO_OUR_BRA_ID[curClubId];
  if (ourBraId) {
    const clubMeta = tmClubById.get(effectiveClubId) || tmClubById.get(curClubId);
    const minSeason = clubMeta && clubMeta.lastSeason >= 2025 ? 2025 : 2024;
    if (lastSeason >= minSeason) {
      if (!tmPlayersByOurBraClub.has(ourBraId)) {
        tmPlayersByOurBraClub.set(ourBraId, []);
      }
      tmPlayersByOurBraClub.get(ourBraId).push(pObj);
    }
  }
}

// ============================================================
// 3. Populate real squads into data/default-pack/brazil-clubs.json
// ============================================================
const brazilData = JSON.parse(fs.readFileSync(BRAZIL_JSON_PATH, 'utf8'));
const placedPlayerKeys = new Set(); // dob|normName to avoid duplicates across clubs
let braClubsUpdated = 0;
let braPlayersTotal = 0;

for (const club of brazilData.clubs) {
  const candidates = tmPlayersByOurBraClub.get(club.id);
  if (!candidates || candidates.length < 15) {
    delete club.players; // Let engine generate balanced squad for clubs not in TM BRA1
    continue;
  }

  // Deduplicate by tmId & sort by market value
  const unique = [];
  const seenTm = new Set();
  for (const p of candidates) {
    if (seenTm.has(p.tmId)) continue;
    seenTm.add(p.tmId);
    unique.push(p);
  }
  unique.sort((a, b) => b.mvEur - a.mvEur || b.highestMvEur - a.highestMvEur);

  const gks = unique.filter((p) => p.position === 'GOL');
  const outfield = unique.filter((p) => p.position !== 'GOL');
  const picked = [...gks.slice(0, 3), ...outfield.slice(0, 20)].slice(0, 23);

  const packPlayers = picked.map((p, idx) => {
    const eafcMatch =
      (p.dob && eafcByBirthAndName.get(`${p.dob}|${norm(p.name)}`)) || null;
    const age = computeAgeFromIso(p.dob);
    const strength = eafcMatch
      ? eafcMatch.ovr
      : estimateStrengthFromMarketValue(p.mvEur, p.highestMvEur, age, p.caps);

    if (p.dob) {
      placedPlayerKeys.add(`${p.dob}|${norm(p.name)}`);
    }
    placedPlayerKeys.add(`name|${norm(p.name)}`);

    // Convert EUR market value to BRL-ish game scale (~3.5x-4x capped cleanly for game economy)
    const mvBrl =
      p.mvEur > 0
        ? Math.max(250_000, Math.round((p.mvEur * 1.4) / 50_000) * 50_000)
        : undefined;

    return {
      id: `tm-${p.tmId}`,
      name: p.name,
      nationality: p.nationality,
      position: p.position,
      age,
      strength,
      traits: defaultTraitsForPos(p.position, strength, Number(p.tmId) || idx),
      ...(mvBrl ? { marketValue: mvBrl } : {}),
    };
  });

  club.players = packPlayers;
  braClubsUpdated++;
  braPlayersTotal += packPlayers.length;
}

fs.writeFileSync(BRAZIL_JSON_PATH, JSON.stringify(brazilData, null, 2), 'utf8');

// ============================================================
// 4. Adjust Foreign Club Transfers using Transfermarkt 2026 data
// ============================================================
const foreignData = JSON.parse(fs.readFileSync(FOREIGN_JSON_PATH, 'utf8'));

// Build normalized lookup for our foreign clubs (with common Transfermarkt aliases)
const ALIASES = {
  'fc bayern munchen': ['bayern munich', 'fc bayern munich', 'fc bayern munchen'],
  'manchester utd': ['manchester united', 'man utd', 'manchester utd'],
  'manchester city': ['man city', 'manchester city'],
  'tottenham hotspur': ['tottenham', 'tottenham hotspur', 'spurs'],
  'paris sg': ['paris saint germain', 'paris sg', 'psg'],
  'atletico de madrid': ['atletico madrid', 'atletico de madrid', 'club atletico de madrid'],
  'fc barcelona': ['barcelona', 'fc barcelona'],
  'real madrid': ['real madrid', 'real madrid cf'],
  'bayer 04 leverkusen': ['bayer 04 leverkusen', 'leverkusen'],
  'borussia dortmund': ['borussia dortmund', 'dortmund'],
  'rb leipzig': ['rb leipzig', 'rasenballsport leipzig'],
  'milano fc': ['ac milan', 'milan'],
  inter: ['inter milan', 'inter', 'internazionale', 'fc internazionale milano'],
  'sl benfica': ['benfica', 'sl benfica'],
  'fc porto': ['fc porto', 'porto'],
  'sporting cp': ['sporting cp', 'sporting lisbon'],
  'newcastle utd': ['newcastle united', 'newcastle', 'newcastle utd'],
  'nott m forest': ['nottingham forest', 'nottm forest'],
  'west ham': ['west ham united', 'west ham'],
  wolves: ['wolverhampton wanderers', 'wolves'],
  'crystal palace': ['crystal palace'],
  'aston villa': ['aston villa'],
  'brighton': ['brighton hove albion', 'brighton and hove albion'],
  'al hilal': ['al hilal sfc', 'al hilal'],
  'al nassr': ['al nassr fc', 'al nassr'],
  'al ittihad': ['al ittihad club', 'al ittihad'],
  'al ahli': ['al ahli sfc', 'al ahli'],
  'inter miami cf': ['inter miami', 'inter miami cf'],
  'orlando city': ['orlando city sc', 'orlando city'],
};

function stripGenericPrefixSuffix(n) {
  return n
    .replace(/^(fc|cf|sc|ac|as|cd|ca|sl|ss|us|rc|rcd|ud|sd|sv|vfl|vfb|tsg|sk|fk|nk|bsc|fsv)\s+/g, '')
    .replace(/\s+(fc|cf|sc|cp|sfc)$/g, '')
    .trim();
}

const foreignClubByNormName = new Map();
for (const fc of foreignData.foreignClubs) {
  const n = norm(fc.name);
  foreignClubByNormName.set(n, fc);
  const stripped = stripGenericPrefixSuffix(n);
  // Only register stripped alias when it has >= 5 chars and isn't ambiguous (e.g. 'manchester', 'inter', 'athletic')
  if (stripped && stripped.length >= 5 && !foreignClubByNormName.has(stripped)) {
    foreignClubByNormName.set(stripped, fc);
  }
  for (const [key, list] of Object.entries(ALIASES)) {
    if (n === key) {
      for (const alias of list) {
        foreignClubByNormName.set(norm(alias), fc);
      }
    }
  }
}

function findForeignClubByTmName(tmClubName) {
  if (!tmClubName) return null;
  const n = norm(tmClubName);
  if (foreignClubByNormName.has(n)) return foreignClubByNormName.get(n);
  const stripped = stripGenericPrefixSuffix(n);
  if (stripped && foreignClubByNormName.has(stripped)) {
    return foreignClubByNormName.get(stripped);
  }
  return null;
}

// Build map from eafc id -> dob for accurate TM lookup
const eafcDobById = new Map();
const eafcFullById = new Map();
for (let i = 1; i < eafcRows.length; i++) {
  const r = eafcRows[i];
  if (r.length < 20) continue;
  const eid = `eafc-${r[eIdx.id]}`;
  eafcDobById.set(eid, isoDateFromAny(r[eIdx.birthdate]));
  eafcFullById.set(
    eid,
    `${(r[eIdx.firstName] || '').trim()} ${(r[eIdx.lastName] || '').trim()}`.trim(),
  );
}

let movedForeignCount = 0;
let removedDuplicateToBrazil = 0;
const sampleMoves = [];

// Collect transfers to apply
const movesToApply = [];

for (const fc of foreignData.foreignClubs) {
  const kept = [];
  for (const p of fc.players) {
    const dob = eafcDobById.get(p.id) || '';
    const fullName = eafcFullById.get(p.id) || p.name;

    // Remove if already placed in a Brazilian club via Transfermarkt 2026!
    if (
      (dob && placedPlayerKeys.has(`${dob}|${norm(fullName)}`)) ||
      (dob && placedPlayerKeys.has(`${dob}|${norm(p.name)}`))
    ) {
      removedDuplicateToBrazil++;
      continue;
    }

    // Match against Transfermarkt player record using DOB + name
    const tmMatch =
      (dob && tmPlayerByDobName.get(`${dob}|${norm(fullName)}`)) ||
      (dob && tmPlayerByDobName.get(`${dob}|${norm(p.name)}`)) ||
      null;

    if (tmMatch && tmMatch.effectiveClubName) {
      // Check if transferred to a Brazilian club we track
      if (TM_TO_OUR_BRA_ID[tmMatch.effectiveClubId]) {
        removedDuplicateToBrazil++;
        continue;
      }
      const destClub = findForeignClubByTmName(tmMatch.effectiveClubName);
      if (destClub && destClub.id !== fc.id) {
        movesToApply.push({ player: p, fromClub: fc, toClub: destClub });
        if (p.strength >= 82 && sampleMoves.length < 15) {
          sampleMoves.push(
            `${p.name} (${p.strength}): ${fc.name} -> ${destClub.name}`,
          );
        }
        movedForeignCount++;
        continue;
      }
    }

    kept.push(p);
  }
  fc.players = kept;
}

for (const move of movesToApply) {
  if (!move.toClub.players.some((x) => x.id === move.player.id)) {
    move.toClub.players.push(move.player);
  }
}

// Re-trim each foreign club to max 22 best players (keeping >= 2 GKs) & recalc reputation
for (const fc of foreignData.foreignClubs) {
  const gks = fc.players
    .filter((p) => p.position === 'GOL')
    .sort((a, b) => b.strength - a.strength);
  const out = fc.players
    .filter((p) => p.position !== 'GOL')
    .sort((a, b) => b.strength - a.strength);
  fc.players = [...gks.slice(0, 3), ...out.slice(0, 19)].slice(0, 22);

  if (fc.players.length >= 11) {
    const top11 = [...fc.players]
      .sort((a, b) => b.strength - a.strength)
      .slice(0, 11);
    const avg = Math.round(top11.reduce((s, p) => s + p.strength, 0) / 11);
    fc.reputation = Math.max(55, Math.min(96, avg + 2));
  }
}

foreignData.source = 'EA FC 26 + Transfermarkt Datasets (2026-07-06)';
fs.writeFileSync(FOREIGN_JSON_PATH, JSON.stringify(foreignData), 'utf8');

console.log('=== SYNC SUMMARY ===');
console.log(`Brazilian clubs updated with real TM 2026 squads: ${braClubsUpdated}/80 (${braPlayersTotal} players)`);
console.log(`Foreign players moved via TM 2026 transfers: ${movedForeignCount}`);
console.log(`Foreign players removed (now in Brazilian clubs): ${removedDuplicateToBrazil}`);
console.log('\nSample high-profile transfers applied:');
for (const m of sampleMoves) console.log('  ' + m);

console.log('\nSample Brazilian club squads generated:');
for (const id of ['flamengo', 'palmeiras', 'corinthians', 'santos']) {
  const c = brazilData.clubs.find((x) => x.id === id);
  const top5 = [...(c.players || [])]
    .sort((a, b) => b.strength - a.strength)
    .slice(0, 5)
    .map((p) => `${p.name} (${p.position} ${p.strength})`);
  console.log(`  ${c.name} (${c.players?.length || 0}): ${top5.join(', ')}`);
}
