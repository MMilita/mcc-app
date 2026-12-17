import { useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { useData, fmt } from '../lib/data';
import { capSummary, capHistory, shortSeason, roleCounts, CAP, capDelta } from '../lib/cap';

// record di squadra: prima Regular Season, poi Playoff, poi Finals (altre sezioni in coda)
const REC_ORDER = ['Regular Season', 'Playoff', 'Finals'];
const recordSections = (tr = {}) => Object.entries(tr).sort(([a], [b]) => (REC_ORDER.indexOf(a) + 1 || 99) - (REC_ORDER.indexOf(b) + 1 || 99));
import { FranchiseLogo } from '../components/ui';
import { awardsTable } from '../lib/awards';
import LeagueCalendar from '../components/LeagueCalendar';
import Tournaments from '../components/Tournaments';
import MatchdaySummary from '../components/MatchdaySummary';

export default function League() {
  const { standings, franchises, allFranchises, franchiseById, records, myFranchiseId } = useData();
  const [params, setParams] = useSearchParams();
  // la scheda sta nell'indirizzo (es. /app/lega?tab=tornei dalla landing): tornando indietro si ritrova la stessa
  const [tab, setTabState] = useState(params.get('tab') || 'classifica');
  const setTab = (k) => { setTabState(k); setParams(k === 'classifica' ? {} : { tab: k }, { replace: true }); };
  const zone = (i) => (i < 6 ? 'z-po' : i < 10 ? 'z-pi' : 'z-out');
  const byName = Object.fromEntries(franchises.map((f) => [f.name, f]));
  return (
    <div className="grid">
      <h2>Lega</h2>
      <div className="tabs">
        {[['classifica', 'Classifica'], ['giornata', 'Riepilogo giornata'], ['calendario', 'Calendario'], ['tornei', 'Tornei'], ['cap', 'Salary cap'], ['premi', 'Premi'], ['record', 'Record']].map(([k, l]) => <button key={k} className={`tab ${tab === k ? 'on' : ''}`} onClick={(e) => { setTab(k); e.currentTarget.scrollIntoView({ behavior: 'smooth', inline: 'center', block: 'nearest' }); }}>{l}</button>)}
      </div>

      {tab === 'classifica' && (
        <div className="card table-wrap">
          <table className="standings">
            <thead><tr><th>#</th><th>Franchigia</th><th>W-L</th><th>FPT</th></tr></thead>
            <tbody>
              {(standings?.rows || []).map((r, i) => {
                const f = byName[r.team];
                return (
                  <tr key={r.team} className={`${zone(i)} ${f && f.id === myFranchiseId ? 'me' : ''}`}>
                    <td className="num muted">{i + 1}</td>
                    <td><span className="tcell"><FranchiseLogo f={f} size={30} /><span>{f ? <Link to={`/app/franchigia/${f.id}`} style={{ fontWeight: 700, textDecoration: 'none' }}>{r.team}</Link> : r.team}<small className="muted">{f?.gm}</small></span></span></td>
                    <td className="num">{r.w}-{r.l}</td>
                    <td className="num">{fmt(r.fpt, 2)}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
          <p className="small muted st-legend" style={{ padding: '4px 12px 12px', margin: 0 }}>Giornata {standings?.matchday} · <i className="z-po" />1ª-6ª Playoff · <i className="z-pi" />7ª-10ª Play-In · <i className="z-out" />11ª-16ª Playout</p>
        </div>
      )}

      {tab === 'giornata' && <MatchdaySummary />}
      {tab === 'calendario' && <LeagueCalendar />}
      {tab === 'tornei' && <Tournaments />}

      {tab === 'cap' && (
        <div className="card table-wrap">
          <table>
            <thead><tr><th>Franchigia</th><th>Totale 26/27</th><th title="− spazio libero sotto il cap · + oltre il cap">Vs cap</th><th className="hide-sm">Fine Draft</th><th>Tax €</th><th title="Luxury tax nelle due stagioni precedenti (art. 3.1: mai tre di fila)">LT prec.</th><th className="hide-sm">Rosa</th><th className="hide-sm">G/A/C</th></tr></thead>
            <tbody>
              {franchises.map((f) => {
                const c = capSummary(f); const rc = roleCounts((f.roster || []).filter((p) => p.salaries?.['2026/2027']));
                                return (
                  <tr key={f.id}>
                    <td><span className="tcell"><FranchiseLogo f={f} size={24} /><Link to={`/app/franchigia/${f.id}`} style={{ fontWeight: 600, textDecoration: 'none' }}>{f.name}</Link></span></td>
                    <td className="num">{fmt(c.total)}</td>
                    <td className="num" style={{ color: c.space >= 0 ? 'var(--mint)' : 'var(--cross)', fontWeight: 700 }}>{capDelta(c.space)}</td>
                    <td className="num hide-sm">{c.draftTotal != null ? fmt(c.draftTotal) : '–'}</td>
                    <td className="num" style={{ color: c.taxEuro ? 'var(--cross)' : undefined }}>{c.taxEuro ? fmt(c.taxEuro, 1) : '–'}</td>
                    <td className="small" style={{ whiteSpace: 'nowrap' }}>{capHistory(f, 2).map((h) => <span key={h.season} className={`pill ${h.lt ? 'bad' : h.lt === false ? 'ok' : ''}`} style={{ marginRight: 3 }} title={`${h.season}: ${h.total != null ? fmt(h.total) : 'n.d.'}${h.tax ? ` · ${fmt(h.tax, 1)} €` : ''}`}>{shortSeason(h.season)}{h.lt ? ' LT' : ''}</span>)}</td>
                    <td className="num hide-sm">{c.players}</td>
                    <td className="num small hide-sm">{rc.G || 0}/{rc.A || 0}/{rc.C || 0}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
          <p className="small muted" style={{ padding: '4px 12px 12px', margin: 0 }}>Cap {CAP} calcolato a fine Regular Season, mai sotto il totale di fine Draft se sforato (art. 3.1) · tagliati al 50% · Injury List al 10% · Luxury Tax 1 € per milione (2 € al 2° anno consecutivo).</p>
        </div>
      )}

      {tab === 'premi' && (
        <div className="card table-wrap">
          <table>
            <thead><tr><th>Anno</th><th>Premio</th><th>Giocatore</th><th>Franchigia</th></tr></thead>
            <tbody>{awardsTable(allFranchises).map((a, i) => <tr key={i}><td className="num">{a.year}</td><td><span className="pill">{a.award}</span></td><td>{a.player}</td><td>{a.team}</td></tr>)}</tbody>
          </table>
        </div>
      )}

      {tab === 'record' && (
        <div className="grid">
          {recordSections(records?.teamRecords).map(([k, rows]) => (
            <div key={k} className="card table-wrap">
              <div className="pad" style={{ paddingBottom: 0 }}><h3>{k}</h3></div>
              <table><tbody>{rows.map(([a, b]) => <tr key={a}><td className="small muted" style={{ width: '45%' }}>{a}</td><td style={{ fontWeight: 600 }}>{b}</td></tr>)}</tbody></table>
            </div>
          ))}
        </div>
      )}
      <div className="small muted">Franchigie: {franchises.length} · {Object.keys(franchiseById).length > 0 && 'dati dai fogli ufficiali della lega'}</div>
    </div>
  );
}
