// Sincronizza da Dunkest (solo API pubbliche, nessun login):
//  - giocatori: crediti, PDK e medie stagionali  → players/chunk_N + players/meta
//  - calendario della giornata in corso (turni, partite, orari, risultati) e
//    punti Dunkest di ogni giocatore per turno      → league/live
// Gira da GitHub Actions (vedi .github/workflows/sync.yml).
import { commit, getDocData } from './firestore.mjs';
import { sendReminders } from './push-reminders.mjs';
import { cbsInjuries, fantakingProfiles, nameKey } from './mcc/sources.mjs';
import { sameNickName } from '../src/lib/cap.js';

const SEASON_ID = process.env.DUNKEST_SEASON_ID || '29'; // NBA 2026/27 (stats dunkest.com)
const LEAGUE_ID = 1; // NBA su fantaking-api
const CHUNK = 120;
const UA = { 'User-Agent': 'mcc-fantanba-sync/1.1' };
const API = 'https://fantaking-api.dunkest.com/api/v1';

const n = (v) => (v === null || v === undefined || v === '' ? 0 : Number(v));

function statsUrl(extra = {}) {
  const p = new URLSearchParams({
    season_id: SEASON_ID, mode: 'nba', stats_type: 'avg', date_from: '2026-10-01', date_to: '2027-06-30',
    player_search: '', min_cr: '0', max_cr: '50', sort_by: 'pdk', sort_order: 'desc', ...extra,
  });
  for (let t = 1; t <= 30; t++) p.append('teams[]', String(t));
  for (const pos of ['1', '2', '3']) p.append('positions[]', pos);
  return p;
}

// Dunkest/ESPN ogni tanto rispondono lenti o con 5xx/429: 4 tentativi con attesa crescente e timeout di 20s
async function getJson(url, tries = 4) {
  for (let i = 1; ; i++) {
    try {
      const res = await fetch(url, { headers: UA, signal: AbortSignal.timeout(20_000) });
      if (res.ok) return await res.json();
      const err = new Error(`${url} → ${res.status}`);
      if (res.status < 500 && res.status !== 429) throw Object.assign(err, { fatal: true });
      throw err;
    } catch (e) {
      if (e.fatal || i >= tries) throw e;
      await new Promise((r) => setTimeout(r, 1500 * 2 ** (i - 1)));
    }
  }
}

