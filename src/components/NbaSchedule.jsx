// Calendario NBA della lega diviso in giornate e turni (come Dunkest): quali partite NBA contano per ogni
// giornata, con l'orario italiano di inizio e in evidenza la prima palla a due di ogni turno.
// Letto dall'API pubblica Dunkest (fantaking) direttamente nel browser.
import { useEffect, useState } from 'react';
import { API, get, mapSchedule } from '../lib/dunkestLive';
import { fmtDay, fmtTime } from '../lib/timing';
import { Spinner } from './ui';

const cache = {};

export default function NbaSchedule({ current, myTeams = [] }) {
  const [cfg, setCfg] = useState(null);
  const [err, setErr] = useState(false);
  const [num, setNum] = useState(null);
  const [md, setMd] = useState(null);
  useEffect(() => { get(`${API}/leagues/1/config`).then(setCfg).catch(() => setErr(true)); }, []);
  const target = num ?? current ?? cfg?.current_matchday?.number;
  const entry = cfg?.matchdays?.find((m) => m.number === target);
  useEffect(() => {
    if (!cfg || !entry) return;
    const key = `${cfg.current_schedule_id}/${entry.id}`;
    if (cache[key]) { setMd(cache[key]); return; }
    setMd(null);
    get(`${API}/schedules/${cfg.current_schedule_id}/matchdays/${entry.id}`).then((d) => { cache[key] = mapSchedule(d); setMd(cache[key]); }).catch(() => setErr(true));
  }, [cfg, entry?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  if (err) return <p className="small muted">Calendario NBA non raggiungibile in questo momento.</p>;
  if (!cfg) return <Spinner />;
  const list = cfg.matchdays || [];
  const idx = list.findIndex((m) => m.number === target);
  const starts = (r) => r.matches.map((m) => m.startedAt).filter(Boolean).sort();
  const first = md ? md.rounds.flatMap(starts).sort()[0] : null;
  const mine = (m) => myTeams.includes(m.home) || myTeams.includes(m.away);
  return (
    <div className="grid" style={{ gap: 10 }}>
      <div className="row between" style={{ flexWrap: 'wrap', gap: 8 }}>
        <h3>Calendario NBA per giornata</h3>
        <div className="row" style={{ gap: 6 }}>
          <button className="btn sm ghost" disabled={idx <= 0} onClick={() => setNum(list[idx - 1].number)} aria-label="Giornata precedente">‹</button>
          <select aria-label="Giornata" value={target ?? ''} onChange={(e) => setNum(+e.target.value)} style={{ width: 'auto' }}>
            {list.map((m) => <option key={m.id} value={m.number}>Giornata {m.number}{m.number === cfg.current_matchday?.number ? ' (in corso)' : ''}</option>)}
          </select>
          <button className="btn sm ghost" disabled={idx < 0 || idx >= list.length - 1} onClick={() => setNum(list[idx + 1].number)} aria-label="Giornata successiva">›</button>
        </div>
      </div>
      {!md ? <Spinner /> : (
        <>
          {first && <div className="lu-status ok" style={{ boxShadow: 'none' }}><div><b>Prima palla a due G{md.number}: {fmtDay(first)} alle {fmtTime(first)}</b><span>{md.rounds.length} turni · {md.rounds.reduce((n, r) => n + r.matches.length, 0)} partite NBA · orari italiani</span></div></div>}
          <div className="grid" style={{ gap: 10, gridTemplateColumns: 'repeat(auto-fit, minmax(260px, 1fr))' }}>
            {md.rounds.map((r) => {
              const st = starts(r);
              return (
                <div key={r.id} className="card" style={{ overflow: 'hidden' }}>
                  <div className="row between pad" style={{ padding: '10px 14px', background: 'var(--surface-2)' }}>
                    <b>Turno {r.number}</b>
                    <span className="small">{st[0] ? <>{fmtDay(st[0])} · inizio <b>{fmtTime(st[0])}</b></> : ''}</span>
                  </div>
                  <table><tbody>
                    {r.matches.slice().sort((a, b) => String(a.startedAt).localeCompare(String(b.startedAt))).map((m) => (
                      <tr key={m.id} style={mine(m) ? { background: 'rgba(242,169,0,.12)' } : undefined}>
                        <td className="small muted" style={{ width: 54 }}>{m.startedAt ? fmtTime(m.startedAt) : ''}</td>
                        <td style={{ fontWeight: 600 }}>{m.away} <span className="muted">@</span> {m.home}</td>
                        <td className="num small" style={{ textAlign: 'right' }}>{m.status === 'played' ? `${m.as}-${m.hs}` : ''}</td>
                      </tr>
                    ))}
                  </tbody></table>
                </div>
              );
            })}
          </div>
          <p className="small muted" style={{ margin: 0 }}>In giallo le partite delle squadre NBA dei tuoi giocatori.</p>
        </>
      )}
    </div>
  );
}
