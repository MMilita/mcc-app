// Riepilogo di giornata, in due viste:
//  - Fanta: le sfide testa a testa della lega con migliori giocatori, capitani e i "premi" della giornata
//  - NBA: le partite NBA della giornata Dunkest in corso, turno per turno, con i migliori al fanta di ogni squadra
import { useEffect, useMemo, useState } from 'react';
import { useData, fmt } from '../lib/data';
import { keyOf } from '../lib/cap';
import { useH2H } from '../lib/h2h';
import { fmtDay, fmtTime, hasStarted } from '../lib/timing';
import { FranchiseLogo, Spinner } from './ui';
import MatchDetail from './MatchDetail';

// punti di un giocatore come li conta Dunkest: titolare 100%, panchina 50% (6° uomo 100%), tribuna 0, capitano ×1,5
function lineupPoints(side) {
  const out = [];
  const add = (list, w) => (list || []).forEach((p) => {
    if (p.pts == null) return;
    const ww = w === 'bench' ? (p.is_sixth_man ? 1 : 0.5) : w === 'reserve' ? 0 : 1;
    out.push({ name: p.last_name, full: `${p.first_name} ${p.last_name}`, raw: p.pts, pts: p.pts * ww * (p.is_captain ? p.captain_multiplier || 1.5 : 1), captain: !!p.is_captain, slot: w });
  });
  add(side?.players?.starters, 'starter'); add(side?.players?.bench, 'bench'); add(side?.players?.reserve, 'reserve');
  return out;
}

