// Tempi di gioco come Dunkest: Giornata (G) divisa in Turni (T1, T2, …),
// un turno = blocco di partite dello stesso giorno. Un giocatore è "bloccato"
// appena inizia la partita della sua squadra. Regola MCC: dalla prima partita di un turno fino alla chiusura del
// turno (tutte le partite aggiornate da Dunkest) la formazione è bloccata per intero; tra un turno e l'altro si cambia.
// durata stimata di un turno dopo l'ultima palla a due (uguale al margine del blocco in scripts/sync-dunkest.mjs):
// se il calendario non si aggiorna, il turno risulta comunque concluso dopo questo tempo
const GAME_LEN_MS = 3.5 * 3600 * 1000;

export function matchFor(team, schedule) {
  if (!team || !schedule) return null;
  for (const r of schedule.rounds || []) {
    for (const m of r.matches || []) {
      if (m.home === team || m.away === team) {
        const home = m.home === team;
        return { ...m, round: r.number, opp: home ? m.away : m.home, home };
      }
    }
  }
  return null; // squadra a riposo in questa giornata
}

// orario mancante (partita rinviata o non ancora fissata) = non iniziata
export const hasStarted = (m, now = Date.now()) => !!m?.startedAt && new Date(m.startedAt).getTime() <= now;

export function roundWindows(schedule) {
  // partite senza orario (rinviate / da fissare) escluse, come fa il sync: altrimenti l'inizio del turno è NaN
  return (schedule?.rounds || []).filter((r) => r.matches?.some((m) => m.startedAt)).map((r) => {
    const starts = r.matches.filter((m) => m.startedAt).map((m) => new Date(m.startedAt).getTime());
    const first = Math.min(...starts);
    const last = Math.max(...starts);
    const ended = r.matches.every((m) => m.status === 'played');
    return { number: r.number, first, end: ended ? Math.min(Date.now(), last + GAME_LEN_MS) : last + GAME_LEN_MS, ended };
  });
}

// turno in corso (formazione bloccata): iniziato e non ancora chiuso, null se tra un turno e l'altro
export function turnLocked(schedule, now = Date.now()) {
  return roundWindows(schedule).find((w) => now >= w.first && !w.ended && now < w.end) || null;
}

// Stato della giornata per l'header della formazione
export function matchdayState(schedule, now = Date.now()) {
  const wins = roundWindows(schedule);
  if (!wins.length) return { label: 'Nessuna partita', open: true, round: '–', total: 0 };
  // turno in corso = iniziato e non ancora chiuso da Dunkest (tutte le partite 'played' dopo l'aggiornamento)
  const live = turnLocked(schedule, now);
  const next = wins.find((w) => now < w.first);
  const startedCount = wins.filter((w) => now >= w.first).length;
  if (live) return { open: false, live: true, label: 'Partite in corso', round: live.number, total: wins.length };
  if (next) return { open: true, label: 'Sost. Aperte', countdownTo: next.first, round: next.number, total: wins.length, startedCount };
  return { open: false, ended: true, label: 'Giornata conclusa', round: wins.length, total: wins.length };
}

export function countdown(to, now = Date.now()) {
  const ms = Math.max(0, to - now);
  const h = Math.floor(ms / 3.6e6); const m = Math.floor((ms % 3.6e6) / 6e4); const s = Math.floor((ms % 6e4) / 1000);
  const d = Math.floor(h / 24);
  return d >= 1 ? `${d}g ${String(h % 24).padStart(2, '0')}:${String(m).padStart(2, '0')}` : `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

const TZ = 'Europe/Rome';
export const fmtTime = (iso) => new Date(iso).toLocaleTimeString('it-IT', { hour: '2-digit', minute: '2-digit', timeZone: TZ });
export const fmtDay = (iso) => new Date(iso).toLocaleDateString('it-IT', { weekday: 'short', day: '2-digit', month: '2-digit', timeZone: TZ });

// peso del punteggio per posizione (Regolamento Dunkest Draft)
export const SLOT_WEIGHT = { S: 1, X: 1, B: 0.5, T: 0 };
export const CAPTAIN_MULT = 1.5;

// Finestre di blocco scritte dal sync in league/lock ([fN, uN), le stesse che applicano le regole Firestore):
// { locked, until (fine del turno in corso), next (prossimo blocco) } in millisecondi
const tsMs = (x) => (x?.toMillis ? x.toMillis() : x ? new Date(x).getTime() : Infinity);
const FAR_MS = Date.UTC(9000, 0, 1);
export function lockInfo(lock, now = Date.now()) {
  if (!lock || !('f0' in lock)) return null;
  const wins = Array.from({ length: 8 }, (_, i) => [tsMs(lock[`f${i}`]), tsMs(lock[`u${i}`])]).filter(([f]) => f < FAR_MS);
  const cur = wins.find(([f, u]) => now >= f && now < u);
  const next = wins.filter(([f]) => f > now).sort((a, b) => a[0] - b[0])[0];
  return { locked: !!cur, until: cur ? cur[1] : null, next: next ? next[0] : null };
}
