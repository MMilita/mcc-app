// Dashboard Commissioner · Storico stagioni: note, link e correzioni del campione
import { useState } from 'react';
import { doc, setDoc } from 'firebase/firestore';
import { db } from '../../firebase';
import { useData } from '../../lib/data';
import { Spinner } from '../../components/ui';
import { buildSeasons, seasonLabel, useHistoryDoc } from '../History';

// Storico: note e file (link al Drive) per ogni stagione; i vincitori arrivano dai palmarès
export default function HistoryAdmin({ ok, fail }) {
  const { franchises, records } = useData();
  const stored = useHistoryDoc();
  const [sel, setSel] = useState(null);
  const [form, setForm] = useState(null);
  if (stored === undefined) return <Spinner />;
  const seasons = buildSeasons(franchises, records, stored);
  const year = sel || seasons[0]?.year;
  const s = seasons.find((x) => x.year === year) || { year };
  const cur = form?.year === year ? form : { year, notes: s.notes || '', links: s.links || [], champion: stored.seasons?.[year]?.champion || '' };
  const set = (patch) => setForm({ ...cur, ...patch });
  const save = () => setDoc(doc(db, 'league', 'history'), { ...stored, seasons: { ...(stored.seasons || {}), [year]: { notes: cur.notes, links: cur.links.filter((l) => l.url), ...(cur.champion ? { champion: cur.champion } : {}) } } }).then(() => ok(`Stagione ${seasonLabel(year)} salvata`), fail);
  return (
    <div className="grid">
      <div className="row" style={{ flexWrap: 'wrap' }}>
        <select aria-label="Stagione" value={year} onChange={(e) => { setSel(e.target.value); setForm(null); }} style={{ width: 'auto' }}>{seasons.map((x) => <option key={x.year} value={x.year}>{seasonLabel(x.year)}</option>)}</select>
        <a className="btn sm ghost" href={`/storico#stagione-${year}`} target="_blank" rel="noreferrer">Anteprima</a>
      </div>
      <div className="card pad">
        <p className="small muted">Campione, Regular Season, In-Season, Playout e premi arrivano dai palmarès delle franchigie (Rose & contratti → Dati societari). Qui aggiungi note e i file della stagione, per esempio i link ai file del Drive.</p>
        <div className="field"><label htmlFor="hs-champ">Campione (solo se manca o va corretto)</label><input id="hs-champ" value={cur.champion} placeholder={s.champion || ''} onChange={(e) => set({ champion: e.target.value })} /></div>
        <div className="field"><label htmlFor="hs-notes">Note della stagione</label><textarea id="hs-notes" rows="4" value={cur.notes} onChange={(e) => set({ notes: e.target.value })} placeholder="Finale 3-2, record di punti in gara 4..." /></div>
        <h3 style={{ marginTop: 6 }}>File della stagione</h3>
        {cur.links.map((l, i) => (
          <div key={i} className="row" style={{ marginTop: 8, flexWrap: 'wrap' }}>
            <input aria-label={`Nome file ${i + 1}`} value={l.label} placeholder="Roster 2024/25" onChange={(e) => set({ links: cur.links.map((x, j) => (j === i ? { ...x, label: e.target.value } : x)) })} style={{ flex: '1 1 160px', width: 'auto' }} />
            <input aria-label={`Link file ${i + 1}`} value={l.url} placeholder="https://drive.google.com/..." onChange={(e) => set({ links: cur.links.map((x, j) => (j === i ? { ...x, url: e.target.value } : x)) })} style={{ flex: '2 1 240px', width: 'auto' }} />
            <button className="btn sm ghost danger" onClick={() => set({ links: cur.links.filter((_, j) => j !== i) })} aria-label="Rimuovi file">✕</button>
          </div>
        ))}
        <div className="row" style={{ marginTop: 10 }}>
          <button className="btn sm ghost" onClick={() => set({ links: [...cur.links, { label: '', url: '' }] })}>+ Aggiungi file</button>
          <button className="btn" onClick={save}>Salva stagione</button>
        </div>
      </div>
    </div>
  );
}
