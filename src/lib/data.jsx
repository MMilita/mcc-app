import { createContext, useContext, useEffect, useMemo, useState } from 'react';
import { getRedirectResult, onAuthStateChanged, signInWithPopup, signInWithRedirect, signOut } from 'firebase/auth';
import { collection, doc, getDoc, onSnapshot, serverTimestamp, setDoc } from 'firebase/firestore';
import { auth, db, googleProvider } from '../firebase';
import { keyOf, sameNickName } from './cap';
import { normTeam } from './names';
import { mergeLive, useDunkestLive } from './dunkestLive';

const DataCtx = createContext(null);

// Firestore (SDK web) non accetta array dentro array: le tabelle si salvano con le righe come { r: [...] }
export const packRows = (v) => (Array.isArray(v) ? v.map((x) => (Array.isArray(x) ? { r: x.map(packRows) } : packRows(x)))
  : v && typeof v === 'object' && !(v instanceof Date) ? Object.fromEntries(Object.entries(v).map(([k, x]) => [k, packRows(x)])) : v);
export const unpackRows = (v) => (Array.isArray(v) ? v.map((x) => (x && typeof x === 'object' && !Array.isArray(x) && Object.keys(x).length === 1 && Array.isArray(x.r) ? x.r.map(unpackRows) : unpackRows(x)))
  : v && typeof v === 'object' && v.constructor === Object ? Object.fromEntries(Object.entries(v).map(([k, x]) => [k, unpackRows(x)])) : v);

function useLive(ref) {
  const [state, setState] = useState({ data: undefined, loading: true });
  useEffect(() => {
    if (!ref) return undefined;
    return onSnapshot(
      ref,
      (snap) => setState({ data: snap.docs ? snap.docs.map((d) => ({ id: d.id, ...d.data() })) : snap.data(), loading: false }),
      (error) => setState({ data: undefined, loading: false, error }),
    );
  }, [ref?.path ?? 'none']); // eslint-disable-line react-hooks/exhaustive-deps
  return state;
}