// numeri di maglia dai roster pubblici ESPN (1 chiamata per squadra, solo nel sync giornaliero)
const norm = (s = '') => s.normalize('NFKD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/\b(jr|sr|ii|iii|iv)\b\.?/g, '').replace(/[^a-z ]/g, '').replace(/\s+/g, ' ').trim();
async function jerseyNumbers() {
  const out = {};
  try {
    const teams = (await getJson('https://site.api.espn.com/apis/site/v2/sports/basketball/nba/teams')).sports[0].leagues[0].teams;
    for (const { team } of teams) {
      const r = await getJson(`https://site.api.espn.com/apis/site/v2/sports/basketball/nba/teams/${team.id}/roster`).catch(() => null);
      for (const a of r?.athletes || []) if (a.jersey) out[norm(a.fullName)] = String(a.jersey);
    }
  } catch (e) { console.warn('ESPN roster non disponibile:', e.message); }
  return out;
}

// Profili fantaking: scansione completa al primo sync giocatori del giorno (prende anche gli svincolati che
// firmano, il cui ID esiste già); negli altri sync rilegge gli ID NBA noti + i 400 ID dopo l'ultimo esistente.
const FK_INDEX = 'syncstate/fantaking';
async function profileOnlyPlayers(players, jerseys) {
  const idx = await getDocData(FK_INDEX).catch(() => null);
  const today = new Date().toISOString().slice(0, 10);
  const full = !idx?.ids?.length || idx.fullScanDay !== today;
  const tail = full ? [] : Array.from({ length: 400 }, (_, k) => Number(idx.lastId) + 1 + k);
  const profiles = await fantakingProfiles(full ? {} : { ids: [...idx.ids.map(Number), ...tail] });
  if (profiles.length < 300) throw new Error(`solo ${profiles.length} profili NBA`);
  const lastId = Math.max(profiles.lastId || 0, Number(idx?.lastId) || 0);
  const have = new Set(players.map((p) => nameKey(p.name)));
  const pos = { Guard: 'G', Forward: 'A', Center: 'C' };
  // stesso giocatore con nome breve/lungo (Nic/Nicolas Claxton, Alex/Alexandre Sarr): non va aggiunto una seconda volta
  const twin = (p) => players.some((x) => x.team === p.team.abbreviation && sameNickName(x.name, `${p.first_name} ${p.last_name}`));
  const list = profiles.filter((p) => !have.has(nameKey(`${p.first_name} ${p.last_name}`)) && !twin(p)).map((p) => {
    const name = `${p.first_name} ${p.last_name}`.trim();
    return {
      id: 1e6 + Number(p.id), fk: Number(p.id), name, first: p.first_name, last: p.last_name, team: p.team.abbreviation,
      pos: pos[p.position?.name] || null, cr: n(p.quotation), pdk: 0, gp: 0, gs: 0, min: 0, pts: 0, reb: 0, oreb: 0, ast: 0,
      stl: 0, blk: 0, tov: 0, fgp: 0, tpp: 0, ftp: 0, pm: 0, slug: null, injured: !!p.is_injured, noGames: true,
      num: jerseys[norm(name)] || null,
    };
  });
  console.log(`Profili fantaking: ${profiles.length} NBA (${full ? 'scansione completa' : 'ID noti + coda'}, ultimo ID ${lastId}), ${list.length} senza partite aggiunti`);
  return { list, profiles, docs: [{ path: FK_INDEX, data: { ids: profiles.map((p) => Number(p.id)), lastId, fullScanDay: full ? today : idx.fullScanDay, updatedAt: new Date() } }] };
}

async function syncPlayers() {
  const jerseys = await jerseyNumbers();
  const raw = await getJson(`https://www.dunkest.com/api/stats/table?${statsUrl()}`);
  if (!Array.isArray(raw) || raw.length < 100) throw new Error(`Risposta inattesa: ${raw.length} giocatori`);
  const players = raw.map((p) => ({
    id: Number(p.id), name: `${p.first_name} ${p.last_name}`.trim(), first: p.first_name, last: p.last_name,
    team: p.team_code, pos: { G: 'G', F: 'A', C: 'C' }[p.position] || p.position,
    cr: n(p.cr), pdk: n(p.pdk), gp: n(p.gp), gs: n(p.starter), min: n(p.min), pts: n(p.pts), reb: n(p.reb),
    oreb: n(p.oreb), ast: n(p.ast), stl: n(p.stl), blk: n(p.blk), tov: n(p.tov), fgp: n(p.fgp), tpp: n(p.tpp),
    ftp: n(p.ftp), pm: n(p.plus_minus), slug: p.slug,
    num: jerseys[norm(`${p.first_name} ${p.last_name}`)] || null,
  }));
  // La tabella stats contiene solo chi è già sceso in campo: infortunati, nuovi tesserati e scambiati senza
  // partite (es. Claxton, Lively, Carrington a dicembre) mancherebbero. Li aggiungo dai profili pubblici
  // fantaking = listone completo dell'app Dunkest (crediti, squadra, ruolo, infortunio), senza statistiche.
  const extra = await profileOnlyPlayers(players, jerseys).catch((e) => { console.warn('Profili fantaking non disponibili:', e.message); return { list: [], profiles: [], docs: [] }; });
  // stato Dunkest di ogni giocatore (ID profilo per la lettura live dall'app, infortunato, "on fire", in panchina)
  const prof = new Map(extra.profiles.map((p) => [nameKey(`${p.first_name} ${p.last_name}`), p]));
  for (const pl of players) {
    const p = prof.get(nameKey(pl.name));
    if (p) Object.assign(pl, { fk: Number(p.id), injured: !!p.is_injured, onFire: !!p.is_on_fire, benchStart: !!p.started_from_bench });
  }
  players.push(...extra.list);
  const docs = [...extra.docs];
  for (let i = 0; i < players.length; i += CHUNK) docs.push({ path: `players/chunk_${i / CHUNK}`, data: { players: players.slice(i, i + CHUNK) } });
  docs.push({ path: 'players/meta', data: { updatedAt: new Date(), count: players.length, profileOnly: extra.list.length, chunks: Math.ceil(players.length / CHUNK), source: 'dunkest.com/api/stats/table', seasonId: SEASON_ID } });
  return docs;
}

function mapSchedule(md) {
  return {
    id: md.id,
    number: md.number,
    rounds: (md.rounds || []).map((r) => ({
      id: r.id,
      number: r.number,
      matches: (r.matches || []).map((m) => ({
        id: m.id, status: m.status, ot: !!m.ot, startedAt: m.started_at,
        home: m.home_team?.abbreviation, away: m.away_team?.abbreviation,
        hs: m.home_team?.score ?? null, as: m.away_team?.score ?? null,
      })),
    })),
  };
}

// Blocco formazioni (letto dalle regole Firestore): durante un turno, dalla sua prima partita fino alla chiusura
// (tutte le partite aggiornate da Dunkest come giocate), nessuno salva la formazione; tra un turno e l'altro sì.
// Ogni turno della giornata corrente e della prossima è una finestra [fN, uN) con una fine stimata
// (ultima palla a due + TURN_MARGIN): se il sync salta per ore, il turno si riapre comunque da solo e il successivo
// si chiude comunque all'orario giusto. Quando il sync gira, la fine si corregge: turno concluso su Dunkest →
// si riapre subito; turno ancora aperto oltre la stima → si prolunga di EXTEND alla volta.
const FAR = new Date('9999-12-31T00:00:00Z');
const TURN_MARGIN = 3.5 * 3600e3; // una partita NBA dura ~2h30, supplementari e ritardi compresi
const EXTEND = 30 * 60e3;
const MAX_WINDOWS = 8; // le regole Firestore controllano f0/u0 … f7/u7
function lockWindows(current, upcoming, statusName, now = Date.now(), curRound = null) {
  const t = (m) => new Date(m.startedAt).getTime();
  const rounds = (s) => (s?.rounds || []).map((r) => ({ number: r.number, ms: (r.matches || []).filter((m) => m.startedAt) })).filter((r) => r.ms.length)
    .map(({ number, ms }) => ({ number, first: Math.min(...ms.map(t)), last: Math.max(...ms.map(t)), done: ms.every((m) => m.status === 'played') }));
  // tra un turno e l'altro Dunkest apre le sostituzioni: i turni già iniziati sono chiusi anche se lo stato
  // delle singole partite arriva in ritardo
  const between = statusName === 'substitutions_open' || statusName === 'matchday_ended';
  // (solo i turni prima di quello che Dunkest indica come corrente: appena inizia un turno lo stato può restare
  // "sostituzioni aperte" per qualche minuto e il turno appena partito non va sbloccato)
  const cur = rounds(current).map((r) => ({ ...r, done: r.done || (between && r.first <= now && (statusName === 'matchday_ended' || curRound == null || r.number < curRound)) }));
  const wins = [...cur, ...rounds(upcoming)].sort((x, y) => x.first - y.first).map((r) => {
    if (r.done) return { from: r.first, until: Math.max(r.first, Math.min(now, r.last + TURN_MARGIN)), done: true };
    let until = r.last + TURN_MARGIN;
    if (r.first <= now && until < now + EXTEND) until = now + EXTEND; // ancora in corso oltre la stima
    return { from: r.first, until, done: false };
  });
  // le finestre già chiuse non servono: si tengono le prime 8 ancora attive o future
  return wins.filter((w) => w.until > now).slice(0, MAX_WINDOWS);
}
function lockDoc(current, upcoming, statusName, curRound) {
  const now = Date.now();
  const wins = lockWindows(current, upcoming, statusName, now, curRound);
  const data = { matchday: current?.number ?? null, nextMatchday: upcoming?.number ?? null, updatedAt: new Date(), nextFrom: FAR };
  for (let i = 0; i < MAX_WINDOWS; i++) {
    data[`f${i}`] = wins[i] ? new Date(wins[i].from) : FAR;
    data[`u${i}`] = wins[i] ? new Date(wins[i].until) : FAR;
  }
  // campi della versione precedente (app ancora in cache): turno aperto o prossimo
  const open = wins.find((w) => w.until > now);
  data.from = open ? new Date(open.from) : FAR;
  data.until = open ? new Date(open.until) : FAR;
  data.round = open && !open.done ? (current?.rounds || []).findIndex((r) => r.matches?.some((m) => m.startedAt && new Date(m.startedAt).getTime() === open.from)) + 1 || null : null;
  return { path: 'league/lock', data };
}

// Infortuni (CBS Sports, aggiornati più volte al giorno): elenco pubblico per la scheda giocatore.
// Se CBS non risponde non si scrive nulla (resta l'ultimo elenco valido).
async function injuriesDoc() {
  try {
    const rows = await cbsInjuries();
    return [{ path: 'league/injuries', data: { updatedAt: new Date(), source: 'CBS Sports', rows: rows.map((r) => [r.name, r.team, r.injury, r.status, r.updated, r.out ? 1 : 0].join('|')) } }];
  } catch (e) { console.warn('::warning::Infortuni CBS non aggiornati:', e.message); return []; }
}

async function syncLive() {
  const cfg = (await getJson(`${API}/leagues/${LEAGUE_ID}/config`)).data;
  const statusName = { 1: 'trades_open', 2: 'matches_in_progress', 3: 'substitutions_open', 4: 'calculation_in_progress', 5: 'matchday_ended', 6: 'inactive' }[cfg.status_id] || 'unknown';
  const scheduleId = cfg.current_schedule_id;
  const cur = cfg.current_matchday;
  const idx = cfg.matchdays.findIndex((m) => m.id === cur.id);
  const next = cfg.matchdays[idx + 1];
  const current = mapSchedule((await getJson(`${API}/schedules/${scheduleId}/matchdays/${cur.id}`)).data);
  const upcoming = next ? mapSchedule((await getJson(`${API}/schedules/${scheduleId}/matchdays/${next.id}`)).data) : null;

  // punti Dunkest per giocatore e per turno della giornata corrente (solo turni già iniziati)
  const points = {};
  const tops = {};
  const now = Date.now();
  for (const r of current.rounds) {
    const started = r.matches.some((m) => new Date(m.startedAt).getTime() <= now);
    if (!started) continue;
    const p = statsUrl({ mode: 'dunkest' });
    p.append('weeks[]', String(current.number));
    p.append('rounds[]', String(r.number));
    const rows = await getJson(`https://www.dunkest.com/api/stats/table?${p}`);
    const byTeam = {};
    for (const row of rows) {
      const id = String(row.id);
      points[id] = points[id] || {};
      points[id][`r${r.number}`] = n(row.pdk);
      (byTeam[row.team_code] ||= []).push(row);
    }
    // riepilogo giornata NBA: i 4 migliori al fanta di ogni squadra in quel turno → "id|cognome|pdk|min|pts|reb|ast"
    tops[`r${r.number}`] = Object.fromEntries(Object.entries(byTeam).map(([team, list]) => [team,
      list.sort((a, b) => n(b.pdk) - n(a.pdk)).slice(0, 4).map((x) => [x.id, x.last_name, n(x.pdk), Math.round(n(x.min)), n(x.pts), n(x.reb), n(x.ast)].join('|'))]));
  }
  return [lockDoc(current, upcoming, statusName, cfg.current_round?.number ?? null), {
    path: 'league/live',
    data: {
      updatedAt: new Date(),
      status: statusName,
      matchday: { id: cur.id, number: cur.number, numRounds: cur.num_rounds },
      round: cfg.current_round ? { id: cfg.current_round.id, number: cfg.current_round.number, startedAt: cfg.current_round.started_at } : null,
      matchdays: cfg.matchdays.map((m) => ({ id: m.id, number: m.number })),
      schedule: current,
      next: upcoming,
      points,
      tops,
    },
  }, ...await injuriesDoc()];
}

// Storico partita per partita di ogni giocatore (punti Dunkest e statistiche per turno) -> playerlog/c0..c7
// Una riga = [giornata, turno, pdk, min, pts, reb, ast, stl, blk, tov, avversario, casa(1/0), inizio(ms)]
async function syncLogs() {
  const cfg = (await getJson(`${API}/leagues/${LEAGUE_ID}/config`)).data;
  const now = Date.now();
  const logs = {};
  const def = {};
  for (const md of cfg.matchdays.filter((m) => m.number <= cfg.current_matchday.number)) {
    const sched = (await getJson(`${API}/schedules/${cfg.current_schedule_id}/matchdays/${md.id}`)).data;
    for (const r of sched.rounds || []) {
      const started = (r.matches || []).filter((m) => new Date(m.started_at).getTime() <= now);
      if (!started.length) continue;
      const opp = {};
      for (const m of r.matches) {
        const t = new Date(m.started_at).getTime();
        opp[m.home_team.abbreviation] = [m.away_team.abbreviation, 1, t];
        opp[m.away_team.abbreviation] = [m.home_team.abbreviation, 0, t];
      }
      const p = statsUrl({ mode: 'dunkest' });
      p.append('weeks[]', String(md.number)); p.append('rounds[]', String(r.number));
      const rows = await getJson(`https://www.dunkest.com/api/stats/table?${p}`);
      for (const row of rows) {
        const o = opp[row.team_code] || ['', 0, 0];
        // punti fanta concessi dall'avversario al ruolo (solo chi ha giocato almeno 10 minuti)
        const role = { G: 'G', F: 'A', C: 'C' }[row.position];
        if (o[0] && role && n(row.min) >= 10) { const d = ((def[o[0]] ||= {})[role] ||= [0, 0]); d[0] += n(row.pdk); d[1]++; }
        (logs[row.id] ||= []).push([md.number, r.number, n(row.pdk), n(row.min), n(row.pts), n(row.reb), n(row.ast), n(row.stl), n(row.blk), n(row.tov), o[0], o[1], o[2]]);
      }
    }
  }
  const chunks = Array.from({ length: 8 }, () => ({}));
  for (const [id, games] of Object.entries(logs)) chunks[Number(id) % 8][id] = games.map((g) => g.join('|'));
  // classifica difese per ruolo: media FPT concessa e posizione (1 = concede di più, 30 = di meno)
  const defense = {};
  for (const role of ['G', 'A', 'C']) {
    const list = Object.entries(def).filter(([, d]) => d[role]?.[1]).map(([t, d]) => [t, d[role][0] / d[role][1]]).sort((a, b) => b[1] - a[1]);
    list.forEach(([t, avg], i) => { (defense[t] ||= {})[role] = { avg: Math.round(avg * 10) / 10, rank: i + 1 }; });
  }
  return [...chunks.map((c, i) => ({ path: `playerlog/c${i}`, data: { updatedAt: new Date(), logs: c } })),
    { path: 'league/defense', data: { updatedAt: new Date(), teams: defense, of: Object.keys(defense).length } }];
}

async function main() {
  // SYNC_PLAYERS=false → solo punti live e calendario; auto → anche giocatori se l'ultimo aggiornamento ha più di
  // 8 ore (così un cron delle 08:30/14:30 saltato da GitHub viene recuperato dal primo sync successivo)
  let withPlayers = process.env.SYNC_PLAYERS !== 'false';
  if (process.env.SYNC_PLAYERS === 'auto') {
    const meta = await getDocData('players/meta').catch(() => null);
    const at = meta?.updatedAt ? new Date(meta.updatedAt).getTime() : 0;
    withPlayers = Date.now() - at > 8 * 3600e3;
  }
  // LOCK_DRY=1 → stampa solo le finestre di blocco calcolate, senza scrivere nulla (verifica locale)
  if (process.env.LOCK_DRY) {
    const d = await syncLive();
    console.log(JSON.stringify(d[0].data, null, 1));
    for (const x of d.slice(1)) console.log(x.path, JSON.stringify(x.data).slice(0, 400), x.data.tops ? JSON.stringify(x.data.tops).slice(0, 400) : "");
    return;
  }
  // prima calendario, blocco e punti live (la parte che serve a tutti), scritti subito; poi giocatori e storico:
  // un errore su questi ultimi non deve far perdere l'aggiornamento live né il blocco formazioni
  const liveDocs = await syncLive();
  await commit(liveDocs);
  const docs = [...liveDocs];
  // promemoria push a chi non ha ancora salvato la formazione (solo dalla GitHub Action, che ha il token)
  if (process.env.FIRESTORE_TOKEN) {
    try { console.log('Promemoria:', await sendReminders(liveDocs.find((d) => d.path === 'league/live').data, process.env.FIRESTORE_TOKEN)); } catch (e) { console.warn('::warning::Promemoria non inviati:', e.message); }
  }
  if (withPlayers) {
    // giocatori e storico partite scritti separatamente: un errore sullo storico non butta via i giocatori
    for (const [name, fn] of [['giocatori', syncPlayers], ['storico partite', syncLogs]]) {
      try { const extra = await fn(); await commit(extra); docs.push(...extra); }
      catch (e) { console.error(`::warning::${name} non aggiornati, riprovo al prossimo sync:`, e.message); }
    }
  }
  const live = liveDocs.find((d) => d.path === 'league/live').data;
  console.log(`Sync OK${withPlayers ? ' (giocatori + live)' : ' (solo live)'}: G${live.matchday.number} T${live.round?.number}/${live.matchday.numRounds} · ${live.status} · punti per ${Object.keys(live.points).length} giocatori · ${docs.length} documenti`);
}

main().catch((e) => { console.error(e); process.exit(1); });