function FantaSummary() {
  const { franchiseByName, live } = useData();
  const { loading, matchdays, meta } = useH2H();
  // giornate con punti veri (una giornata appena iniziata ha tutti 0,00: niente premi, si mostra solo l'elenco)
  const withScores = matchdays.filter((m) => (m.matches || []).some((x) => (x.home_team?.pts || 0) > 0 || (x.away_team?.pts || 0) > 0));
  const current = meta?.currentMatchday || live?.matchday?.number;
  const [md, setMd] = useState(null);
  const [open, setOpen] = useState(null);
  useEffect(() => {
    if (loading || md != null || !withScores.length) return;
    setMd((withScores.find((m) => m.number === current) || withScores[withScores.length - 1]).number);
  }, [loading, md, withScores, current]);
  const cur = withScores.find((m) => m.number === md);
  const games = useMemo(() => (cur?.matches || []).map((m) => {
    const d = cur.details?.[String(m.id)];
    const H = m.home_team; const A = m.away_team;
    const hp = d ? lineupPoints(d.home_team) : []; const ap = d ? lineupPoints(d.away_team) : [];
    const best = (l) => l.slice().sort((a, b) => b.pts - a.pts)[0] || null;
    const cap = (l) => l.find((p) => p.captain) || null;
    return {
      id: m.id, detail: d, home: H.name, away: A.name, hs: H.pts, as: A.pts,
      win: m.winner_id === H.id ? 'h' : m.winner_id === A.id ? 'a' : null,
      hBest: best(hp), aBest: best(ap), hCap: cap(hp), aCap: cap(ap), all: [...hp.map((p) => ({ ...p, team: H.name })), ...ap.map((p) => ({ ...p, team: A.name }))],
    };
  }), [cur]);
  if (loading) return <Spinner />;
  if (!cur) return <p className="muted">Nessuna giornata con punteggi ancora disponibile.</p>;
  const scored = games.filter((g) => g.hs != null && g.as != null && (g.hs > 0 || g.as > 0));
  const teams = scored.flatMap((g) => [{ name: g.home, pts: g.hs }, { name: g.away, pts: g.as }]);
  const top = teams.slice().sort((a, b) => b.pts - a.pts)[0];
  const low = teams.slice().sort((a, b) => a.pts - b.pts)[0];
  const margin = (g) => Math.abs(g.hs - g.as);
  const decided = scored.filter((g) => g.win);
  const blow = decided.slice().sort((a, b) => margin(b) - margin(a))[0];
  const close = decided.slice().sort((a, b) => margin(a) - margin(b))[0];
  const all = games.flatMap((g) => g.all);
  const mvp = all.slice().sort((a, b) => b.raw - a.raw)[0];
  const bestCap = all.filter((p) => p.captain).sort((a, b) => b.pts - a.pts)[0];
  const idx = withScores.indexOf(cur);
  const f = franchiseByName;
  const live_ = cur.number === current;
  return (
    <div className="grid" style={{ gap: 12 }}>
      <div className="md-picker">
        <button className="btn sm ghost" disabled={idx <= 0} onClick={() => setMd(withScores[idx - 1].number)} aria-label="Giornata precedente">‹</button>
        <b style={{ flex: 1, textAlign: 'center' }}>Giornata {cur.number}{live_ ? ' · in corso' : ''}</b>
        <button className="btn sm ghost" disabled={idx >= withScores.length - 1} onClick={() => setMd(withScores[idx + 1].number)} aria-label="Giornata successiva">›</button>
      </div>
      {live_ && scored.length > 0 && <p className="small muted" style={{ margin: 0 }}>Giornata in corso: punteggi e premi parziali.</p>}
      {scored.length > 0 && (
        <div className="sum-awards">
          {top && <div><small>Miglior punteggio</small><b>{top.name}</b><span className="num">{fmt(top.pts, 2)}</span></div>}
          {low && <div><small>Punteggio più basso</small><b>{low.name}</b><span className="num">{fmt(low.pts, 2)}</span></div>}
          {blow && <div><small>Vittoria più larga</small><b>{blow.win === 'h' ? blow.home : blow.away}</b><span className="num">+{fmt(margin(blow), 2)}</span></div>}
          {close && <div><small>Sfida più tirata</small><b>{close.home} – {close.away}</b><span className="num">{fmt(margin(close), 2)} di scarto</span></div>}
          {mvp && <div><small>MVP della giornata</small><b>{mvp.full}</b><span className="num">{fmt(mvp.raw, 2)} · {mvp.team}</span></div>}
          {bestCap && <div><small>Miglior capitano</small><b>{bestCap.full}</b><span className="num">{fmt(bestCap.pts, 2)} · {bestCap.team}</span></div>}
        </div>
      )}
      <div className="grid" style={{ gap: 8 }}>
        {games.map((g) => (
          <button key={g.id} className="sum-game" disabled={!g.detail} onClick={() => g.detail && setOpen(g.detail)}>
            <div className="sg-row">
              <span className={`sg-t ${g.win === 'h' ? 'win' : ''}`}><FranchiseLogo f={f(g.home)} size={26} /><span>{g.home}</span></span>
              <b className={`num ${g.win === 'h' ? 'win' : ''}`}>{g.hs != null ? fmt(g.hs, 2) : '–'}</b>
            </div>
            <div className="sg-row">
              <span className={`sg-t ${g.win === 'a' ? 'win' : ''}`}><FranchiseLogo f={f(g.away)} size={26} /><span>{g.away}</span></span>
              <b className={`num ${g.win === 'a' ? 'win' : ''}`}>{g.as != null ? fmt(g.as, 2) : '–'}</b>
            </div>
            {(g.hBest || g.aBest) && (
              <div className="sg-notes">
                {g.hBest && <span>Top {g.home.split(' ').slice(-1)[0]}: <b>{g.hBest.name}</b> {fmt(g.hBest.pts, 1)}{g.hCap ? ` · C ${g.hCap.name} ${fmt(g.hCap.pts, 1)}` : ''}</span>}
                {g.aBest && <span>Top {g.away.split(' ').slice(-1)[0]}: <b>{g.aBest.name}</b> {fmt(g.aBest.pts, 1)}{g.aCap ? ` · C ${g.aCap.name} ${fmt(g.aCap.pts, 1)}` : ''}</span>}
              </div>
            )}
          </button>
        ))}
      </div>
      <p className="small muted">Punti Dunkest (capitano ×1,5, panchina 50%, 6° uomo 100%). Tocca una sfida per le formazioni complete.</p>
      {open && <MatchDetail detail={open} matchday={cur.number} onClose={() => setOpen(null)} />}
    </div>
  );
}

