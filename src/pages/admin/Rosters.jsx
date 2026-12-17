// Dashboard Commissioner · Rose e contratti: firme, tagli, Injury List, stipendi, stemmi e dati societari
import { Fragment, useMemo, useState } from 'react';
import { doc, updateDoc } from 'firebase/firestore';
import { db } from '../../firebase';
import { fmt } from '../../lib/data';
import { CAP, capSummary, CONTRACT_KINDS, contractKind, contractType, cutCharge, isRookieScale, keyOf, pastSeasons, SEASON_KEY } from '../../lib/cap';
import { ContractLegend, FranchiseLogo, Spinner } from '../../components/ui';


// stagioni successive a quella in corso (es. 2026/2027 → 2027/2028, 2028/2029)
const NEXT = [1, 2].map((k) => { const y = +SEASON_KEY.slice(0, 4) + k; return `${y}/${y + 1}`; });
const up1 = (x) => Math.ceil(x * 10 - 1e-9) / 10; // arrotondamento per eccesso (Regolamento par. 3)

export default function Rosters({ franchises, franchiseById, players, playerByKey, owners, ok, fail }) {
  const [selFid, setFid] = useState(null);
  const fid = selFid || franchises[0]?.id; // le franchigie possono arrivare dopo il primo render
  const f = franchiseById[fid];
  const [add, setAdd] = useState({ name: '', years: 1, salary: '' });
  const [pending, setPending] = useState(null); // { kind, name } azione da confermare
  const [delOther, setDelOther] = useState(null); // conferma per eliminare tagliati / Injury List (si perde il peso sul cap)
  const free = useMemo(() => players.filter((p) => !owners[keyOf(p.name)]).sort((a, b) => a.name.localeCompare(b.name)), [players, owners]);
  if (!f) return <Spinner />;
  const write = (patch, msg) => updateDoc(doc(db, 'franchises', f.id), patch).then(() => ok(msg), fail);
  const c = capSummary(f);
  const today = () => new Date().toISOString().slice(0, 10);
  const without = (list, name) => (list || []).filter((x) => x.name !== name);

  // azioni sul giocatore (Regolamento: taglio 50% sul cap; Injury List recupera il 90% della stagione in corso)
  const ACTIONS = {
    cut: { label: 'Taglia', confirm: (p) => `Tagliare ${p.name}? Peserà il 50% sul cap per ${isRookieScale(p) && Object.keys(p.salaries || {}).sort().indexOf(SEASON_KEY) < 2 ? 'i due anni garantiti della Rookie Scale (le Team Option del 3°-4° anno pesano 0)' : 'tutta la durata del contratto'} (taglio ${(f.cut || []).length + 1} di 4).`,
      run: (p) => write({ roster: without(f.roster, p.name), cut: [...(f.cut || []), { ...p, cutAt: today() }] }, `${p.name} tagliato`) },
    il: { label: 'Injury List', confirm: (p) => `Mettere ${p.name} in Injury List? Libera lo slot e recupera il 90% dello stipendio ${SEASON_KEY}; non sarà utilizzabile fino alla prossima stagione.`,
      run: (p) => write({ roster: without(f.roster, p.name), injured: [...(f.injured || []), { ...p, orig: p.salaries, salaries: { ...p.salaries, [SEASON_KEY]: Math.round((p.salaries?.[SEASON_KEY] || 0) * 0.1 * 10) / 10 }, ilAt: today() }] }, `${p.name} in Injury List`) },
    del: { label: 'Elimina', confirm: (p) => `Eliminare ${p.name}? Esce dalla rosa e la franchigia recupera il 100% del contratto (nessun peso sul cap). Da usare per un giocatore senza più contratto NBA o non più nel listone Dunkest (art. 4.5), o per un inserimento sbagliato. Per un taglio normale (50%) usa "Taglia".`,
      run: (p) => write({ roster: without(f.roster, p.name) }, `${p.name} eliminato`) },
  };
  // fotografa il monte stipendi attuale di tutte le franchigie come "fine FantaDraft" della stagione
  const snapshotAll = () => Promise.all(franchises.map((x) => updateDoc(doc(db, 'franchises', x.id), { draftTotals: { ...(x.draftTotals || {}), [SEASON_KEY]: capSummary({ ...x, draftTotals: {} }).total } })))
    .then(() => ok('Totali di fine Draft registrati'), fail);
  const restoreCut = (p) => { const { cutAt, ...rest } = p; write({ cut: without(f.cut, p.name), roster: [...f.roster, rest] }, `${p.name} ripristinato`); };
  const restoreIl = (p) => { const { ilAt, orig, ...rest } = p; write({ injured: without(f.injured, p.name), roster: [...f.roster, { ...rest, salaries: orig || rest.salaries }] }, `${p.name} tolto dalla Injury List`); };
  const removeOther = (key, p) => {
    if (delOther !== `${key}:${p.name}`) { setDelOther(`${key}:${p.name}`); return; }
    setDelOther(null); write({ [key]: without(f[key], p.name) }, `${p.name} rimosso`);
  };
  const delLabel = (key, p) => (delOther === `${key}:${p.name}` ? 'Conferma elimina' : 'Elimina');
  const setSalary = (p, v) => (v === '' || !Number.isFinite(+v) ? undefined : write({ roster: f.roster.map((x) => (x.name === p.name ? { ...x, salaries: { ...x.salaries, [SEASON_KEY]: +v } } : x)) }));
  const setRole = (p, v) => write({ roster: f.roster.map((x) => (x.name === p.name ? { ...x, role: v } : x)) });
  // tipo di contratto: rookie forza la Rookie Scale anche con meno di 4 stagioni, RFA = rifirma annuale (art. 4.7)
  const setType = (p, t) => write({ roster: f.roster.map((x) => (x.name === p.name ? (t === 'rfa' ? { ...x, rfa: SEASON_KEY } : { ...x, rookie: t === 'rookie', rfa: false }) : x)) }, `${p.name}: contratto ${CONTRACT_KINDS[t === 'rookie' ? 'rookie' : t].replace(' · anni garantiti', '')}`);
  const sign = () => {
    const dk = players.find((p) => p.name === add.name);
    if (!dk) return;
    const owner = owners[keyOf(dk.name)];
    if (owner) { fail(new Error(`${dk.name} è già a roster di ${franchiseById[owner]?.name || owner}`)); return; }
    const base = +add.salary || dk.cr;
    const salaries = { [SEASON_KEY]: up1(base) };
    if (add.years >= 2) salaries[NEXT[0]] = up1(base * 1.5);
    if (add.years >= 3) salaries[NEXT[1]] = up1(base * 2);
    write({ roster: [...f.roster, { name: dk.name, team: dk.team, role: dk.pos, salaries, signedAt: today(), ...(add.years === -1 ? { rfa: SEASON_KEY } : {}) }] }, `${dk.name} firmato`).then(() => setAdd({ name: '', years: 1, salary: '' }));
  };
  const dkSel = players.find((p) => p.name === add.name);
  const yrs = (p) => Object.entries(p.salaries || {}).filter(([k]) => k > SEASON_KEY).map(([k, v]) => `${k.slice(2, 4)}/${k.slice(7)}: ${v}`).join(' · ');

  return (
    <div className="grid">
      <div className="row" style={{ flexWrap: 'wrap' }}>
        <select aria-label="Franchigia" value={fid} onChange={(e) => { setFid(e.target.value); setPending(null); }} style={{ width: 'auto' }}>{franchises.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}</select>
        <span className={`pill ${c.status === 'ok' ? 'ok' : c.status === 'apron' ? 'bad' : 'warn'}`}>Totale {fmt(c.total)} · spazio {fmt(c.space)}</span>
        <span className="pill">{c.players} a roster · {(f.cut || []).length}/4 tagli · {(f.injured || []).length} in IL</span>
      </div>
      <div className="card pad row" style={{ flexWrap: 'wrap', gap: 10 }}>
        <label className="small" htmlFor="draft-total" style={{ fontWeight: 700 }}>Monte stipendi a fine FantaDraft {SEASON_KEY}</label>
        <input id="draft-total" type="number" step="0.1" defaultValue={f.draftTotals?.[SEASON_KEY] ?? ''} key={`dt-${f.id}-${f.draftTotals?.[SEASON_KEY] ?? ''}`} style={{ width: 110 }}
          onBlur={(e) => { const val = e.target.value === '' ? null : +e.target.value; if (val !== (f.draftTotals?.[SEASON_KEY] ?? null)) write({ draftTotals: { ...(f.draftTotals || {}), [SEASON_KEY]: val } }, 'Totale fine Draft salvato'); }} />
        <span className="small muted">Se supera 120 diventa il minimo conteggiato a fine stagione (art. 3.1). {c.draftFloor != null ? `Attuale ${fmt(c.total)}, a fine stagione conta ${fmt(c.counted)}.` : ''}</span>
        <button className="btn sm ghost" onClick={snapshotAll}>Registra fine Draft per tutte le franchigie</button>
      </div>

      <div className="card table-wrap">
        <table>
          <thead><tr><th>Ruolo</th><th>Giocatore</th><th>Stip. 26/27</th><th className="hide-sm">Anni successivi</th><th>Azioni</th></tr></thead>
          <tbody>{(f.roster || []).map((p) => (
            <Fragment key={p.name}>
              <tr>
                <td><select aria-label={`Ruolo ${p.name}`} value={p.role} onChange={(e) => setRole(p, e.target.value)} style={{ width: 62, padding: '6px' }}>{['G', 'A', 'C'].map((r) => <option key={r}>{r}</option>)}</select></td>
                <td><b>{p.name}</b> <span className="small muted">{playerByKey?.[keyOf(p.name)]?.team || p.team}</span>
                  <div><select aria-label={`Contratto ${p.name}`} className={`ck ck-${contractKind(p)}`} value={contractType(p)} onChange={(e) => setType(p, e.target.value)} style={{ width: 'auto', padding: '3px 6px', fontSize: 12, marginTop: 4 }}>
                    <option value="std">Standard</option><option value="rookie">Rookie</option><option value="rfa">RFA</option>
                  </select></div></td>
                <td><input aria-label={`Stipendio ${p.name}`} type="number" step="0.1" defaultValue={p.salaries?.[SEASON_KEY] ?? ''} onBlur={(e) => e.target.value !== String(p.salaries?.[SEASON_KEY] ?? '') && setSalary(p, e.target.value)} style={{ width: 84 }} /></td>
                <td className="small muted hide-sm">{yrs(p)}</td>
                <td><div className="row" style={{ gap: 4, flexWrap: 'wrap' }}>
                  {Object.entries(ACTIONS).map(([k, a]) => <button key={k} className={`btn sm ${k === 'del' ? 'ghost danger' : 'ghost'}`} onClick={() => setPending({ kind: k, name: p.name })}>{a.label}</button>)}
                </div></td>
              </tr>
              {pending?.name === p.name && (
                <tr className="confirm-row"><td colSpan={5}>
                  <div className="row between" style={{ flexWrap: 'wrap' }}>
                    <span className="small">{ACTIONS[pending.kind].confirm(p)}</span>
                    <span className="row" style={{ gap: 6 }}>
                      <button className="btn sm ghost" onClick={() => setPending(null)}>Annulla</button>
                      <button className={`btn sm ${pending.kind === 'del' ? 'red' : ''}`} onClick={() => { ACTIONS[pending.kind].run(p); setPending(null); }}>Conferma: {ACTIONS[pending.kind].label}</button>
                    </span>
                  </div>
                </td></tr>
              )}
            </Fragment>
          ))}</tbody>
        </table>
        <div className="pad" style={{ paddingTop: 10 }}><ContractLegend /></div>
      </div>

      {((f.cut || []).length > 0 || (f.injured || []).length > 0) && (
        <div className="card table-wrap">
          <div className="pad" style={{ paddingBottom: 0 }}><h3>Tagliati e Injury List</h3></div>
          <table><tbody>
            {(f.cut || []).map((p) => (
              <tr key={`c-${p.name}`}><td><span className="pill bad">Tagliato</span></td><td><b>{p.name}</b><div className="small muted">{p.cutAt ? `dal ${p.cutAt} · ` : ''}pesa {fmt(cutCharge(p))} sul cap</div></td>
                <td className="row" style={{ gap: 4, justifyContent: 'flex-end' }}><button className="btn sm ghost" onClick={() => restoreCut(p)}>Ripristina</button><button className="btn sm ghost danger" onClick={() => removeOther('cut', p)}>{delLabel('cut', p)}</button></td></tr>
            ))}
            {(f.injured || []).map((p) => (
              <tr key={`i-${p.name}`}><td><span className="pill warn">Injury List</span></td><td><b>{p.name}</b><div className="small muted">{p.ilAt ? `dal ${p.ilAt} · ` : ''}pesa {fmt(p.salaries?.[SEASON_KEY] || 0)} sul cap (10%)</div></td>
                <td className="row" style={{ gap: 4, justifyContent: 'flex-end' }}><button className="btn sm ghost" onClick={() => restoreIl(p)}>Ripristina</button><button className="btn sm ghost danger" onClick={() => removeOther('injured', p)}>{delLabel('injured', p)}</button></td></tr>
            ))}
          </tbody></table>
        </div>
      )}

      <div className="card pad">
        <h3>Firma free agent (asta chiusa)</h3>
        <div className="grid" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', marginTop: 12 }}>
          <div className="field"><label htmlFor="fa-name">Giocatore</label>
            <input id="fa-name" list="fa-list" value={add.name} onChange={(e) => setAdd({ ...add, name: e.target.value })} placeholder="Cerca tra i liberi" />
            <datalist id="fa-list">{free.map((p) => <option key={p.id} value={p.name}>{p.team} {p.pos} · {p.cr}</option>)}</datalist>
          </div>
          <div className="field"><label htmlFor="fa-price">Prezzo d'asta</label><input id="fa-price" type="number" step="0.1" value={add.salary} placeholder={dkSel ? `min ${dkSel.cr}` : ''} onChange={(e) => setAdd({ ...add, salary: e.target.value })} /></div>
          <div className="field"><label htmlFor="fa-years">Durata</label><select id="fa-years" value={add.years} onChange={(e) => setAdd({ ...add, years: +e.target.value })}><option value={1}>1 anno</option><option value={2}>2 anni (+50%)</option><option value={3}>3 anni (+100%)</option><option value={-1}>Rifirma RFA (1 anno)</option></select></div>
        </div>
        {dkSel && +add.salary > 0 && +add.salary < dkSel.cr && <p className="small" style={{ color: 'var(--cross)' }}>Offerta sotto il valore Dunkest attuale ({dkSel.cr}): non ammessa dal regolamento.</p>}
        {add.years === -1 && <p className="small muted">RFA (art. 4.7): contratto annuale; prezzo = nuova valutazione Dunkest, o il massimo tra questa e l'ultimo anno di contratto se dichiarato a fine 2° o 3° anno. In rosa comparirà in viola. Se il giocatore è ancora in rosa, basta inserire lo stipendio e scegliere RFA dal menu sotto il suo nome.</p>}
        <button className="btn" disabled={!dkSel || (+add.salary > 0 && +add.salary < dkSel.cr)} onClick={sign}>Aggiungi a {f.name}</button>
      </div>

      <CapHistoryEditor key={`ch-${f.id}`} f={f} franchises={franchises} write={write} ok={ok} fail={fail} />
      <LogoEditor f={f} write={write} />
      <FranchiseInfo key={f.id} f={f} write={write} />
    </div>
  );
}

// Storico del cap: cap finale e luxury tax delle stagioni chiuse (art. 3.1, mai tre stagioni di tax di fila).
// A fine stagione "Chiudi stagione" registra il cap conteggiato e la tax di tutte le franchigie.
function CapHistoryEditor({ f, franchises, write, ok, fail }) {
  const seasons = pastSeasons(3);
  const [v, setV] = useState(() => Object.fromEntries(seasons.flatMap((s) => [[`c${s}`, f.capTotals?.[s] ?? ''], [`t${s}`, f.taxPaid?.[s] ?? '']])));
  const [confirm, setConfirm] = useState(false);
  const num = (x) => (x === '' || x == null ? null : +x);
  const save = () => write({
    capTotals: { ...(f.capTotals || {}), ...Object.fromEntries(seasons.map((s) => [s, num(v[`c${s}`])])) },
    taxPaid: { ...(f.taxPaid || {}), ...Object.fromEntries(seasons.map((s) => [s, num(v[`t${s}`])])) },
  }, 'Storico cap salvato');
  const closeSeason = () => Promise.all(franchises.map((x) => { const c = capSummary(x); return updateDoc(doc(db, 'franchises', x.id), { capTotals: { ...(x.capTotals || {}), [SEASON_KEY]: c.counted }, taxPaid: { ...(x.taxPaid || {}), [SEASON_KEY]: c.taxEuro } }); }))
    .then(() => { setConfirm(false); ok(`Cap finale ${SEASON_KEY} registrato`); }, fail);
  return (
    <div className="card pad" style={{ minWidth: 0 }}>
      <h3>Storico salary cap · {f.name}</h3>
      <p className="small muted">Cap finale e luxury tax delle stagioni chiuse: si vedono nel riquadro del cap, nella pagina della franchigia e in Lega → Salary cap. Con due stagioni di tax di fila la franchigia può sforare durante la Regular Season, ma deve essere sotto il cap al FantaDraft e a fine stagione (art. 3.1): nessun blocco sulle operazioni in stagione.</p>
      <div className="table-wrap"><table>
        <thead><tr><th>Stagione</th><th>Cap finale</th><th>Luxury tax €</th></tr></thead>
        <tbody>{seasons.map((s) => (
          <tr key={s}><td className="num">{s}</td>
            <td><input aria-label={`Cap finale ${s}`} type="number" step="0.1" value={v[`c${s}`]} onChange={(e) => setV({ ...v, [`c${s}`]: e.target.value })} style={{ width: 100 }} /> {num(v[`c${s}`]) > CAP && <span className="pill bad">LT</span>}</td>
            <td><input aria-label={`Luxury tax ${s}`} type="number" step="0.1" value={v[`t${s}`]} onChange={(e) => setV({ ...v, [`t${s}`]: e.target.value })} style={{ width: 100 }} /></td></tr>
        ))}</tbody>
      </table></div>
      <div className="row" style={{ gap: 8, flexWrap: 'wrap', marginTop: 10 }}>
        <button className="btn" onClick={save}>Salva storico</button>
        {confirm
          ? <><span className="small">Registra per tutte le franchigie il cap conteggiato e la tax di oggi come finali {SEASON_KEY}?</span><button className="btn sm ghost" onClick={() => setConfirm(false)}>Annulla</button><button className="btn sm red" onClick={closeSeason}>Conferma</button></>
          : <button className="btn sm ghost" title="Da usare a fine Regular Season" onClick={() => setConfirm(true)}>Chiudi stagione {SEASON_KEY}</button>}
      </div>
    </div>
  );
}

// stemma: l'immagine caricata viene ritagliata al centro in un quadrato 256x256 e salvata come WebP
// direttamente nel documento della franchigia (pochi KB, niente Storage)
function imageToLogo(file) {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      const S = 256, side = Math.min(img.naturalWidth, img.naturalHeight);
      const c = document.createElement('canvas'); c.width = S; c.height = S;
      const g = c.getContext('2d');
      g.fillStyle = '#fff'; g.fillRect(0, 0, S, S); // sfondo bianco come il cerchio dello stemma
      g.drawImage(img, (img.naturalWidth - side) / 2, (img.naturalHeight - side) / 2, side, side, 0, 0, S, S);
      URL.revokeObjectURL(url);
      // Safari non sa salvare in WebP: in quel caso JPEG
      const type = c.toDataURL('image/webp').startsWith('data:image/webp') ? 'image/webp' : 'image/jpeg';
      let q = 0.88, out = c.toDataURL(type, q);
      while (out.length > 150000 && q > 0.4) { q -= 0.12; out = c.toDataURL(type, q); }
      resolve(out);
    };
    img.onerror = () => { URL.revokeObjectURL(url); reject(new Error('Immagine non leggibile')); };
    img.src = url;
  });
}

