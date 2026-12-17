// Dashboard Commissioner · Landing e giornata: testi, comunicati, impostazioni, novità dell'app
import { useEffect, useState } from 'react';
import { doc, setDoc } from 'firebase/firestore';
import { db } from '../../firebase';
import { useData } from '../../lib/data';
import { matchdayState } from '../../lib/timing';

export default function Site({ config, ok, fail }) {
  const { live } = useData();
  const md = matchdayState(live?.schedule);
  const [c, setC] = useState(config);
  const [ann, setAnn] = useState('');
  useEffect(() => setC(config), [config]);
  const save = (patch) => setDoc(doc(db, 'config', 'app'), patch, { merge: true }).then(() => ok(), fail);
  const dl = c.lineupDeadline ? new Date(c.lineupDeadline) : null;
  const local = dl ? new Date(dl.getTime() - dl.getTimezoneOffset() * 60000).toISOString().slice(0, 16) : '';
  return (
    <div className="grid admin-grid">
      <div className="card pad">
        <h3>Landing pubblica</h3>
        <div className="field" style={{ marginTop: 12 }}><label>Titolo</label><input value={c.heroTitle || ''} onChange={(e) => setC({ ...c, heroTitle: e.target.value })} /></div>
        <div className="field"><label>Sottotitolo</label><textarea rows="3" value={c.heroSubtitle || ''} onChange={(e) => setC({ ...c, heroSubtitle: e.target.value })} /></div>
        <div className="field"><label>Stagione</label><input value={c.season || ''} onChange={(e) => setC({ ...c, season: e.target.value })} /></div>
        <label className="switch" style={{ marginBottom: 12 }}><input type="checkbox" checked={c.showGM !== false} onChange={(e) => setC({ ...c, showGM: e.target.checked })} /> Mostra i nomi dei GM nella landing</label>
        <button className="btn" onClick={() => save({ heroTitle: c.heroTitle, heroSubtitle: c.heroSubtitle, season: c.season, showGM: c.showGM !== false })}>Salva landing</button>
      </div>
      <div className="card pad">
        <h3>Giornata e formazioni</h3>
        <p className="small muted">Giornata, turni e blocco delle formazioni arrivano in automatico da Dunkest: non serve fare nulla.</p>
        <div className="row" style={{ gap: 8, flexWrap: 'wrap' }}>
          <span className="pill ok">Giornata {live?.matchday?.number ?? '–'}</span>
          <span className="pill">Turno {md.round || '–'}/{md.total || '–'}</span>
          <span className={`pill ${md.open ? 'ok' : 'warn'}`}>{md.label}</span>
        </div>
        <details style={{ marginTop: 12 }}>
          <summary className="small">Valori di riserva (solo se Dunkest non risponde)</summary>
          <p className="small muted">Usati solo quando i dati di Dunkest mancano. Ultimo valore salvato: giornata {config.matchday || '–'}.</p>
          <div className="row" style={{ marginTop: 8 }}>
            <div className="field" style={{ flex: 1 }}><label>Giornata</label><input type="number" value={c.matchday || ''} onChange={(e) => setC({ ...c, matchday: +e.target.value })} /></div>
            <div className="field" style={{ flex: 1 }}><label>Turno</label><input value={c.round || ''} onChange={(e) => setC({ ...c, round: e.target.value })} /></div>
          </div>
          <div className="field"><label>Scadenza sostituzioni</label><input type="datetime-local" value={local} onChange={(e) => setC({ ...c, lineupDeadline: e.target.value ? new Date(e.target.value).toISOString() : null })} /></div>
          <button className="btn sm" onClick={() => save({ matchday: c.matchday, round: c.round, lineupDeadline: c.lineupDeadline || null })}>Salva valori di riserva</button>
        </details>
      </div>
      <div className="card pad">
        <h3>Novità dell'app</h3>
        <p className="small muted">Compaiono in Home a ogni GM come riquadro chiudibile, una volta per aggiornamento.</p>
        <UpdateForm config={config} save={save} />
      </div>
      <div className="card pad">
        <h3>Comunicati</h3>
        {(config.announcements || []).map((a, i) => (
          <div key={i} className="row between" style={{ padding: '8px 0', borderBottom: '1px solid var(--line)' }}>
            <span className="small"><b>{a.date}</b> {a.text}</span>
            <button className="btn sm ghost" onClick={() => save({ announcements: config.announcements.filter((_, j) => j !== i) })}>Rimuovi</button>
          </div>
        ))}
        <div className="field" style={{ marginTop: 12 }}><label>Nuovo comunicato</label><textarea rows="2" value={ann} onChange={(e) => setAnn(e.target.value)} /></div>
        <button className="btn" disabled={!ann.trim()} onClick={() => save({ announcements: [{ date: new Date().toISOString().slice(0, 10), text: ann.trim() }, ...(config.announcements || [])] }).then(() => setAnn(''))}>Pubblica</button>
      </div>
    </div>
  );
}

function UpdateForm({ config, save }) {
  const [title, setTitle] = useState('');
  const [items, setItems] = useState('');
  const list = config.updates || [];
  const publish = () => {
    const today = new Date().toISOString().slice(0, 10);
    const u = { id: `${today}-${Date.now()}`, date: new Date().toLocaleDateString('it-IT'), title: title.trim(), items: items.split('\n').map((x) => x.replace(/^[-•]\s*/, '').trim()).filter(Boolean) };
    save({ updates: [u, ...list].slice(0, 20) }).then(() => { setTitle(''); setItems(''); });
  };
  return (
    <>
      {list.slice(0, 3).map((u) => <div key={u.id} className="small" style={{ padding: '6px 0', borderBottom: '1px solid var(--line)' }}><b>{u.date}</b> {u.title} <span className="muted">({u.items.length} punti)</span></div>)}
      <div className="field" style={{ marginTop: 10 }}><label htmlFor="up-title">Titolo</label><input id="up-title" value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Nuova sezione Tornei" /></div>
      <div className="field"><label htmlFor="up-items">Cosa cambia (una riga per punto)</label><textarea id="up-items" rows="4" value={items} onChange={(e) => setItems(e.target.value)} /></div>
      <button className="btn" disabled={!title.trim() || !items.trim()} onClick={publish}>Pubblica novità</button>
    </>
  );
}

// Storico: note e file (link al Drive) per ogni stagione; i vincitori arrivano dai palmarès
