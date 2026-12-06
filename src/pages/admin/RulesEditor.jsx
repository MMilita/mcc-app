// Dashboard Commissioner · Regolamento: testo ufficiale pubblicato su /regolamento
import { useEffect, useState } from 'react';
import { doc, setDoc } from 'firebase/firestore';
import { db } from '../../firebase';
import { Spinner } from '../../components/ui';
import { useRules } from '../Rules';

// Regolamento ufficiale: modifica articolo per articolo
export default function RulesEditor({ ok, fail }) {
  const rules = useRules();
  const [secs, setSecs] = useState(null);
  const [openId, setOpenId] = useState(null);
  useEffect(() => { if (rules && !secs) setSecs(rules.sections || []); }, [rules, secs]);
  if (!secs) return <Spinner />;
  const upd = (i, k, v) => setSecs(secs.map((s, j) => (j === i ? { ...s, [k]: v } : s)));
  // l'ancora pubblica (art-1-2) si ricalcola dal numero solo al salvataggio
  const save = () => {
    const sections = secs.map((s) => ({ ...s, id: s.num ? `art-${s.num.replace(/\./g, '-')}` : s.id }));
    setDoc(doc(db, 'league', 'rules'), { ...rules, sections, updatedAt: new Date() }).then(() => { setSecs(sections); ok('Regolamento salvato'); }, fail);
  };
  const addAfter = (i) => { const n = [...secs]; n.splice(i + 1, 0, { num: '', title: 'Nuovo articolo', body: '', id: `art-new-${Date.now()}` }); setSecs(n); setOpenId(n[i + 1].id); };
  return (
    <div className="grid">
      <div className="row between" style={{ flexWrap: 'wrap' }}>
        <p className="small muted" style={{ margin: 0 }}>Testo ufficiale pubblicato su /regolamento. Paragrafi separati da una riga vuota; elenchi con “• ”; tabelle con righe “| a | b |”.</p>
        <span className="row"><a className="btn sm ghost" href="/regolamento" target="_blank" rel="noreferrer">Anteprima</a><button className="btn" onClick={save}>Salva regolamento</button></span>
      </div>
      {secs.map((s, i) => (
        <div key={s.id} className="card pad">
          <div className="row between" style={{ flexWrap: 'wrap' }}>
            <button className="btn sm ghost" style={{ color: 'inherit' }} onClick={() => setOpenId(openId === s.id ? null : s.id)}><b>{s.num}</b>&nbsp;{s.title}</button>
            <span className="row" style={{ gap: 4 }}>
              <button className="btn sm ghost" onClick={() => addAfter(i)}>+ Articolo dopo</button>
              <button className="btn sm ghost danger" onClick={() => setSecs(secs.filter((_, j) => j !== i))}>Elimina</button>
            </span>
          </div>
          {openId === s.id && (
            <div className="grid" style={{ gap: 8, marginTop: 10 }}>
              <div className="row"><input aria-label="Numero articolo" value={s.num} onChange={(e) => upd(i, 'num', e.target.value)} style={{ width: 80 }} /><input aria-label="Titolo articolo" value={s.title} onChange={(e) => upd(i, 'title', e.target.value)} /></div>
              <textarea aria-label={`Testo articolo ${s.num}`} rows={Math.min(24, Math.max(6, s.body.split('\n').length + 2))} value={s.body} onChange={(e) => upd(i, 'body', e.target.value)} />
            </div>
          )}
        </div>
      ))}
      <button className="btn" onClick={save}>Salva regolamento</button>
    </div>
  );
}

// Configurazione tornei: giornate, sorteggio IST, lunghezza serie
