// Dashboard Commissioner · Classifica: automatica da Dunkest (sync H2H) oppure gestita a mano.
// La scelta sta in config/app.standingsSource ('dunkest' | 'manual'); la classifica manuale in league/standings.
// Dalla prossima stagione, con classifica e risultati gestiti dentro l'app, si usa "manuale".
import { useEffect, useState } from 'react';
import { doc, setDoc } from 'firebase/firestore';
import { db } from '../../firebase';
import { useData } from '../../lib/data';

const EMPTY = { season: '2026/27', matchday: 1, rows: [], liveMatchday: [] };

export default function Standings({ standings, dunkest, source, franchises, ok, fail }) {
  const { franchiseByName } = useData();
  const [s, setS] = useState(standings || EMPTY);
  useEffect(() => setS(standings || EMPTY), [standings]);
  const teamName = (n) => franchiseByName(n)?.name || n;
  const hasDunkest = !!dunkest?.standings?.length;
  const setSource = (v) => setDoc(doc(db, 'config', 'app'), { standingsSource: v }, { merge: true })
    .then(() => ok(v === 'manual' ? 'Classifica manuale attiva' : 'Classifica da Dunkest attiva'), fail);
  // copia la classifica e le partite della giornata di Dunkest come punto di partenza per la gestione manuale
  const copyFromDunkest = () => setS({
    ...s, season: s.season || EMPTY.season, matchday: dunkest.matchday,
    rows: dunkest.standings.map((r) => ({ team: teamName(r.team), w: r.w, l: r.l, fpt: r.fpt })),
    liveMatchday: (dunkest.current || []).map((m) => ({ home: teamName(m.home), hs: m.hs ?? 0, away: teamName(m.away), as: m.as ?? 0 })),
  });
  const rows = s.rows || [];
  const setRow = (i, k, v) => setS({ ...s, rows: rows.map((r, j) => (j === i ? { ...r, [k]: v } : r)) });
  const sorted = () => ({ ...s, rows: rows.slice().sort((a, b) => b.w - a.w || b.fpt - a.fpt) });
  const missing = franchises.filter((f) => !rows.some((r) => r.team === f.name));
  const matches = s.liveMatchday || [];
  const setMatch = (i, k, v) => setS({ ...s, liveMatchday: matches.map((m, j) => (j === i ? { ...m, [k]: v } : m)) });
  const save = (data, msg) => setDoc(doc(db, 'league', 'standings'), data).then(() => ok(msg), fail);
  const manual = source === 'manual';

  return (
    <div className="grid">
      <div className="card pad">
        <h3>Fonte della classifica</h3>
        <div className="row" style={{ gap: 8, flexWrap: 'wrap', marginTop: 8 }}>
          <button className={`btn sm ${!manual ? '' : 'ghost'}`} disabled={!hasDunkest} onClick={() => setSource('dunkest')}>Automatica da Dunkest</button>
          <button className={`btn sm ${manual ? '' : 'ghost'}`} onClick={() => setSource('manual')}>Gestita a mano</button>
          <span className={`pill ${manual ? 'warn' : 'ok'}`}>Ora sul sito: {manual ? 'classifica manuale' : 'Dunkest'}</span>
        </div>
        <p className="small muted" style={{ marginTop: 8 }}>
          {manual
            ? 'Sito e app mostrano la classifica qui sotto: il sync Dunkest continua a girare ma non la sovrascrive.'
            : 'Sito e app mostrano la classifica Dunkest. Puoi preparare qui quella manuale: diventa visibile solo passando a "Gestita a mano".'}
        </p>
      </div>
      <div className="grid admin-grid">
        <div className="card table-wrap">
          <div className="pad row between" style={{ paddingBottom: 0, flexWrap: 'wrap' }}>
            <h3>Classifica manuale</h3>
            <div className="row"><label className="small muted" htmlFor="st-md">Giornata</label><input id="st-md" type="number" value={s.matchday ?? ''} onChange={(e) => setS({ ...s, matchday: +e.target.value })} style={{ width: 80 }} /></div>
          </div>
          {hasDunkest && <div className="pad" style={{ paddingTop: 8, paddingBottom: 0 }}><button className="btn sm ghost" onClick={copyFromDunkest}>Copia classifica e risultati attuali da Dunkest</button></div>}
          <table>
            <thead><tr><th>Franchigia</th><th>W</th><th>L</th><th>FPT</th><th /></tr></thead>
            <tbody>{rows.map((r, i) => (
              <tr key={`${r.team}-${i}`}><td className="small" style={{ fontWeight: 600 }}>{r.team}</td>
                <td><input aria-label={`Vinte ${r.team}`} type="number" value={r.w} onChange={(e) => setRow(i, 'w', +e.target.value)} style={{ width: 60 }} /></td>
                <td><input aria-label={`Perse ${r.team}`} type="number" value={r.l} onChange={(e) => setRow(i, 'l', +e.target.value)} style={{ width: 60 }} /></td>
                <td><input aria-label={`FPT ${r.team}`} type="number" step="0.01" value={r.fpt} onChange={(e) => setRow(i, 'fpt', +e.target.value)} style={{ width: 100 }} /></td>
                <td><button className="btn sm ghost danger" aria-label={`Togli ${r.team}`} onClick={() => setS({ ...s, rows: rows.filter((_, j) => j !== i) })}>✕</button></td></tr>
            ))}</tbody>
          </table>
          {missing.length > 0 && (
            <div className="pad small">Mancano: {missing.map((f) => <button key={f.id} className="btn sm ghost" style={{ margin: 2 }} onClick={() => setS({ ...s, rows: [...rows, { team: f.name, w: 0, l: 0, fpt: 0 }] })}>+ {f.name}</button>)}</div>
          )}
          <div className="pad row"><button className="btn" onClick={() => save(sorted(), 'Classifica salvata')}>Salva e riordina</button></div>
        </div>
        <div className="card table-wrap">
          <div className="pad" style={{ paddingBottom: 0 }}><h3>Partite della giornata</h3></div>
          <table><tbody>{matches.map((m, i) => (
            <tr key={i}>
              <td className="small"><select aria-label="Casa" value={m.home} onChange={(e) => setMatch(i, 'home', e.target.value)}>{franchises.map((f) => <option key={f.id}>{f.name}</option>)}{!franchises.some((f) => f.name === m.home) && <option>{m.home}</option>}</select><input type="number" step="0.01" aria-label="Punti casa" value={m.hs} onChange={(e) => setMatch(i, 'hs', +e.target.value)} /></td>
              <td className="small"><select aria-label="Trasferta" value={m.away} onChange={(e) => setMatch(i, 'away', e.target.value)}>{franchises.map((f) => <option key={f.id}>{f.name}</option>)}{!franchises.some((f) => f.name === m.away) && <option>{m.away}</option>}</select><input type="number" step="0.01" aria-label="Punti trasferta" value={m.as} onChange={(e) => setMatch(i, 'as', +e.target.value)} /></td>
              <td><button className="btn sm ghost danger" aria-label="Togli partita" onClick={() => setS({ ...s, liveMatchday: matches.filter((_, j) => j !== i) })}>✕</button></td>
            </tr>
          ))}</tbody></table>
          <div className="pad row" style={{ gap: 8 }}>
            <button className="btn sm ghost" onClick={() => setS({ ...s, liveMatchday: [...matches, { home: franchises[0]?.name, hs: 0, away: franchises[1]?.name, as: 0 }] })}>+ Partita</button>
            <button className="btn" onClick={() => save(s, 'Risultati salvati')}>Salva risultati</button>
          </div>
        </div>
      </div>
    </div>
  );
}
