// Dashboard Commissioner · Franchigie: nuove franchigie, sostituzioni e archivio di quelle che non ci sono più.
// Una franchigia archiviata esce da rose, formazioni, classifica e cap ma resta con tutti i suoi dati
// (rosa dell'ultima stagione, palmarès, premi, storico cap) per albo d'oro e storico.
import { useState } from 'react';
import { doc, setDoc, updateDoc, writeBatch } from 'firebase/firestore';
import { db } from '../../firebase';
import { useData } from '../../lib/data';
import { SEASON_KEY } from '../../lib/cap';
import { FranchiseLogo } from '../../components/ui';
import { FranchiseInfo, LogoEditor } from './Rosters';

const slug = (s) => s.normalize('NFKD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
const today = () => new Date().toISOString().slice(0, 10);
// dati che passano alla nuova franchigia quando ne sostituisce un'altra (subentro nella stessa rosa)
const INHERIT = ['roster', 'cut', 'injured', 'draftTotals', 'capTotals', 'taxPaid'];

export default function FranchisesAdmin({ ok, fail }) {
  const { franchises, pastFranchises, allFranchises } = useData();
  const [form, setForm] = useState({ name: '', gm: '', quartiere: '', zona: '', founded: new Date().getFullYear(), colors: '', replaces: '', historic: false, activeYears: '' });
  const [archiving, setArchiving] = useState(null); // { id, activeYears, archiveNotes }
  const [editId, setEditId] = useState(null);
  const id = slug(form.name);
  const exists = id && allFranchises.some((f) => f.id === id);
  const old = franchises.find((f) => f.id === form.replaces);

  const create = async () => {
    if (!id || exists) return;
    const base = {
      id, name: form.name.trim(), gm: form.gm.trim(), quartiere: form.quartiere.trim(), zona: form.zona.trim(), colors: form.colors.trim(),
      founded: form.founded ? +form.founded : null, names: [`${form.name.trim()} (${form.founded || new Date().getFullYear()}-oggi)`],
      palmares: [], awards: {}, roster: [], cut: [], injured: [], capTotals: {}, draftTotals: {}, createdAt: today(),
    };
    try {
      if (form.historic) {
        await setDoc(doc(db, 'franchises', id), { ...base, names: [form.name.trim()], archived: true, archivedAt: today(), activeYears: form.activeYears.trim() });
        ok(`${base.name} aggiunta allo storico`);
      } else if (old) {
        // sostituzione: la nuova eredita rosa e contratti, la vecchia viene archiviata con una copia di tutto
        const b = writeBatch(db);
        b.set(doc(db, 'franchises', id), { ...base, ...Object.fromEntries(INHERIT.map((k) => [k, old[k] ?? (['roster', 'cut', 'injured'].includes(k) ? [] : {})])), predecessor: old.id });
        b.update(doc(db, 'franchises', old.id), { archived: true, archivedAt: today(), successor: id, activeYears: old.activeYears || `${old.founded || ''}-${SEASON_KEY.slice(0, 4)}` });
        await b.commit();
        ok(`${base.name} sostituisce ${old.name}`);
      } else {
        await setDoc(doc(db, 'franchises', id), base);
        ok(`${base.name} creata`);
      }
      setForm({ ...form, name: '', gm: '', quartiere: '', zona: '', colors: '', replaces: '', historic: false, activeYears: '' });
    } catch (e) { fail(e); }
  };
  const archive = () => updateDoc(doc(db, 'franchises', archiving.id), { archived: true, archivedAt: today(), activeYears: archiving.activeYears, archiveNotes: archiving.archiveNotes })
    .then(() => { ok('Franchigia archiviata'); setArchiving(null); }, fail);
  const restore = (f) => updateDoc(doc(db, 'franchises', f.id), { archived: false }).then(() => ok(`${f.name} di nuovo in lega`), fail);
  const editing = allFranchises.find((f) => f.id === editId);
  const set = (k) => (e) => setForm({ ...form, [k]: e.target.type === 'checkbox' ? e.target.checked : e.target.value });

  return (
    <div className="grid">
      <div className="card pad">
        <h3>Nuova franchigia</h3>
        <p className="small muted">Per un GM che si ritira: scegli la franchigia che sostituisce. La nuova eredita rosa, contratti, tagli, Injury List e storico cap; la vecchia passa in archivio con tutti i suoi dati (rosa di quest'anno compresa) e resta nello storico. Per una squadra del passato (es. nell'albo d'oro) spunta "solo storico".</p>
        <div className="grid" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(190px, 1fr))', gap: '0 14px', marginTop: 10 }}>
          <div className="field"><label htmlFor="nf-name">Nome</label><input id="nf-name" value={form.name} onChange={set('name')} placeholder="Navigli Ghosts" />{exists && <small style={{ color: 'var(--cross)' }}>Esiste già</small>}</div>
          <div className="field"><label htmlFor="nf-gm">GM</label><input id="nf-gm" value={form.gm} onChange={set('gm')} /></div>
          <div className="field"><label htmlFor="nf-q">Quartiere</label><input id="nf-q" value={form.quartiere} onChange={set('quartiere')} /></div>
          <div className="field"><label htmlFor="nf-z">Zona</label><input id="nf-z" value={form.zona} onChange={set('zona')} placeholder="Zona 6" /></div>
          <div className="field"><label htmlFor="nf-f">Fondazione</label><input id="nf-f" type="number" value={form.founded} onChange={set('founded')} /></div>
          <div className="field"><label htmlFor="nf-c">Colori sociali</label><input id="nf-c" value={form.colors} onChange={set('colors')} placeholder="Blu, Giallo" /></div>
        </div>
        <label className="switch" style={{ margin: '6px 0 10px' }}><input type="checkbox" checked={form.historic} onChange={set('historic')} /> solo storico (squadra che non c'è più)</label>
        {form.historic
          ? <div className="field"><label htmlFor="nf-y">Anni in lega</label><input id="nf-y" value={form.activeYears} onChange={set('activeYears')} placeholder="2016-2020" /></div>
          : <div className="field"><label htmlFor="nf-r">Sostituisce (facoltativo)</label>
            <select id="nf-r" value={form.replaces} onChange={set('replaces')}><option value="">— nessuna: franchigia in più —</option>{franchises.map((f) => <option key={f.id} value={f.id}>{f.name}</option>)}</select></div>}
        {old && <p className="small">{old.name} verrà archiviata; {form.name || 'la nuova franchigia'} riceve i suoi {(old.roster || []).length} contratti. Ricordati di collegare l'account del nuovo GM in Utenti.</p>}
        <button className="btn" disabled={!id || exists} onClick={create}>{form.historic ? 'Aggiungi allo storico' : old ? 'Crea e sostituisci' : 'Crea franchigia'}</button>
      </div>

      <div className="card table-wrap">
        <div className="pad" style={{ paddingBottom: 0 }}><h3>In lega ({franchises.length})</h3></div>
        <table><tbody>{franchises.map((f) => (
          <tr key={f.id}>
            <td><span className="tcell"><FranchiseLogo f={f} size={26} /><b>{f.name}</b></span></td>
            <td className="small muted hide-sm">{f.gm}</td>
            <td style={{ textAlign: 'right' }}>
              {archiving?.id === f.id ? (
                <div className="grid" style={{ gap: 6, justifyItems: 'end' }}>
                  <input aria-label="Anni in lega" value={archiving.activeYears} onChange={(e) => setArchiving({ ...archiving, activeYears: e.target.value })} placeholder="Anni in lega, es. 2018-2027" style={{ width: 220 }} />
                  <input aria-label="Note" value={archiving.archiveNotes} onChange={(e) => setArchiving({ ...archiving, archiveNotes: e.target.value })} placeholder="Note (facoltative)" style={{ width: 220 }} />
                  <span className="row" style={{ gap: 6 }}><button className="btn sm ghost" onClick={() => setArchiving(null)}>Annulla</button><button className="btn sm red" onClick={archive}>Conferma archivio</button></span>
                </div>
              ) : <button className="btn sm ghost" onClick={() => setArchiving({ id: f.id, activeYears: `${f.founded || ''}-${SEASON_KEY.slice(0, 4)}`, archiveNotes: '' })}>Archivia</button>}
            </td>
          </tr>
        ))}</tbody></table>
      </div>

      <div className="card table-wrap">
        <div className="pad" style={{ paddingBottom: 0 }}><h3>Archivio · franchigie che non ci sono più ({pastFranchises.length})</h3>
          <p className="small muted">Compaiono nello Storico (in fondo) e nell'albo d'oro con il loro stemma. Rosa, cap e palmarès restano salvati.</p></div>
        <table><tbody>{pastFranchises.map((f) => (
          <tr key={f.id}>
            <td><span className="tcell"><FranchiseLogo f={f} size={26} /><span><b>{f.name}</b><small className="muted" style={{ display: 'block' }}>{f.activeYears}{(f.roster || []).length ? ` · ${(f.roster || []).length} contratti salvati` : ''}</small></span></span></td>
            <td style={{ textAlign: 'right' }}><span className="row" style={{ gap: 6, justifyContent: 'flex-end' }}>
              <button className="btn sm ghost" onClick={() => setEditId(editId === f.id ? null : f.id)}>{editId === f.id ? 'Chiudi' : 'Modifica dati'}</button>
              <button className="btn sm ghost" onClick={() => restore(f)}>Rimetti in lega</button>
            </span></td>
          </tr>
        ))}</tbody></table>
        {!pastFranchises.length && <p className="pad muted small">Nessuna franchigia in archivio.</p>}
      </div>

      {editing && <ArchivedEditor key={editing.id} f={editing} ok={ok} fail={fail} />}
    </div>
  );
}

function ArchivedEditor({ f, ok, fail }) {
  const write = (patch, msg) => updateDoc(doc(db, 'franchises', f.id), patch).then(() => ok(msg), fail);
  const [v, setV] = useState({ activeYears: f.activeYears || '', archiveNotes: f.archiveNotes || '', name: f.name });
  return (
    <>
      <div className="card pad">
        <h3>Archivio · {f.name}</h3>
        <div className="grid" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: '0 14px' }}>
          <div className="field"><label htmlFor="ar-n">Nome</label><input id="ar-n" value={v.name} onChange={(e) => setV({ ...v, name: e.target.value })} /></div>
          <div className="field"><label htmlFor="ar-y">Anni in lega</label><input id="ar-y" value={v.activeYears} onChange={(e) => setV({ ...v, activeYears: e.target.value })} /></div>
        </div>
        <div className="field"><label htmlFor="ar-no">Note</label><textarea id="ar-no" rows="3" value={v.archiveNotes} onChange={(e) => setV({ ...v, archiveNotes: e.target.value })} /></div>
        <button className="btn" onClick={() => write({ name: v.name.trim() || f.name, activeYears: v.activeYears, archiveNotes: v.archiveNotes }, 'Archivio salvato')}>Salva</button>
      </div>
      <LogoEditor f={f} write={write} />
      <FranchiseInfo f={f} write={write} />
    </>
  );
}
