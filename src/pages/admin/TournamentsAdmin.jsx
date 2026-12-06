// Dashboard Commissioner · Tornei: giornate, sorteggio In-Season, lunghezza delle serie
import { useEffect, useState } from 'react';
import { doc, setDoc } from 'firebase/firestore';
import { db } from '../../firebase';
import { Spinner } from '../../components/ui';
import Tournaments, { useTournamentsConfig } from '../../components/Tournaments';
import { useH2H } from '../../lib/h2h';
import { istDraw, istGroupMds, istPots, parseMds, standingsAt } from '../../lib/tournaments';

const GROUPS = ['A', 'B', 'C', 'D'];

// Configurazione tornei: giornate, sorteggio IST, lunghezza serie
export default function TournamentsAdmin({ ok, fail }) {
  const cfg = useTournamentsConfig();
  const { matchdays, meta } = useH2H();
  const [v, setV] = useState(null);
  const [preview, setPreview] = useState(false);
  const [armed, setArmed] = useState(false); // conferma prima di annullare il sorteggio (è casuale: non si rifà uguale)
  const [manual, setManual] = useState(null); // gironi inseriti a mano: { A: [f1, f2, f3, f4], ... }
  useEffect(() => {
    if (cfg && !v) setV({
      rsLast: cfg.rs?.lastMd || 30,
      refMd: cfg.ist?.refMd || 15, groupMds: cfg.ist?.groupMds || istGroupMds(cfg.ist || {}).join(', '), qfMd: cfg.ist?.qfMd || 25, sfMd: cfg.ist?.sfMd || 27, fMd: cfg.ist?.fMd || 29,
      md1: cfg.playin?.md1 || 31, md2: cfg.playin?.md2 || 32,
      poBest: cfg.playoff?.bestOf || 3, poQf: cfg.playoff?.qfMds || '33, 34, 35', poSf: cfg.playoff?.sfMds || '36, 37, 38', poF: cfg.playoff?.fMds || '39, 40, 41',
      plBest: cfg.playout?.bestOf || 3, plQf: cfg.playout?.qfMds || '33, 34, 35', plSf: cfg.playout?.sfMds || '36, 37, 38', plF: cfg.playout?.fMds || '39, 40, 41',
    });
  }, [cfg, v]);
  if (!cfg || !v) return <Spinner />;
  const current = meta?.currentMatchday || 1;
  const save = (extra = {}) => setDoc(doc(db, 'league', 'tournaments'), {
    ...cfg,
    rs: { lastMd: +v.rsLast },
    ist: { ...(cfg.ist || {}), refMd: +v.refMd, groupMds: v.groupMds, startMd: parseMds(v.groupMds)[0] || 17, qfMd: +v.qfMd, sfMd: +v.sfMd, fMd: +v.fMd, ...(extra.ist || {}) },
    playin: { md1: +v.md1, md2: +v.md2 },
    playoff: { bestOf: +v.poBest, qfMds: v.poQf, sfMds: v.poSf, fMds: v.poF },
    playout: { bestOf: +v.plBest, qfMds: v.plQf, sfMds: v.plSf, fMds: v.plF },
    updatedAt: new Date(),
  }, { merge: false }).then(() => { ok(extra.msg || 'Tornei salvati'); return true; }, (e) => { fail(e); return false; });
  const draw = () => {
    // fasce dalla classifica a giornata di riferimento conclusa (non a giornata in corso)
    if (current <= +v.refMd) { fail(new Error(`Il sorteggio si fa a G${v.refMd} conclusa (ora G${current} in corso)`)); return; }
    const rows = standingsAt(matchdays, +v.refMd);
    if (rows.length < 16) { fail(new Error('Classifica incompleta: servono 16 squadre')); return; }
    // si salvano solo i gironi (le fasce si ricavano da lì): Firestore non accetta array dentro array
    save({ ist: { pots: null, groups: istDraw(istPots(rows)), drawnAt: new Date().toISOString(), drawnFromMd: +v.refMd }, msg: 'Sorteggio effettuato' });
  };
  // gironi a mano (sorteggio fatto fuori dall'app): squadra i del girone = squadra della fascia i+1
  const teams = standingsAt(matchdays, Math.max(1, Math.min(+v.refMd, current - 1))).map((r) => r.team);
  const editGroups = () => setManual(cfg.ist?.groups ? Object.fromEntries(GROUPS.map((g) => [g, [...(cfg.ist.groups[g] || ['', '', '', ''])]])) : Object.fromEntries(GROUPS.map((g) => [g, ['', '', '', '']])));
  const picked = manual ? GROUPS.flatMap((g) => manual[g]).filter(Boolean) : [];
  const dupes = new Set(picked.filter((t, i) => picked.indexOf(t) !== i));
  const saveManual = () => {
    if (picked.length < 16) { fail(new Error(`Mancano ${16 - picked.length} squadre`)); return; }
    if (dupes.size) { fail(new Error(`Squadra ripetuta: ${[...dupes].join(', ')}`)); return; }
    save({ ist: { pots: null, groups: manual, drawnAt: new Date().toISOString(), drawnFromMd: +v.refMd, manual: true }, msg: 'Gironi salvati' }).then((done) => done && setManual(null));
  };
  const resetDraw = () => { setArmed(false); save({ ist: { pots: null, groups: null }, msg: 'Sorteggio annullato' }); };
  const N = (k, label) => <div className="field"><label htmlFor={`t-${k}`}>{label}</label><input id={`t-${k}`} type="number" value={v[k]} onChange={(e) => setV({ ...v, [k]: e.target.value })} /></div>;
  const L = (k, label) => <div className="field"><label htmlFor={`t-${k}`}>{label}</label><input id={`t-${k}`} value={v[k]} onChange={(e) => setV({ ...v, [k]: e.target.value })} placeholder="33, 34, 35" /></div>;
  const B = (k, label) => <div className="field"><label htmlFor={`t-${k}`}>{label}</label><select id={`t-${k}`} value={v[k]} onChange={(e) => setV({ ...v, [k]: +e.target.value })}><option value={3}>Al meglio di 3</option><option value={5}>Al meglio di 5</option></select></div>;
  return (
    <div className="grid">
      <p className="small muted" style={{ margin: 0 }}>Le partite di torneo confrontano i punti Dunkest delle due squadre nella giornata indicata (numero di giornata Dunkest; ora siamo alla G{current}). Playoff/Playout: +15 alla squadra in casa.</p>
      <div className="grid admin-grid">
        <div className="card pad">
          <h3>Regular Season</h3>
          {N('rsLast', 'Ultima giornata di Regular Season')}
        </div>
        <div className="card pad">
          <h3>In-Season Tournament</h3>
          <div className="grid" style={{ gridTemplateColumns: '1fr 1fr', gap: '0 12px' }}>
            {N('refMd', 'Fasce dalla classifica dopo la G')}{L('groupMds', 'Giornate dei gironi (6, separate da virgola)')}
            {N('qfMd', 'Quarti (giornata)')}{N('sfMd', 'Semifinali (giornata)')}{N('fMd', 'Finale (giornata)')}
          </div>
          {cfg.ist?.groups ? (
            <p className="small">{cfg.ist.manual ? "Gironi inseriti a mano" : "Sorteggio fatto"} il {String(cfg.ist.drawnAt || '').slice(0, 10)} (fasce dalla G{cfg.ist.drawnFromMd}). {armed
              ? <><button className="btn sm red" onClick={resetDraw}>Conferma: annulla il sorteggio</button> <button className="btn sm ghost" onClick={() => setArmed(false)}>No</button></>
              : <button className="btn sm ghost danger" onClick={() => setArmed(true)}>Annulla sorteggio</button>}</p>
          ) : <button className="btn sm" onClick={draw}>Calcola fasce e sorteggia i gironi</button>}
          {!manual && <p className="small" style={{ margin: '4px 0 0' }}><button className="btn sm ghost" onClick={editGroups}>{cfg.ist?.groups ? 'Modifica i gironi a mano' : 'Inserisci i gironi a mano'}</button></p>}
          {manual && (
            <div className="grid" style={{ marginTop: 8 }}>
              <p className="small muted" style={{ margin: 0 }}>Per ogni girone scegli la squadra di ciascuna fascia (es. 1a = fascia 1 del girone A). Le 6 giornate si ricalcolano da qui.</p>
              <div className="grid" style={{ gridTemplateColumns: '1fr 1fr', gap: '0 12px' }}>
                {GROUPS.map((g) => (
                  <div key={g}><h4 style={{ margin: '8px 0 4px' }}>Girone {g}</h4>
                    {[0, 1, 2, 3].map((p) => (
                      <div className="field" key={p}><label htmlFor={`ist-${g}-${p}`}>Fascia {p + 1} ({p + 1}{g.toLowerCase()})</label>
                        <select id={`ist-${g}-${p}`} value={manual[g][p]} style={dupes.has(manual[g][p]) ? { borderColor: 'var(--red, #d33)' } : undefined}
                          onChange={(e) => setManual({ ...manual, [g]: manual[g].map((x, i) => (i === p ? e.target.value : x)) })}>
                          <option value="">—</option>
                          {teams.map((t) => <option key={t} value={t}>{t}{picked.includes(t) && manual[g][p] !== t ? ' (già scelta)' : ''}</option>)}
                        </select></div>
                    ))}
                  </div>
                ))}
              </div>
              <div className="row"><button className="btn sm" onClick={saveManual}>Salva gironi</button><button className="btn sm ghost" onClick={() => setManual(null)}>Annulla</button></div>
            </div>
          )}
        </div>
        <div className="card pad">
          <h3>Play-In</h3>
          <div className="grid" style={{ gridTemplateColumns: '1fr 1fr', gap: '0 12px' }}>{N('md1', 'Giornata 1 (7-8 e 9-10)')}{N('md2', 'Giornata 2 (spareggio)')}</div>
        </div>
        <div className="card pad">
          <h3>Playoff</h3>
          {B('poBest', 'Lunghezza serie')}{L('poQf', 'Quarti: giornate (gara 1, 2, 3…)')}{L('poSf', 'Semifinali: giornate')}{L('poF', 'Finale: giornate')}
        </div>
        <div className="card pad">
          <h3>Playout</h3>
          {B('plBest', 'Lunghezza serie')}{L('plQf', 'Primo turno: giornate')}{L('plSf', 'Semifinali: giornate')}{L('plF', 'Finale: giornate')}
        </div>
      </div>
      <div className="row"><button className="btn" onClick={() => save()}>Salva configurazione tornei</button><button className="btn ghost" onClick={() => setPreview((x) => !x)}>{preview ? 'Nascondi anteprima' : 'Anteprima tornei'}</button></div>
      {preview && <Tournaments />}
    </div>
  );
}
