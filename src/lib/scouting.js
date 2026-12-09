// Informazioni da fantallenatore sul giocatore: disponibilità, forma, minuti, prossimo avversario.
// Tutto calcolato da dati già presenti (sync Dunkest, infortuni CBS, difese per ruolo, log partite).

const INJ = {
  shoulder: 'spalla', foot: 'piede', calf: 'polpaccio', toe: 'dito del piede', knee: 'ginocchio', ankle: 'caviglia',
  hamstring: 'bicipite femorale', back: 'schiena', hip: 'anca', groin: 'inguine', wrist: 'polso', hand: 'mano',
  illness: 'malattia', concussion: 'commozione cerebrale', achilles: 'tendine d\'Achille', thumb: 'pollice', finger: 'dito',
  elbow: 'gomito', quadriceps: 'quadricipite', quad: 'quadricipite', leg: 'gamba', shin: 'tibia', abdomen: 'addome',
  oblique: 'obliquo', rib: 'costole', ribs: 'costole', neck: 'collo', eye: 'occhio', nose: 'naso', face: 'viso',
  rest: 'riposo', personal: 'motivi personali', "coach's decision": 'scelta tecnica', 'not injury related': 'non legato a infortuni',
  heel: 'tallone', pelvis: 'bacino', head: 'testa', chest: 'petto', lower: 'parte bassa', forearm: 'avambraccio',
  'g league': 'in G League', suspension: 'squalifica', undisclosed: 'non comunicato', adductor: 'adduttore',
};
const MONTHS = { Jan: 'gen', Feb: 'feb', Mar: 'mar', Apr: 'apr', May: 'mag', Jun: 'giu', Jul: 'lug', Aug: 'ago', Sep: 'set', Oct: 'ott', Nov: 'nov', Dec: 'dic' };
const itDate = (s) => s.replace(/\b(Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)\s+(\d{1,2})\b/g, (_, m, d) => `${d} ${MONTHS[m]}`);

export const injuryIt = (s = '') => INJ[s.trim().toLowerCase()] || s;
export function statusIt(s = '') {
  const t = s.trim();
  let m;
  if ((m = /^Expected to be out until at least (.+)$/i.exec(t))) return `fuori almeno fino al ${itDate(m[1])}`;
  if (/^Out for the season$/i.test(t)) return 'fuori per il resto della stagione';
  if (/^Game Time Decision$/i.test(t)) return 'in dubbio: si decide prima della partita';
  if (/^Day-To-Day$/i.test(t)) return 'da valutare giorno per giorno';
  if (/^Out$/i.test(t)) return 'fuori';
  if (/^Questionable$/i.test(t)) return 'in dubbio';
  if (/^Probable$/i.test(t)) return 'probabile';
  return itDate(t);
}

const avg = (a) => (a.length ? a.reduce((s, x) => s + x, 0) / a.length : null);

// forma: media FPT ultime 5 contro la media stagione
export function formOf(games, seasonPdk) {
  const g = (games || []).filter((x) => x.min > 0);
  const l5 = avg(g.slice(-5).map((x) => x.pdk));
  const base = seasonPdk || avg(g.map((x) => x.pdk));
  if (l5 == null || !base) return null;
  const diff = (l5 - base) / base;
  const label = diff >= 0.15 ? 'In forma' : diff <= -0.15 ? 'In calo' : 'Nella sua media';
  const tone = diff >= 0.15 ? 'ok' : diff <= -0.15 ? 'bad' : '';
  return { l5, base, diff, label, tone };
}

// minuti: ultime 5 contro stagione (ruolo in crescita o in calo)
export function minutesOf(games, seasonMin) {
  const g = (games || []).slice(-5);
  const m5 = avg(g.map((x) => x.min));
  if (m5 == null || !seasonMin) return null;
  const diff = m5 - seasonMin;
  return { m5, season: seasonMin, diff, label: diff >= 4 ? 'minuti in aumento' : diff <= -4 ? 'minuti in calo' : 'minuti stabili' };
}

// prossimo avversario: quanto concede al ruolo (1 = concede di più su 30)
export function matchupOf(defense, opp, role) {
  const d = defense?.[opp]?.[role];
  if (!d) return null;
  const n = Object.keys(defense).length || 30;
  const tone = d.rank <= 10 ? 'ok' : d.rank > n - 10 ? 'bad' : '';
  const label = d.rank <= 10 ? 'Sfida favorevole' : d.rank > n - 10 ? 'Sfida difficile' : 'Sfida nella media';
  return { ...d, n, tone, label };
}

// precedenti in stagione contro la stessa squadra
export function vsOpp(games, opp) {
  const g = (games || []).filter((x) => x.opp === opp && x.min > 0);
  return g.length ? { n: g.length, avg: avg(g.map((x) => x.pdk)) } : null;
}

// back-to-back: la squadra gioca anche il giorno prima della prossima partita
export function backToBack(live, team, nextT) {
  if (!nextT) return false;
  const t = new Date(nextT).getTime();
  for (const sch of [live?.schedule, live?.next]) for (const r of sch?.rounds || []) for (const m of r.matches || []) {
    if (m.home !== team && m.away !== team) continue;
    const dt = t - new Date(m.startedAt).getTime();
    if (dt > 6 * 3600e3 && dt < 30 * 3600e3) return true;
  }
  return false;
}
