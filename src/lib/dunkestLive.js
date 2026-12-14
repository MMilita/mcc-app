// Calendario e stato della giornata letti direttamente da Dunkest nel browser (API pubblica fantaking, CORS
// abilitato per il sito MCC): l'app resta aggiornata anche quando il sync programmato su GitHub ritarda.
// I punti per giocatore restano quelli del sync (l'API delle statistiche non è leggibile dal browser).
import { useEffect, useState } from 'react';

export const API = 'https://fantaking-api.dunkest.com/api/v1';
const STATUS = { 1: 'trades_open', 2: 'matches_in_progress', 3: 'substitutions_open', 4: 'calculation_in_progress', 5: 'matchday_ended', 6: 'inactive' };
const EVERY = 2 * 60e3;

// stessa forma di league/live scritta da scripts/sync-dunkest.mjs (mapSchedule)
export function mapSchedule(md) {
  return {
    id: md.id, number: md.number,
    rounds: (md.rounds || []).map((r) => ({
      id: r.id, number: r.number,
      matches: (r.matches || []).map((m) => ({
        id: m.id, status: m.status, ot: !!m.ot, startedAt: m.started_at,
        home: m.home_team?.abbreviation, away: m.away_team?.abbreviation,
        hs: m.home_team?.score ?? null, as: m.away_team?.score ?? null,
      })),
    })),
  };
}

export const get = async (url) => { const r = await fetch(url); if (!r.ok) throw new Error(`${r.status}`); return (await r.json()).data; };

export async function fetchDunkestLive() {
  const cfg = await get(`${API}/leagues/1/config`);
  const cur = cfg.current_matchday;
  const idx = cfg.matchdays.findIndex((m) => m.id === cur.id);
  const next = cfg.matchdays[idx + 1];
  const [schedule, upcoming] = await Promise.all([
    get(`${API}/schedules/${cfg.current_schedule_id}/matchdays/${cur.id}`).then(mapSchedule),
    next ? get(`${API}/schedules/${cfg.current_schedule_id}/matchdays/${next.id}`).then(mapSchedule) : null,
  ]);
  return {
    fetchedAt: Date.now(),
    status: STATUS[cfg.status_id] || 'unknown',
    matchday: { id: cur.id, number: cur.number, numRounds: cur.num_rounds },
    round: cfg.current_round ? { id: cfg.current_round.id, number: cfg.current_round.number, startedAt: cfg.current_round.started_at } : null,
    schedule, next: upcoming,
  };
}

// aggiornamento ogni 2 minuti con l'app aperta e in primo piano; errori silenziosi (resta il dato del sync)
export function useDunkestLive(enabled) {
  const [data, setData] = useState(null);
  useEffect(() => {
    if (!enabled) return undefined;
    let alive = true;
    const load = () => { if (document.visibilityState === 'visible') fetchDunkestLive().then((d) => alive && setData(d)).catch(() => {}); };
    load();
    const t = setInterval(load, EVERY);
    document.addEventListener('visibilitychange', load);
    return () => { alive = false; clearInterval(t); document.removeEventListener('visibilitychange', load); };
  }, [enabled]);
  return data;
}

// unisce il dato diretto Dunkest a league/live: calendario e stato dal più recente, punti sempre dal sync.
// Se la giornata è cambiata e il sync non l'ha ancora vista, i punti del sync (della giornata vecchia) si scartano.
export function mergeLive(synced, direct) {
  if (!direct) return synced;
  if (!synced) return { ...direct, points: {}, matchdays: [] };
  const syncedAt = synced.updatedAt?.toMillis ? synced.updatedAt.toMillis() : 0;
  if (syncedAt >= direct.fetchedAt) return synced;
  const sameMd = synced.matchday?.number === direct.matchday.number;
  return { ...synced, status: direct.status, matchday: direct.matchday, round: direct.round, schedule: direct.schedule, next: direct.next, points: sameMd ? synced.points : {}, tops: sameMd ? synced.tops : {}, direct: true };
}
