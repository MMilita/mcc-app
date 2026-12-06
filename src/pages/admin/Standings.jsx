// Dashboard Commissioner · Classifica manuale (usata solo se il sync H2H da Dunkest non è attivo)
import { useEffect, useState } from 'react';
import { doc, setDoc } from 'firebase/firestore';
import { db } from '../../firebase';

export default function Standings({ standings, ok, fail }) {
  const [s, setS] = useState(standings);
  useEffect(() => setS(standings), [standings]);
  if (!s) return null;
  const setRow = (i, k, v) => setS({ ...s, rows: s.rows.map((r, j) => (j === i ? { ...r, [k]: v } : r)) });
  const sorted = () => ({ ...s, rows: s.rows.slice().sort((a, b) => b.w - a.w || b.fpt - a.fpt) });
  const setMatch = (i, k, v) => setS({ ...s, liveMatchday: s.liveMatchday.map((m, j) => (j === i ? { ...m, [k]: v } : m)) });
  return (
    <div className="grid admin-grid">
      <div className="card table-wrap">
        <div className="pad row between" style={{ paddingBottom: 0 }}>
          <h3>Classifica</h3>
          <div className="row"><label className="small muted">Giornata</label><input type="number" value={s.matchday} onChange={(e) => setS({ ...s, matchday: +e.target.value })} style={{ width: 80 }} /></div>
        </div>
        <table>
          <thead><tr><th>Franchigia</th><th>W</th><th>L</th><th>FPT</th></tr></thead>
          <tbody>{s.rows.map((r, i) => (
            <tr key={r.team}><td className="small" style={{ fontWeight: 600 }}>{r.team}</td>
              <td><input type="number" value={r.w} onChange={(e) => setRow(i, 'w', +e.target.value)} style={{ width: 60 }} /></td>
              <td><input type="number" value={r.l} onChange={(e) => setRow(i, 'l', +e.target.value)} style={{ width: 60 }} /></td>
              <td><input type="number" step="0.01" value={r.fpt} onChange={(e) => setRow(i, 'fpt', +e.target.value)} style={{ width: 100 }} /></td></tr>
          ))}</tbody>
        </table>
        <div className="pad row"><button className="btn" onClick={() => setDoc(doc(db, 'league', 'standings'), sorted()).then(() => ok(), fail)}>Salva e riordina</button></div>
      </div>
      <div className="card table-wrap">
        <div className="pad" style={{ paddingBottom: 0 }}><h3>Partite della giornata</h3></div>
        <table><tbody>{(s.liveMatchday || []).map((m, i) => (
          <tr key={i}>
            <td className="small">{m.home}<input type="number" step="0.01" value={m.hs} onChange={(e) => setMatch(i, 'hs', +e.target.value)} /></td>
            <td className="small">{m.away}<input type="number" step="0.01" value={m.as} onChange={(e) => setMatch(i, 'as', +e.target.value)} /></td>
          </tr>
        ))}</tbody></table>
        <div className="pad"><button className="btn" onClick={() => setDoc(doc(db, 'league', 'standings'), s).then(() => ok(), fail)}>Salva risultati</button></div>
      </div>
    </div>
  );
}
