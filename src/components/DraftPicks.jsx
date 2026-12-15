// Scelte al Draft della franchigia (sotto la rosa, come nel file Excel): acquisite e cedute nelle trade
import { useState } from 'react';
import { useData } from '../lib/data';
import { SEASON_KEY } from '../lib/cap';
import { PICK_DIR, draftLabel, excelDir, roundLabel, usePicks } from '../lib/picks';
import { FranchiseLogo } from './ui';

export default function DraftPicks({ franchise: f }) {
  const { franchiseById } = useData();
  const picks = usePicks();
  const [showOld, setShowOld] = useState(false);
  if (picks === undefined) return null;
  // scelte tornate alla squadra d'origine dopo più passaggi non contano come scambiate
  const mine = picks.filter((p) => (p.owner === f.id || p.original === f.id) && p.owner !== p.original);
  const upcoming = mine.filter((p) => p.season > SEASON_KEY).sort((a, b) => a.season.localeCompare(b.season) || a.round - b.round);
  const used = mine.filter((p) => p.season <= SEASON_KEY);
  const excel = Object.entries(f.picksExcel || {}).sort(([a], [b]) => b.localeCompare(a));
  const name = (id) => franchiseById[id]?.name || id;
  const Row = ({ p }) => {
    const acquired = p.owner === f.id;
    const other = acquired ? p.original : p.owner;
    return (
      <tr className={`pk-row ${acquired ? 'acq' : 'ced'}`}>
        <td className="num">{draftLabel(p.season)}</td>
        <td>{roundLabel(p.round)}</td>
        <td><span className={`pill ${acquired ? 'ok' : 'bad'}`}>{acquired ? 'Acquisita' : 'Ceduta'}</span></td>
        <td><span className="tcell"><FranchiseLogo f={franchiseById[other]} size={20} /><span>{acquired ? `scelta di ${name(other)}` : `a ${name(other)}`}</span></span>
          {(p.date || p.note) && <div className="small muted">{[p.date, p.note].filter(Boolean).join(' · ')}</div>}</td>
      </tr>
    );
  };
  if (!mine.length && !excel.length) return (
    <div className="card pad"><h3>Scelte al Draft</h3><p className="small muted" style={{ margin: 0 }}>Nessuna scelta scambiata: la franchigia ha tutte le sue scelte dei prossimi Draft.</p></div>
  );
  return (
    <div className="card table-wrap">
      <div className="pad" style={{ paddingBottom: 0 }}><h3>Scelte al Draft</h3><p className="small muted" style={{ margin: '4px 0 0' }}>Scelte scambiate nelle trade: in verde le acquisite, in rosso le cedute. Le scelte non elencate restano alla franchigia.</p></div>
      {upcoming.length ? <table><tbody>{upcoming.map((p) => <Row key={p.id} p={p} />)}</tbody></table> : <p className="pad small muted" style={{ margin: 0 }}>Nessuna scelta scambiata per i prossimi Draft.</p>}
      {(used.length > 0 || excel.length > 0) && (
        <div className="pad" style={{ paddingTop: 6 }}>
          <button className="btn sm ghost" onClick={() => setShowOld(!showOld)}>{showOld ? 'Nascondi' : 'Mostra'} storico scelte</button>
          {showOld && (
            <>
              {used.length > 0 && <table style={{ marginTop: 8 }}><tbody>{used.map((p) => <Row key={p.id} p={p} />)}</tbody></table>}
              {excel.length > 0 && (
                <div style={{ marginTop: 8 }}>
                  <div className="small muted">Dal file Excel della lega (giro e squadra, come annotati nel foglio):</div>
                  {excel.map(([s, list]) => (
                    <div key={s} className="pk-excel"><b className="small">{s}</b>
                      {list.map((x, i) => { const d = excelDir(f, s, i); return <span key={i} className={`pk-chip ${d === 'a' ? 'acq' : d === 'c' ? 'ced' : ''}`} title={PICK_DIR[d] || 'Da indicare'}>{x}{d ? ` · ${PICK_DIR[d].toLowerCase()}` : ''}</span>; })}
                    </div>
                  ))}
                  <PickLegend />
                </div>
              )}
            </>
          )}
        </div>
      )}
    </div>
  );
}

export function PickLegend() {
  return (
    <div className="pk-legend small muted">
      <span><i className="pk-dot acq" /> acquisita</span><span><i className="pk-dot ced" /> ceduta</span><span><i className="pk-dot" /> da indicare</span>
    </div>
  );
}
