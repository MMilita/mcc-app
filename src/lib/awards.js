// Premi individuali e palmarès delle franchigie (testi dei fogli della lega, es. "Jordan Clarkson (2021)",
// "2 Playout (2024, 2026)"): usati da landing, pagina Lega e storico.

export const AWARD_NAMES = { MVP: 'MVP', DPY: 'Difensore dell\'anno', ROY: 'Rookie dell\'anno', '6MY': 'Sesto uomo', MIP: 'Most Improved', CPY: 'Clutch Player', COY: 'Coach dell\'anno' };

export function awardsTable(franchises) {
  const rows = [];
  franchises.forEach((f) => Object.entries(f.awards || {}).forEach(([award, list]) => list.forEach((s) => {
    const m = String(s).match(/^(.*?)\s*\(([^)]+)\)\s*$/);
    const player = m ? m[1] : s;
    const years = m ? m[2].split(',').map((y) => y.trim()) : [''];
    years.forEach((year) => rows.push({ award, player, year, team: f.name, fid: f.id }));
  })));
  return rows.sort((a, b) => b.year.localeCompare(a.year) || a.award.localeCompare(b.award));
}

export function parsePalmares(franchises) {
  const out = { 'Titolo MCC': [], 'Regular Season': [], 'In-Season Tournament': [], Playout: [] };
  franchises.forEach((f) => (f.palmares || []).forEach((p) => {
    const m = p.match(/^\d+\s+(.*?)\s*\(([^)]+)\)/);
    if (!m) return;
    const key = Object.keys(out).find((k) => m[1].startsWith(k));
    if (key) m[2].split(',').forEach((y) => out[key].push({ year: y.trim(), team: f.name, f }));
  }));
  Object.values(out).forEach((l) => l.sort((a, b) => b.year.localeCompare(a.year)));
  return out;
}

export const trophies = (f) => {
  const get = (k) => (f.palmares || []).filter((p) => p.includes(k)).reduce((s, p) => s + (parseInt(p, 10) || 0), 0);
  return { titoli: get('Titolo MCC'), rs: get('Regular Season'), ist: get('In-Season'), po: get('Playout') };
};