function NbaSummary() {
  const { live, players, owners, franchiseById } = useData();
  const sch = live?.schedule;
  const rounds = (sch?.rounds || []).filter((r) => r.matches?.length);
  const now = Date.now();
  const lastStarted = rounds.filter((r) => r.matches.some((m) => hasStarted(m, now))).pop();
  const [rd, setRd] = useState(null);
  const cur = rounds.find((r) => r.number === rd) || lastStarted || rounds[0];
  const byId = useMemo(() => Object.fromEntries(players.map((p) => [String(p.id), p])), [players]);
  if (!sch) return <p className="muted">Calendario NBA non ancora disponibile.</p>;
  const tops = live?.tops?.[`r${cur?.number}`] || {};
  const owner = (id) => { const p = byId[id]; const fid = p ? owners[keyOf(p.name)] : null; return fid ? franchiseById[fid] : null; };
  const teamTops = (team) => (tops[team] || []).slice(0, 3).map((s) => {
    const [id, last, pdk, min, pts, reb, ast] = s.split('|');
    return { id, last, pdk: +pdk, min: +min, pts: +pts, reb: +reb, ast: +ast, owner: owner(id) };
  });
  // migliori della giornata tra i giocatori a contratto MCC
  const mcc = Object.values(live?.tops || {}).flatMap((t) => Object.values(t).flat()).map((s) => s.split('|'))
    .map(([id, last, pdk]) => ({ id, last, pdk: +pdk, owner: owner(id) })).filter((x) => x.owner).sort((a, b) => b.pdk - a.pdk).slice(0, 5);
  return (
    <div className="grid" style={{ gap: 12 }}>
      <div className="row between" style={{ flexWrap: 'wrap', gap: 8 }}>
        <b>Giornata NBA {sch.number}</b>
        <div className="tabs">{rounds.map((r) => <button key={r.number} className={`tab ${cur?.number === r.number ? 'on' : ''}`} onClick={() => setRd(r.number)}>Turno {r.number}</button>)}</div>
      </div>
      {mcc.length > 0 && (
        <div className="card pad">
          <div className="kicker">Migliori a contratto MCC in questa giornata</div>
          <ol className="sum-mcc">{mcc.map((x) => <li key={x.id}><FranchiseLogo f={x.owner} size={20} /><b>{x.last}</b><span className="num">{fmt(x.pdk, 1)}</span><small className="muted">{x.owner.name}</small></li>)}</ol>
        </div>
      )}
      <div className="grid" style={{ gap: 8 }}>
        {(cur?.matches || []).map((m) => {
          const started = hasStarted(m, now);
          const done = m.status === 'played';
          return (
            <div key={m.id} className="nba-game card">
              <div className="ng-head">
                <span><b>{m.away}</b> <span className="muted">@</span> <b>{m.home}</b></span>
                <span className="num">{started ? <><b className={done && m.as > m.hs ? 'win' : ''}>{m.as ?? '–'}</b> – <b className={done && m.hs > m.as ? 'win' : ''}>{m.hs ?? '–'}</b>{done ? (m.ot ? ' · OT' : ' · finale') : <span className="pill bad" style={{ marginLeft: 6 }}>LIVE</span>}</> : <span className="muted small">{fmtDay(m.startedAt)} {fmtTime(m.startedAt)}</span>}</span>
              </div>
              {started && (
                <div className="ng-tops">
                  {[m.away, m.home].map((t) => (
                    <div key={t}>
                      <small className="muted">{t}</small>
                      {teamTops(t).map((p) => (
                        <div key={p.id} className="ng-p">
                          <span>{p.owner && <FranchiseLogo f={p.owner} size={16} />}<b>{p.last}</b></span>
                          <span className="num"><b>{fmt(p.pdk, 1)}</b> <small className="muted">{p.pts}p {p.reb}r {p.ast}a · {p.min}'</small></span>
                        </div>
                      ))}
                      {!teamTops(t).length && <small className="muted">punti in arrivo col prossimo aggiornamento</small>}
                    </div>
                  ))}
                </div>
              )}
            </div>
          );
        })}
      </div>
      <p className="small muted">FPT Dunkest per partita · il logo indica la franchigia MCC che ha il giocatore a contratto.</p>
    </div>
  );
}

export default function MatchdaySummary() {
  const [view, setView] = useState('fanta');
  return (
    <div className="grid" style={{ gap: 12 }}>
      <div className="seg" role="tablist" aria-label="Tipo di riepilogo">
        <button role="tab" aria-selected={view === 'fanta'} className={view === 'fanta' ? 'on' : ''} onClick={() => setView('fanta')}>Fanta MCC</button>
        <button role="tab" aria-selected={view === 'nba'} className={view === 'nba' ? 'on' : ''} onClick={() => setView('nba')}>NBA</button>
      </div>
      {view === 'fanta' ? <FantaSummary /> : <NbaSummary />}
    </div>
  );
}
