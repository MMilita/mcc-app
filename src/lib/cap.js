// Regole economiche dal Regolamento MCC (par. 3, 3.1, 4.4)
export const SEASON_KEY = '2026/2027';
export const CAP = 120;
export const APRON = 150;
export const FLOOR = 96;
// stagione precedente: '2027/2028' → '2026/2027' (vale per qualsiasi anno)
const seasonBefore = (s) => { const y = +String(s).slice(0, 4); return `${y - 1}/${y}`; };

const r1 = (x) => Math.round(x * 10) / 10;
// taglio: pesa il 50% dello stipendio, arrotondato per difetto alla prima cifra decimale
export const cutWeight = (salary) => Math.floor((salary * 0.5 + 1e-9) * 10) / 10;

// stagione (es. '2026/2027') in cui cade una data ISO: la stagione parte a luglio
export function seasonOfDate(iso) {
  if (!iso) return SEASON_KEY;
  const y = +iso.slice(0, 4), m = +iso.slice(5, 7);
  const start = m >= 7 ? y : y - 1;
  return `${start}/${start + 1}`;
}

// Rookie Scale (art. 4.9): contratto di 4 stagioni, 1°-2° anno garantiti, 3°-4° Team Option
// esercitabile solo a fine 2° anno. I contratti FA durano al massimo 3 anni, quindi 4 stagioni = rookie.
export const isRookieScale = (p) => p?.rookie ?? Object.keys(p?.salaries || {}).length === 4;

// tipo di contratto del giocatore (scelto dal Commissioner; rookie dedotto dalle 4 stagioni se non impostato)
// RFA (art. 4.7): rifirma annuale del giocatore dichiarato Restricted Free Agent. Vale solo per la stagione
// in cui è stata dichiarata (p.rfa = '2026/2027'; il vecchio valore true = stagione 2026/2027): le stagioni
// precedenti restano col loro tipo di contratto.
const RFA_LEGACY_SEASON = '2026/2027';
export const rfaSeason = (p) => (!p?.rfa ? null : typeof p.rfa === 'string' ? p.rfa : RFA_LEGACY_SEASON);
const baseType = (p) => (isRookieScale(p) ? 'rookie' : 'std');
export const contractType = (p, season = SEASON_KEY) => (rfaSeason(p) === season ? 'rfa' : baseType(p));
// tipo per una singola stagione: i rookie si dividono in anni garantiti (1°-2°) e Team Option (3°-4°)
export const CONTRACT_KINDS = { std: 'Standard', rfa: 'RFA', rookie: 'Rookie · anni garantiti', to: 'Rookie · Team Option' };
export function contractKind(p, season = SEASON_KEY) {
  const t = contractType(p, season);
  if (t !== 'rookie') return t;
  return Object.keys(p.salaries || {}).sort().indexOf(season) >= 2 ? 'to' : 'rookie';
}

// peso sul cap di un giocatore tagliato in una stagione: 50% dello stipendio,
// ma 0 sugli anni di Team Option se il rookie è stato tagliato nei primi due anni (non ancora garantiti)
export function cutCharge(p, season = SEASON_KEY) {
  const sal = p?.salaries?.[season];
  if (!sal) return 0;
  if (isRookieScale(p)) {
    const years = Object.keys(p.salaries).sort();
    const cutIdx = years.indexOf(seasonOfDate(p.cutAt));
    const idx = years.indexOf(season);
    if (idx >= 2 && (cutIdx === -1 || cutIdx < 2)) return 0;
  }
  return cutWeight(sal);
}

export function salaryOf(contract, season = SEASON_KEY) {
  return contract?.salaries?.[season] ?? 0;
}

