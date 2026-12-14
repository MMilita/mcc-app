// Dashboard Commissioner · Scelte al Draft scambiate nelle trade (league/picks)
import { useState } from 'react';
import { doc, setDoc } from 'firebase/firestore';
import { db } from '../../firebase';
import { useData } from '../../lib/data';
import { DRAFT_SEASONS, draftLabel, roundLabel, usePicks } from '../../lib/picks';
import { Spinner } from '../../components/ui';

const today = () => new Date().toISOString().slice(0, 10);

export default function PicksAdmin({ ok, fail }) {
  const { franchises, franchiseById } = useData();
  const picks = usePicks();
  const [add, setAdd] = useState({ season: DRAFT_SEASONS[0], round: 1, original: '', owner: '', date: today(), note: '' });
  const [delId, setDelId] = useState(null);
  if (picks === undefined) return <Spinner />;
  const save = (list, msg) => setDoc(doc(db, 'league', 'picks'), { list }).then(() => ok(msg), fail);
  // una scelta (stesso Draft, giro e squadra d'origine) esiste una volta sola: se è già stata scambiata si aggiorna il proprietario
  const same = (p) => p.season === add.season && +p.round === +add.round && p.original === add.original;
  const existing = picks.find(same);
  // il nuovo proprietario deve essere diverso da chi ha la scelta adesso
  const valid = !!(add.original && add.owner && +add.round >= 1 && add.owner !== (existing ? existing.owner : add.original));
  const submit = () => {
    const entry = { ...add, round: +add.round, id: existing?.id || `${add.season.slice(0, 4)}-${add.round}-${add.original}`, history: [...(existing?.history || []), { owner: existing?.owner || add.original, until: add.date }] };
    const list = existing ? picks.map((p) => (same(p) ? entry : p)) : [...picks, entry];
    save(list, `${roundLabel(add.round)} ${draftLabel(add.season)} di ${franchiseById[add.original]?.name} → ${franchiseById[add.owner]?.name}`)
      .then(() => setAdd({ ...add, note: '' }));
  };
  const remove = (p) => { if (delId !== p.id) { setDelId(p.id); return; } setDelId(null); save(picks.filter((x) => x.id !== p.id), 'Scelta rimossa'); };
  const sorted = picks.slice().sort((a, b) => b.season.localeCompare(a.season) || a.round - b.round || (franchiseById[a.original]?.name || '').localeCompare(franchiseById[b.original]?.name || ''));
  const name = (id) => franchiseById[id]?.name || id;
  const sel = (k, label) => (
    <div className="field"><label htmlFor={`pk-${k}`}>{label}</label>
      <select id={`pk-${k}`} value={add[k]} onChange={(e) => setAdd({ ...add, [k]: e.target.value })}><option value="">—</option>{franchises.map((f) => <option key={f.id} value={f.id}>{f.name}</option>)}</select></div>
  );
  return (
    <div className="grid">
      <div className="card pad">
        <h3>Registra una scelta scambiata</h3>
        <p className="small muted">Una riga per ogni scelta coinvolta nella trade. Se la stessa scelta viene scambiata di nuovo, registrala ancora con il nuovo proprietario: si aggiorna e resta la storia dei passaggi. Le scelte si vedono nella pagina di ogni franchigia, sotto la rosa.</p>
        <div className="grid" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(170px, 1fr))', gap: '0 14px', marginTop: 10 }}>
          <div className="field"><label htmlFor="pk-season">Draft</label><select id="pk-season" value={add.season} onChange={(e) => setAdd({ ...add, season: e.target.value })}>{DRAFT_SEASONS.map((s) => <option key={s} value={s}>{draftLabel(s)} ({s})</option>)}</select></div>
          <div className="field"><label htmlFor="pk-round">Giro</label><input id="pk-round" type="number" min="1" max="12" value={add.round} onChange={(e) => setAdd({ ...add, round: e.target.value })} /></div>
          {sel('original', 'Scelta originale di')}
          {sel('owner', 'Passa a')}
          <div className="field"><label htmlFor="pk-date">Data trade</label><input id="pk-date" type="date" value={add.date} onChange={(e) => setAdd({ ...add, date: e.target.value })} /></div>
          <div className="field"><label htmlFor="pk-note">Note</label><input id="pk-note" value={add.note} onChange={(e) => setAdd({ ...add, note: e.target.value })} placeholder="trade con Jokic, protetta top 3…" /></div>
        </div>
        {existing && <p className="small">Questa scelta è già registrata: ora è di {name(existing.owner)}. Salvando passa a {name(add.owner) || '…'}.</p>}
        <button className="btn" disabled={!valid} onClick={submit}>Registra</button>
      </div>
      <div className="card table-wrap">
        <div className="pad" style={{ paddingBottom: 0 }}><h3>Scelte scambiate ({picks.length})</h3></div>
        {sorted.length ? (
          <table>
            <thead><tr><th>Draft</th><th>Giro</th><th>Di</th><th>Ora a</th><th className="hide-sm">Trade</th><th /></tr></thead>
            <tbody>{sorted.map((p) => (
              <tr key={p.id}>
                <td className="num">{draftLabel(p.season)}</td><td>{roundLabel(p.round)}</td><td>{name(p.original)}</td><td><b>{name(p.owner)}</b></td>
                <td className="small muted hide-sm">{[p.date, p.note, (p.history || []).length > 1 ? `passaggi: ${p.history.map((h) => name(h.owner)).join(' → ')} → ${name(p.owner)}` : ''].filter(Boolean).join(' · ')}</td>
                <td><button className="btn sm ghost danger" onClick={() => remove(p)}>{delId === p.id ? 'Conferma' : 'Elimina'}</button></td>
              </tr>
            ))}</tbody>
          </table>
        ) : <p className="pad muted small">Nessuna scelta registrata.</p>}
      </div>
    </div>
  );
}
