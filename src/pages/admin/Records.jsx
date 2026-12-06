// Dashboard Commissioner · Albo d'oro e record
import { useEffect, useState } from 'react';
import { doc, setDoc } from 'firebase/firestore';
import { db } from '../../firebase';
import { packRows } from '../../lib/data';
import { Spinner } from '../../components/ui';

// Albo d'oro e record all time modificabili
export default function Records({ records, ok, fail }) {
  const [r, setR] = useState(records);
  useEffect(() => setR(records), [records]);
  if (!r) return <Spinner />;
  // righe ordinate per anno (albo d'oro) e salvate nel formato accettato da Firestore
  const save = () => setDoc(doc(db, 'league', 'records'), packRows({ ...r, champions: (r.champions || []).filter((x) => x[0] || x[1]).sort((a, b) => String(a[0]).localeCompare(String(b[0]))) })).then(() => ok('Record salvati'), fail);
  const setCell = (key, i, j, val) => setR({ ...r, [key]: r[key].map((row, a) => (a === i ? row.map((c, b) => (b === j ? (typeof c === 'number' && val !== '' && !Number.isNaN(+val) ? +val : val) : c)) : row)) });
  const addRow = (key, width) => setR({ ...r, [key]: [...(r[key] || []), Array(width).fill('')] });
  const delRow = (key, i) => setR({ ...r, [key]: r[key].filter((_, a) => a !== i) });
  const setRec = (sec, i, j, val) => setR({ ...r, teamRecords: { ...r.teamRecords, [sec]: r.teamRecords[sec].map((row, a) => (a === i ? row.map((c, b) => (b === j ? val : c)) : row)) } });
  const addRec = (sec) => setR({ ...r, teamRecords: { ...r.teamRecords, [sec]: [...(r.teamRecords?.[sec] || []), ['', '']] } });
  const delRec = (sec, i) => setR({ ...r, teamRecords: { ...r.teamRecords, [sec]: r.teamRecords[sec].filter((_, a) => a !== i) } });
  const table = ({ k, title, head }) => (
    <div className="card table-wrap">
      <div className="pad row between" style={{ paddingBottom: 0 }}><h3>{title}</h3><button className="btn sm ghost" onClick={() => addRow(k, head.length)}>+ Riga</button></div>
      <table><thead><tr>{head.map((h) => <th key={h}>{h}</th>)}<th /></tr></thead>
        <tbody>{(r[k] || []).map((row, i) => (
          <tr key={i}>{row.map((c, j) => <td key={j}><input aria-label={`${title} ${head[j]} riga ${i + 1}`} value={c ?? ''} onChange={(e) => setCell(k, i, j, e.target.value)} style={{ minWidth: j === 0 || (k === 'champions' && j === 1) ? 160 : 64 }} /></td>)}
            <td><button className="btn sm ghost danger" onClick={() => delRow(k, i)} aria-label="Elimina riga">✕</button></td></tr>
        ))}</tbody></table>
    </div>
  );
  return (
    <div className="grid">
      <div className="row between" style={{ flexWrap: 'wrap' }}>
        <p className="small muted" style={{ margin: 0 }}>Modifica e premi Salva: landing e app si aggiornano subito per tutti.</p>
        <button className="btn" onClick={save}>Salva albo e record</button>
      </div>
      {table({ k: 'champions', title: "Albo d'oro (campioni)", head: ['Anno', 'Squadra'] })}
      {Object.keys(r.teamRecords || {}).map((sec) => (
        <div key={sec} className="card table-wrap">
          <div className="pad row between" style={{ paddingBottom: 0 }}><h3>Record {sec}</h3><button className="btn sm ghost" onClick={() => addRec(sec)}>+ Record</button></div>
          <table><tbody>{r.teamRecords[sec].map(([a, b], i) => (
            <tr key={i}><td><input aria-label={`Record ${sec} ${i + 1}`} value={a} onChange={(e) => setRec(sec, i, 0, e.target.value)} /></td><td><input aria-label={`Valore ${sec} ${i + 1}`} value={b} onChange={(e) => setRec(sec, i, 1, e.target.value)} /></td><td><button className="btn sm ghost danger" onClick={() => delRec(sec, i)} aria-label="Elimina record">✕</button></td></tr>
          ))}</tbody></table>
        </div>
      ))}
      {table({ k: 'regularSeason', title: 'All time Regular Season', head: ['Squadra', 'Stagioni', 'GP', 'Record', 'Pct'] })}
      {table({ k: 'playoff', title: 'All time Playoff', head: ['Squadra', 'Edizioni', 'GP', 'Record', 'Pct'] })}
      {table({ k: 'finals', title: 'All time Finals', head: ['Squadra', 'Edizioni', 'GP', 'Record', 'Pct'] })}
      <button className="btn" onClick={save}>Salva albo e record</button>
    </div>
  );
}

// Regolamento ufficiale: modifica articolo per articolo