export function DataProvider({ children }) {
  const [user, setUser] = useState(undefined);
  const [profile, setProfile] = useState(null);

  // Modalità test E2E (solo `vite dev`, esclusa dalla build): utente GM simulato per Playwright
  const e2e = import.meta.env.DEV && (() => { try { return localStorage.getItem('mcc-e2e') === '1'; } catch { return false; } })();
  useEffect(() => {
    if (!e2e) return;
    setUser({ uid: 'e2e', email: 'e2e@test.local', displayName: 'GM di test', photoURL: null });
    setProfile({ franchiseId: localStorage.getItem('mcc-e2e-fid') || 'capecelatro-red-lights' });
  }, [e2e]);

  useEffect(() => (e2e ? undefined : onAuthStateChanged(auth, async (u) => {
    setUser(u);
    if (!u) { setProfile(null); return; }
    const ref = doc(db, 'users', u.uid);
    const snap = await getDoc(ref).catch(() => null);
    const base = { email: u.email, name: u.displayName, photo: u.photoURL, lastLogin: serverTimestamp() };
    if (!snap?.exists()) {
      // franchigia pre-assegnata dal Commissioner per questa email (se presente)
      const pre = await getDoc(doc(db, 'invites', (u.email || '').toLowerCase())).then((d) => d.data()?.franchiseId).catch(() => null);
      await setDoc(ref, { ...base, createdAt: serverTimestamp(), ...(pre ? { franchiseId: pre } : {}) }).catch(() => {});
    }
    else await setDoc(ref, base, { merge: true }).catch(() => {});
  })), [e2e]);

  const profileRef = useMemo(() => (user && !e2e ? doc(db, 'users', user.uid) : null), [user, e2e]);
  useEffect(() => {
    if (!profileRef) return undefined;
    return onSnapshot(profileRef, (s) => setProfile(s.data() || null), () => setProfile(null));
  }, [profileRef]);

  const config = useLive(useMemo(() => doc(db, 'config', 'app'), []));
  const admins = useLive(useMemo(() => (user ? doc(db, 'config', 'admins') : null), [user]));
  const franchises = useLive(useMemo(() => collection(db, 'franchises'), []));
  const standings = useLive(useMemo(() => doc(db, 'league', 'standings'), []));
  const records = useLive(useMemo(() => doc(db, 'league', 'records'), []));
  const live = useLive(useMemo(() => doc(db, 'league', 'live'), []));
  // finestre di blocco formazioni (le stesse che usano le regole Firestore)
  const lock = useLive(useMemo(() => doc(db, 'league', 'lock'), []));
  // calendario e stato turni anche direttamente da Dunkest (solo app, non nei test E2E): sempre aggiornati
  const direct = useDunkestLive(!!user && !e2e);
  const h2hPublic = useLive(useMemo(() => doc(db, 'league', 'h2h_public'), []));
  // infortuni (CBS) e difese NBA per ruolo: scheda giocatore da fantallenatore
  const injuriesDoc = useLive(useMemo(() => (user ? doc(db, 'league', 'injuries') : null), [user]));
  const defenseDoc = useLive(useMemo(() => (user ? doc(db, 'league', 'defense') : null), [user]));
  // giocatori (≈500, a blocchi): solo per chi è entrato, la landing pubblica non li usa
  const playersCol = useLive(useMemo(() => (user ? collection(db, 'players') : null), [user]));
  // ritorno dal login con redirect (app installata su iPhone): gli errori finiscono in console invece di sparire
  useEffect(() => { if (!e2e) getRedirectResult(auth).catch((e) => console.warn('Login:', e?.code || e)); }, [e2e]);

  const value = useMemo(() => {
    const playersMeta = (playersCol.data || []).find((d) => d.id === 'meta');
    // solo i blocchi dell'ultimo sync (se i giocatori calano, un vecchio chunk_N può restare in Firestore)
    const chunks = (playersCol.data || []).filter((d) => d.id.startsWith('chunk_') && (!playersMeta?.chunks || +d.id.slice(6) < playersMeta.chunks));
    const rawPlayers = chunks.flatMap((c) => c.players || []);
    // doppioni "solo profilo" (senza partite) di un giocatore con statistiche scritto con nome breve/lungo
    const withStats = rawPlayers.filter((p) => !p.noGames);
    const players = rawPlayers.filter((p) => !p.noGames || !withStats.some((x) => x.team === p.team && sameNickName(x.name, p.name)));
    // franchigie archiviate (ritirate o sostituite): fuori da rose, formazioni e classifica, ma restano con
    // i loro dati per albo d'oro, palmarès e storico
    const allFr = (franchises.data || []).slice().sort((a, b) => a.name.localeCompare(b.name));
    const fr = allFr.filter((f) => !f.archived);
    // proprietario di ogni giocatore (contratti attivi)
    const owners = {};
    fr.forEach((f) => (f.roster || []).forEach((p) => { owners[keyOf(p.name)] = f.id; }));
    const byKey = {};
    // se lo stesso nome compare due volte (statistiche + solo profilo, senza partite) vince quello con le statistiche
    players.forEach((p) => { const k = keyOf(p.name); if (!byKey[k] || (byKey[k].noGames && !p.noGames)) byKey[k] = p; });
    // contratti scritti con nome breve/lungo diverso da Dunkest (Nicolas/Nic Claxton): stesso giocatore, non un free agent
    fr.forEach((f) => [...(f.roster || []), ...(f.injured || [])].forEach((r) => {
      const k = keyOf(r.name);
      if (byKey[k] && !byKey[k].noGames) return;
      const alt = players.filter((p) => !p.noGames && sameNickName(p.name, r.name));
      if (alt.length === 1) { byKey[k] = alt[0]; owners[keyOf(alt[0].name)] = f.id; }
    }));
    const byTeam = Object.fromEntries(fr.map((f) => [normTeam(f.name), f]));
    // i nomi Dunkest hanno a volte emoji o grafie diverse: si confrontano normalizzati
    const franchiseByName = (name) => byTeam[normTeam(name || '')] || null;
    const teamName = (name) => franchiseByName(name)?.name || name;
    const isAdmin = !!(user && (admins.data?.emails?.includes(user.email) || (e2e && localStorage.getItem('mcc-e2e-admin') === '1')));
    return {
      user,
      profile,
      isAdmin,
      adminsLoading: !!user && !e2e && admins.loading,
      myFranchiseId: profile?.franchiseId || null,
      config: config.data || {},
      franchises: fr,
      allFranchises: allFr,
      pastFranchises: allFr.filter((f) => f.archived),
      franchiseById: Object.fromEntries(allFr.map((f) => [f.id, f])),
      franchiseByName,
      // classifica: da Dunkest (sync H2H) oppure gestita a mano dal Commissioner (config.standingsSource = 'manual')
      standingsSource: config.data?.standingsSource === 'manual' || !h2hPublic.data?.standings?.length ? 'manual' : 'dunkest',
      standings: config.data?.standingsSource !== 'manual' && h2hPublic.data?.standings?.length ? {
        season: standings.data?.season || '2026/27', source: 'Dunkest · aggiornata in automatico', matchday: h2hPublic.data.matchday,
        rows: h2hPublic.data.standings.map((r) => ({ ...r, team: teamName(r.team) })),
        liveMatchday: (h2hPublic.data.current || []).map((m) => ({ home: teamName(m.home), hs: m.hs ?? 0, away: teamName(m.away), as: m.as ?? 0 })),
      } : standings.data,
      manualStandings: standings.data, // classifica gestita dal Commissioner (league/standings)
      records: records.data ? unpackRows(records.data) : records.data,
      live: mergeLive(live.data, direct),
      lock: lock.data,
      h2hPublic: h2hPublic.data,
      injuries: Object.fromEntries((injuriesDoc.data?.rows || []).map((r) => {
        const [name, team, injury, status, updated, out] = r.split('|');
        return [keyOf(name), { name, team, injury, status, updated, out: out === '1' }];
      })),
      injuriesAt: injuriesDoc.data?.updatedAt || null,
      defense: defenseDoc.data?.teams || {},
      players,
      playersMeta,
      playerByKey: byKey,
      owners,
      loading: franchises.loading || config.loading,
      signIn: async () => {
        try { await signInWithPopup(auth, googleProvider); } catch (e) {
          if (e?.code === 'auth/popup-blocked' || e?.code === 'auth/operation-not-supported-in-this-environment') await signInWithRedirect(auth, googleProvider);
          else throw e;
        }
      },
      e2e,
      // all'uscita il dispositivo smette di ricevere i promemoria della squadra (il token è legato all'utente)
      signOut: () => (e2e ? (localStorage.removeItem('mcc-e2e'), window.location.assign('/')) : import('./push').then((m) => m.disablePush()).catch(() => {}).then(() => signOut(auth))),
    };
  }, [e2e, user, profile, admins.data, config, franchises, standings.data, records.data, live.data, direct, h2hPublic.data, playersCol.data, lock.data, injuriesDoc.data, defenseDoc.data]);

  return <DataCtx.Provider value={value}>{children}</DataCtx.Provider>;
}

export const useData = () => useContext(DataCtx);

export function fmt(n, d = 1) {
  if (n === null || n === undefined || Number.isNaN(n)) return '–';
  return Number(n).toLocaleString('it-IT', { minimumFractionDigits: d, maximumFractionDigits: d });
}
