import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { doc, onSnapshot } from 'firebase/firestore';
import { db } from '../firebase';
import { useData, fmt } from '../lib/data';
import { capSummary, capHistory, shortSeason, CAP, APRON, salaryOf, keyOf, contractKind, CONTRACT_KINDS } from '../lib/cap';
import { ContractLegend, FranchiseLogo, RoleTag } from '../components/ui';
import TeamMatches from '../components/TeamMatches';
import UpdatesToast from '../components/UpdatesToast';
import { countdown, fmtDay, fmtTime, lockInfo, matchdayState } from '../lib/timing';

// ultime due stagioni chiuse: cap finale e luxury tax (serve a sapere se un terzo anno di tax è vietato)
export function CapHistoryRow({ franchise, c }) {
  const hist = capHistory(franchise, 2);
  if (hist.every((h) => h.total == null && h.tax == null)) return null;
  return (
    <div style={{ marginTop: 10 }}>
      <div className="row" style={{ gap: 6, flexWrap: 'wrap' }}>
        <span className="small muted">Stagioni precedenti:</span>
        {hist.map((h) => (
          <span key={h.season} className={`pill ${h.lt ? 'bad' : h.lt === false ? 'ok' : ''}`} title={h.tax != null ? `Luxury tax pagata: ${fmt(h.tax, 1)} €` : undefined}>
            {shortSeason(h.season)} · {h.total != null ? fmt(h.total) : '–'} · {h.lt ? `Luxury Tax${h.tax ? ` ${fmt(h.tax, 1)} €` : ''}` : h.lt === false ? 'sotto il cap' : 'n.d.'}
          </span>
        ))}
      </div>
      {c.secondYear && !c.thirdYearRisk && <p className="small" style={{ margin: '6px 0 0' }}>Sopra il cap la scorsa stagione: se sfori anche quest'anno la luxury tax è di 2 € per milione e la prossima stagione non potrai sforare (art. 3.1).</p>}
    </div>
  );
}

export function CapCard({ franchise }) {
  const c = capSummary(franchise);
  const pct = Math.min(100, (c.total / APRON) * 100);
  const label = { ok: ['Sotto il cap', 'ok'], tax: ['Luxury Tax', 'warn'], apron: ['Oltre l\'Apron', 'bad'], floor: ['Sotto il Salary Floor', 'warn'] }[c.status];
  return (
    <div className="card pad">
      <div className="row between"><h3>Salary cap 26/27</h3><span className={`pill ${label[1]}`}>{label[0]}</span></div>
      <div className="row between" style={{ marginTop: 12 }}>
        <div><div className="display num" style={{ fontSize: 28 }}>{fmt(c.total)}</div><div className="small muted">su {CAP} di cap · apron {APRON}</div></div>
        <div style={{ textAlign: 'right' }}>
          <div className="num" style={{ fontWeight: 800, color: c.space >= 0 ? 'var(--mint)' : 'var(--cross)' }}>{c.space >= 0 ? '+' : ''}{fmt(c.space)}</div>
          <div className="small muted">spazio sotto i 120</div>
        </div>
      </div>
      <div className="capbar" style={{ marginTop: 10 }}><span className={c.status} style={{ width: `${pct}%` }} /></div>
      <div className="row between small muted" style={{ marginTop: 8 }}>
        <span>Contratti attivi {fmt(c.activeTotal)}</span><span>Tagliati {fmt(c.cutTotal)}</span><span>{c.players} giocatori</span>
      </div>
      <CapHistoryRow franchise={franchise} c={c} />
      {c.thirdYearRisk && <p className="small" style={{ marginBottom: 0, color: 'var(--cross)', fontWeight: 600 }}>Attenzione: sopra il cap nelle due stagioni precedenti. Un terzo anno consecutivo non è consentito: a fine Regular Season verrebbero annullati i contratti più costosi fino a rientrare (art. 3.1).</p>}
      {c.draftFloor != null && <p className="small" style={{ marginBottom: 0 }}>Sforato al FantaDraft: a fine stagione conta almeno <b>{fmt(c.draftFloor)}</b> (art. 3.1), anche se adesso sei a {fmt(c.total)}. Luxury tax calcolata su {fmt(c.counted)}.</p>}
      {c.over > 0 && <p className="small" style={{ marginBottom: 0 }}>Oltre il cap di <b>{fmt(c.over)}</b> · luxury tax stimata <b>{fmt(c.taxEuro, 2)} €</b> ({c.taxRate} € per milione{c.secondYear ? ', secondo anno consecutivo' : ''}). {c.draftFloor == null ? 'Si recupera con i tagli entro la Trade Deadline (il cap si misura a fine Regular Season).' : ''}</p>}
    </div>
  );
}

// Stato della mia formazione: salvata per la giornata? quando si blocca? (promemoria in Home)
function useSavedLineup(fid, e2e) {
  const [saved, setSaved] = useState(undefined);
  const [pending, setPending] = useState(false);
  useEffect(() => {
    if (!fid) return undefined;
    if (e2e) { try { setSaved(JSON.parse(localStorage.getItem(`mcc-e2e-lineup-${fid}`) || 'null')); } catch { setSaved(null); } return undefined; }
    return onSnapshot(doc(db, 'lineups', fid), { includeMetadataChanges: true }, (s) => { setSaved(s.exists() ? s.data() : null); setPending(s.metadata.hasPendingWrites); }, () => setSaved(null));
  }, [fid, e2e]);
  return [saved, pending];
}
function useTick(ms = 30000) { const [n, setN] = useState(Date.now()); useEffect(() => { const t = setInterval(() => setN(Date.now()), ms); return () => clearInterval(t); }, [ms]); return n; }

function LineupStatus({ f }) {
  const { live, lock, e2e } = useData();
  const [saved, pending] = useSavedLineup(f.id, e2e);
  const now = useTick();
  const li = lockInfo(lock, now);
  const md = matchdayState(live?.schedule, now);
  // a giornata conclusa la formazione si prepara per la prossima
  const target = md.ended && live?.next?.number ? live.next.number : live?.matchday?.number;
  const savedAt = saved?.updatedAt?.toDate ? saved.updatedAt.toDate() : null;
  const ok = saved && target != null && saved.matchday === target;
  const at = (t) => `${fmtDay(new Date(t).toISOString())} ${fmtTime(new Date(t).toISOString())}`;
  if (saved === undefined) return null;
  let tone = ok ? 'ok' : 'warn'; let title; let text;
  if (pending) { tone = 'bad'; title = 'Formazione in attesa di invio'; text = 'Salvata solo sul telefono: arriverà al server appena torni online. Apri l\'app con la rete attiva.'; }
  else if (li?.locked) { tone = ok ? 'ok' : 'bad'; title = 'Turno in corso: formazione bloccata'; text = `Si riapre entro ${at(li.until)}.${ok ? ' La tua formazione è salvata.' : ''}`; }
  else if (ok) { title = `Formazione G${target} salvata ✓`; text = `${savedAt ? `Ultimo salvataggio ${at(savedAt.getTime())}. ` : ''}${li?.next ? `Puoi cambiarla fino a ${at(li.next)} (tra ${countdown(li.next, now)}).` : ''}`; }
  else { title = `Formazione G${target ?? ''} da salvare`; text = li?.next ? `Si blocca ${at(li.next)}, tra ${countdown(li.next, now)}.` : 'Apri la formazione e premi Salva.'; }
  return (
    <Link to="/app/formazione" className={`lu-status ${tone}`}>
      <div><b>{title}</b><span>{text}</span></div>
      <span className="lu-go" aria-hidden="true">›</span>
    </Link>
  );
}

export default function Home() {
  const { profile, franchiseById, standings, config, playerByKey, user, live } = useData();
  const f = franchiseById[profile?.franchiseId];
  if (!f) {
    return (
      <div className="grid"><UpdatesToast /><div className="card pad">
        <h2>Ciao {user?.displayName?.split(' ')[0] || ''} 👋</h2>
        <p>Il tuo account non è ancora collegato a una franchigia. Il Commissioner lo assegnerà dalla dashboard: nel frattempo puoi consultare lega, rose e giocatori.</p>
        <div className="row"><Link className="btn" to="/app/lega">Vai alla lega</Link><Link className="btn ghost" to="/app/giocatori">Giocatori</Link></div>
      </div></div>
    );
  }
  const idx = (standings?.rows || []).findIndex((r) => r.team === f.name);
  const row = standings?.rows?.[idx];
  const match = (standings?.liveMatchday || []).find((m) => m.home === f.name || m.away === f.name);
  const roster = (f.roster || []).filter((p) => salaryOf(p) > 0);
  const md = matchdayState(live?.schedule);
  return (
    <div className="grid">
      <LineupStatus f={f} />
      <UpdatesToast />
      <section className="team-hero">
        <div className="row" style={{ gap: 14 }}><FranchiseLogo f={f} size={56} /><div style={{ minWidth: 0 }}><h2>{f.name}</h2><span className="small" style={{ opacity: 0.8 }}>{f.arena?.split('(')[0]}</span></div></div>
        <div className="kpis">
          <div className="kpi"><small>Posizione</small><b>{idx >= 0 ? idx + 1 : '–'}<span style={{ fontSize: 13, opacity: 0.7 }}>/16</span></b></div>
          <div className="kpi"><small>Record</small><b>{row ? `${row.w}-${row.l}` : '–'}</b></div>
          <div className="kpi"><small>FPT tot</small><b>{row ? fmt(row.fpt, 0) : '–'}</b></div>
        </div>
        <div className="status-bar"><span>G{live?.matchday?.number || config.matchday || '–'} · T {md.round || '–'}/{md.total || '–'}</span><span className={md.open ? 'badge-open' : 'badge-closed'}>{md.label.toUpperCase()}</span></div>
        <Link to="/app/formazione" className="btn" style={{ width: '100%', marginTop: 12 }}>Gestisci formazione</Link>
      </section>

      {match && (
        <div className="card pad">
          <div className="kicker">Giornata {standings.matchday}</div>
          <div className="row between" style={{ marginTop: 8 }}>
            <div><div style={{ fontWeight: 700 }}>{match.home}</div><div className="display num" style={{ fontSize: 22 }}>{fmt(match.hs, 2)}</div></div>
            <span className="muted">vs</span>
            <div style={{ textAlign: 'right' }}><div style={{ fontWeight: 700 }}>{match.away}</div><div className="display num" style={{ fontSize: 22 }}>{fmt(match.as, 2)}</div></div>
          </div>
        </div>
      )}

      <TeamMatches franchise={f} compact />

      <div className="shortcuts">
        <Link to="/app/lega?tab=giornata">Riepilogo giornata</Link>
        <Link to="/app/giocatori">Giocatori liberi</Link>
        <Link to="/app/regolamento">Regolamento</Link>
        <Link to="/app/storico">Storico</Link>
      </div>

      <CapCard franchise={f} />

      <div className="card">
        <div className="row between pad" style={{ paddingBottom: 6 }}><h3>Rosa e contratti</h3><Link className="small" to={`/app/franchigia/${f.id}`}>Dettaglio →</Link></div>
        <div className="table-wrap">
          <table>
            <thead><tr><th></th><th>Giocatore</th><th>Stip.</th><th>CR Dunkest</th><th>PDK</th></tr></thead>
            <tbody>
              {roster.map((p) => {
                const d = playerByKey[keyOf(p.name)];
                return (
                  <tr key={p.name}>
                    <td><RoleTag role={p.role} /></td>
                    <td><b>{p.name}</b> <span className="small muted">{d?.team || p.team}</span></td>
                    <td className="num"><span className={`ck ck-${contractKind(p)}`} title={CONTRACT_KINDS[contractKind(p)]}>{fmt(salaryOf(p))}</span></td>
                    <td className="num">{d ? fmt(d.cr) : '–'}</td>
                    <td className="num" style={{ fontWeight: 700 }}>{d ? fmt(d.pdk) : '–'}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        <div className="pad" style={{ paddingTop: 10 }}><ContractLegend /></div>
      </div>
    </div>
  );
}
