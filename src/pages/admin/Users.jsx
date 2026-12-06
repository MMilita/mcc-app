// Dashboard Commissioner · Utenti e accessi: collegamento account Google ↔ franchigia, Commissioner, inviti
import { useEffect, useState } from 'react';
import { arrayRemove, arrayUnion, deleteDoc, doc, onSnapshot, setDoc, updateDoc } from 'firebase/firestore';
import { db } from '../../firebase';
import { useData } from '../../lib/data';

export default function Users({ users, franchises, ok, fail }) {
  const { config } = useData();
  const [admins, setAdmins] = useState([]);
  useEffect(() => onSnapshot(doc(db, 'config', 'admins'), (s) => setAdmins(s.data()?.emails || [])), []);
  const { user } = useData();
  const toggleAdmin = (email) => {
    const remove = admins.includes(email);
    if (remove && email === user?.email) { fail(new Error('Non puoi togliere i permessi a te stesso')); return; }
    if (remove && admins.length <= 1) { fail(new Error("Serve almeno un Commissioner")); return; }
    setDoc(doc(db, 'config', 'admins'), { emails: remove ? arrayRemove(email) : arrayUnion(email) }, { merge: true }).then(() => ok(), fail);
  };
  const suggest = (u) => franchises.find((f) => f.gm && u.name && f.gm.toLowerCase().split(' ').every((w) => u.name.toLowerCase().includes(w)))?.id;
  return (
    <div className="card table-wrap">
      <div className="pad" style={{ paddingBottom: 0 }}>
        <h3>Utenti e accessi</h3>
        <p className="small muted">Ogni GM accede con Google; qui colleghi il suo account alla franchigia (può modificare solo la propria formazione). Condividi il link dell'app nel gruppo: {window.location.origin}/app</p>
      </div>
      <table>
        <thead><tr><th>Utente</th><th>Franchigia</th><th>Commissioner</th></tr></thead>
        <tbody>{users.map((u) => (
          <tr key={u.id}>
            <td><b>{u.name}</b><div className="small muted">{u.email}</div></td>
            <td>
              <select value={u.franchiseId || ''} onChange={(e) => updateDoc(doc(db, 'users', u.id), { franchiseId: e.target.value || null }).then(() => ok(), fail)}>
                <option value="">— nessuna —</option>
                {franchises.map((f) => <option key={f.id} value={f.id}>{f.name}{suggest(u) === f.id ? ' ★' : ''}</option>)}
              </select>
            </td>
            <td><label className="switch"><input type="checkbox" checked={admins.includes(u.email)} onChange={() => toggleAdmin(u.email)} /> admin</label></td>
          </tr>
        ))}</tbody>
      </table>
      {!users.length && <p className="pad muted">Nessun utente ha ancora fatto accesso.</p>}
      <p className="pad small muted" style={{ margin: 0 }}>★ = franchigia suggerita in base al nome del GM. Stagione {config.season}.</p>
      <PreAssign franchises={franchises} ok={ok} fail={fail} />
    </div>
  );
}

function PreAssign({ franchises, ok, fail }) {
  const [map, setMap] = useState({});
  const [email, setEmail] = useState('');
  const [fid, setFid] = useState('');
  useEffect(() => onSnapshot(doc(db, 'config', 'gmEmails'), (s) => setMap(s.data()?.map || {}), () => setMap({})), []);
  // elenco completo (solo admin) + un invito per email, leggibile solo dal diretto interessato
  const save = (next) => Promise.all([
    setDoc(doc(db, 'config', 'gmEmails'), { map: next }),
    ...Object.entries(next).map(([e, f]) => setDoc(doc(db, 'invites', e), { franchiseId: f })),
    ...Object.keys(map).filter((e) => !(e in next)).map((e) => deleteDoc(doc(db, 'invites', e))),
  ]).then(() => ok(), fail);
  const valid = /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email.trim());
  return (
    <div className="pad" style={{ borderTop: '1px solid var(--line)' }}>
      <h3>Email dei GM (assegnazione automatica)</h3>
      <p className="small muted">Chi accede la prima volta con una di queste email Google si ritrova già collegato alla sua franchigia.</p>
      <table><tbody>{Object.entries(map).map(([e, f]) => (
        <tr key={e}><td className="small">{e}</td><td className="small">{franchises.find((x) => x.id === f)?.name || f}</td>
          <td><button className="btn sm ghost" onClick={() => { const n = { ...map }; delete n[e]; save(n); }}>Rimuovi</button></td></tr>
      ))}</tbody></table>
      <div className="row" style={{ flexWrap: 'wrap', marginTop: 10 }}>
        <input id="pre-email" type="email" placeholder="email@gmail.com" value={email} onChange={(e) => setEmail(e.target.value)} style={{ flex: '1 1 200px', width: 'auto' }} />
        <select id="pre-fid" value={fid} onChange={(e) => setFid(e.target.value)} style={{ flex: '1 1 200px', width: 'auto' }}>
          <option value="">Franchigia…</option>{franchises.map((f) => <option key={f.id} value={f.id}>{f.name}</option>)}
        </select>
        <button className="btn sm" disabled={!valid || !fid} onClick={() => save({ ...map, [email.trim().toLowerCase()]: fid }).then(() => { setEmail(''); setFid(''); })}>Aggiungi</button>
      </div>
    </div>
  );
}