export function LogoEditor({ f, write }) {
  const [busy, setBusy] = useState(false);
  const original = `/logos/${f.id}.webp`;
  const onFile = async (e) => {
    const file = e.target.files?.[0]; e.target.value = '';
    if (!file) return;
    setBusy(true);
    try { await write({ logo: await imageToLogo(file) }, 'Stemma aggiornato'); } finally { setBusy(false); }
  };
  return (
    <div className="card pad">
      <h3>Stemma · {f.name}</h3>
      <div className="row" style={{ gap: 16, marginTop: 10, flexWrap: 'wrap' }}>
        <FranchiseLogo f={f} size={88} />
        <div className="grid" style={{ gap: 8 }}>
          <label className="btn sm" style={{ cursor: 'pointer' }}>
            {busy ? 'Caricamento…' : 'Carica nuovo stemma'}
            <input type="file" accept="image/*" onChange={onFile} disabled={busy} style={{ display: 'none' }} aria-label={`Nuovo stemma ${f.name}`} />
          </label>
          {f.logo !== original && !f.createdAt && <button className="btn sm ghost" onClick={() => write({ logo: original }, 'Stemma originale ripristinato')}>Ripristina stemma originale</button>}
        </div>
      </div>
      <p className="small muted" style={{ marginTop: 10 }}>PNG, JPG o WebP. Meglio un'immagine quadrata: viene ritagliata al centro e mostrata in un cerchio. Cambia subito su sito e app.</p>
    </div>
  );
}