export function capSummary(franchise, season = SEASON_KEY) {
  const active = (franchise?.roster || []).filter((p) => salaryOf(p, season) > 0);
  const activeTotal = active.reduce((s, p) => s + salaryOf(p, season), 0);
  const cutTotal = (franchise?.cut || []).reduce((s, p) => s + cutCharge(p, season), 0);
  // Injury List: lo stipendio salvato è già ridotto al 10% (recupero del 90%)
  const ilTotal = (franchise?.injured || []).reduce((s, p) => s + salaryOf(p, season), 0);
  const raw = r1(activeTotal + cutTotal + ilTotal);
  // Regolamento 3.1: se al termine del FantaDraft il monte stipendi superava il cap,
  // quella cifra è il minimo conteggiato a fine stagione (non si può scendere sotto)
  const draftTotal = franchise?.draftTotals?.[season] ?? null;
  const draftFloor = draftTotal != null && draftTotal > CAP ? draftTotal : null;
  // total = monte stipendi attuale (scende con i tagli); counted = cifra che conterà a fine stagione
  const total = raw;
  const counted = draftFloor != null ? Math.max(raw, draftFloor) : raw;
  const over = r1(Math.max(0, counted - CAP));
  // luxury tax: 1 € per milione oltre il cap, 2 € se sforato anche la stagione precedente
  const prevSeason = seasonBefore(season);
  const prevTotal = prevSeason ? (franchise?.capTotals?.[prevSeason] ?? null) : null;
  const secondYear = prevTotal != null && prevTotal > CAP;
  const taxRate = secondYear ? 2 : 1;
  const prev2 = seasonBefore(prevSeason);
  const prev2Total = prev2 ? (franchise?.capTotals?.[prev2] ?? null) : null;
  const thirdYearRisk = secondYear && prev2Total != null && prev2Total > CAP; // vietato il 3° anno consecutivo (art. 3.1)
  return {
    total,
    counted,
    rawTotal: raw,
    draftTotal,
    draftFloor,
    taxRate,
    taxEuro: r1(over * taxRate),
    secondYear,
    thirdYearRisk,
    activeTotal: r1(activeTotal),
    cutTotal: r1(cutTotal),
    ilTotal: r1(ilTotal),
    space: r1(CAP - total),
    apronSpace: r1(APRON - total),
    over,
    players: active.length,
    status: counted > APRON ? 'apron' : counted > CAP ? 'tax' : total < FLOOR ? 'floor' : 'ok',
  };
}

// Storico del cap delle stagioni chiuse (art. 3.1: la luxury tax non si può fare per tre stagioni consecutive).
// capTotals[stagione] = cap finale registrato (dal file Excel o con "Chiudi stagione"), taxPaid[stagione] = € pagati.
export const pastSeasons = (n = 3, season = SEASON_KEY) => {
  const out = []; let s = season;
  for (let i = 0; i < n; i++) { s = seasonBefore(s); out.unshift(s); }
  return out;
};
export function capHistory(franchise, n = 3, season = SEASON_KEY) {
  return pastSeasons(n, season).map((s) => {
    const total = franchise?.capTotals?.[s] ?? null;
    const tax = franchise?.taxPaid?.[s] ?? null;
    return { season: s, total, tax, lt: total != null ? total > CAP : tax != null ? tax > 0 : null };
  });
}
export const shortSeason = (s) => `${s.slice(2, 4)}/${s.slice(7)}`;

export function roleCounts(roster = []) {
  return roster.reduce((acc, p) => ({ ...acc, [p.role]: (acc[p.role] || 0) + 1 }), {});
}

// Normalizzazione nomi per collegare contratti (Excel) e giocatori Dunkest
export function normName(s = '') {
  return s
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/\b(jr|sr|ii|iii|iv)\b\.?/g, '')
    .replace(/[^a-z ]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

// Stesso giocatore con nome breve/lungo: Nic/Nicolas Claxton, Ron/Ronald Holland, Tobi/Tobias Lawal, EJ/Elijah Harkless.
// Serve lo stesso cognome; i nomi devono essere uno l'abbreviazione dell'altro (Seth e Stephen Curry restano distinti).
const NICK = { ej: 'elijah', aj: 'anthony', cj: 'christopher', pj: 'paul', tj: 'terrence', gg: 'gregory' };
export function sameNickName(a, b) {
  const x = normName(a).split(' '), y = normName(b).split(' ');
  if (x.at(-1) !== y.at(-1) || !x[0] || !y[0]) return false;
  const f = x[0], g = y[0];
  return f === g || (Math.min(f.length, g.length) >= 3 && (f.startsWith(g) || g.startsWith(f))) || NICK[f] === g || NICK[g] === f;
}

// Varianti di grafia usate nei fogli della lega
const ALIASES = { 'jacob poeltl': 'jakob poeltl', 'maxime rainaud': 'maxime raynaud', 'alexandre sarr': 'alex sarr', 'paskal siakam': 'pascal siakam' };
export const keyOf = (name) => {
  const n = normName(name);
  return ALIASES[n] || n;
};

// Distanza dal cap come la legge il Commissioner: "−3,2" = 3,2 di spazio libero (verde), "+5,0" = 5 oltre il cap (rosso)
export const capDelta = (space) => (space >= 0 ? `−${fmtNum(space)}` : `+${fmtNum(-space)}`);
const fmtNum = (n) => (Math.round(n * 10) / 10).toLocaleString('it-IT', { minimumFractionDigits: 1, maximumFractionDigits: 1 });