// Dati societari, palmarès e premi: una voce per riga
export function FranchiseInfo({ f, write }) {
  const AW = ['MVP', 'DPY', 'ROY', '6MY', 'MIP', 'CPY', 'COY'];
  const [v, setV] = useState(() => ({
    gm: f.gm || '', quartiere: f.quartiere || '', zona: f.zona || '', founded: f.founded || '', arena: f.arena || '', colors: f.colors || '',
    names: (f.names || []).join('\n'), palmares: (f.palmares || []).join('\n'),
    ...Object.fromEntries(AW.map((a) => [`aw_${a}`, (f.awards?.[a] || []).join('\n')])),
  }));
  const lines = (s) => s.split('\n').map((x) => x.trim()).filter(Boolean);
  const save = () => write({
    gm: v.gm, quartiere: v.quartiere, zona: v.zona, founded: v.founded ? +v.founded : null, arena: v.arena, colors: v.colors,
    names: lines(v.names), palmares: lines(v.palmares),
    awards: Object.fromEntries(AW.map((a) => [a, lines(v[`aw_${a}`])]).filter(([, x]) => x.length)),
  }, 'Dati franchigia salvati');
  const F = (k, label, props = {}) => <div className="field"><label htmlFor={`fi-${k}`}>{label}</label><input id={`fi-${k}`} value={v[k]} onChange={(e) => setV({ ...v, [k]: e.target.value })} {...props} /></div>;
  const T = (k, label, hint) => <div className="field"><label htmlFor={`fi-${k}`}>{label}</label><textarea id={`fi-${k}`} rows="3" value={v[k]} placeholder={hint} onChange={(e) => setV({ ...v, [k]: e.target.value })} /></div>;
  return (
    <div className="card pad">
      <h3>Dati societari, palmarès e premi · {f.name}</h3>
      <p className="small muted">Una voce per riga. Le modifiche compaiono subito su sito e app.</p>
      <div className="grid" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: '0 14px' }}>
        {F('gm', 'GM')}{F('quartiere', 'Quartiere')}{F('zona', 'Zona')}{F('founded', 'Fondazione', { type: 'number' })}{F('arena', 'Arena')}{F('colors', 'Colori sociali')}
      </div>
      <div className="grid" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))', gap: '0 14px' }}>
        {T('names', 'Denominazioni (storia)', 'Besenzanica Red Lights (2018-2021)')}
        {T('palmares', 'Palmarès', '1 Titolo MCC (2025)')}
        {AW.map((a) => T(`aw_${a}`, `Premi ${a}`, 'Nikola Jokic (2024)'))}
      </div>
      <button className="btn" onClick={save}>Salva dati franchigia</button>
    </div>
  );
}

// Albo d'oro e record all time modificabili
