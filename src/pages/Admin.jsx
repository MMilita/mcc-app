// Dashboard del Commissioner (/admin): una scheda per area, ognuna in src/pages/admin/
import { useEffect, useState } from 'react';
import { collection, onSnapshot } from 'firebase/firestore';
import { db } from '../firebase';
import { useData } from '../lib/data';
import TokenAlert from '../components/TokenAlert';
import MccEngine from '../components/MccEngine';
import Users from './admin/Users';
import Site from './admin/Site';
import Standings from './admin/Standings';
import Rosters from './admin/Rosters';
import Records from './admin/Records';
import RulesEditor from './admin/RulesEditor';
import TournamentsAdmin from './admin/TournamentsAdmin';
import HistoryAdmin from './admin/HistoryAdmin';
import FranchisesAdmin from './admin/FranchisesAdmin';
import PicksAdmin from './admin/PicksAdmin';

const TABS = [['users', 'Utenti'], ['site', 'Landing & giornata'], ['standings', 'Classifica'], ['rosters', 'Rose & contratti'], ['picks', 'Scelte draft'], ['franchises', 'Franchigie'], ['records', 'Albo & record'], ['rules', 'Regolamento'], ['tournaments', 'Tornei'], ['history', 'Storico'], ['lineups', 'Formazioni'], ['sync', 'Dati Dunkest'], ['mcc', 'Motore MCC']];

function useCol(name) {
  const [rows, setRows] = useState([]);
  useEffect(() => onSnapshot(collection(db, name), (s) => setRows(s.docs.map((d) => ({ id: d.id, ...d.data() }))), () => setRows([])), [name]);
  return rows;
}

// Salute del sync Dunkest: quando ha scritto l'ultima volta (league/lock viene riscritto a ogni sync)
function SyncHealth({ lock, playersMeta }) {
  const t = lock?.updatedAt?.toMillis ? lock.updatedAt.toMillis() : null;
  const p = playersMeta?.updatedAt?.toMillis ? playersMeta.updatedAt.toMillis() : null;
  if (!t) return null;
  const mins = Math.round((Date.now() - t) / 60e3);
  const tone = mins <= 30 ? 'ok' : mins <= 120 ? 'warn' : 'bad';
  const ago = (m) => (m < 60 ? `${m} min fa` : `${Math.floor(m / 60)} h ${m % 60} min fa`);
  return (
    <div className={`lu-status ${tone}`} style={{ boxShadow: 'none' }}>
      <div>
        <b>Sync Dunkest: ultimo aggiornamento {ago(mins)}</b>
        <span>Calendario, blocco formazioni e punti live{p ? ` · giocatori e crediti ${ago(Math.round((Date.now() - p) / 60e3))}` : ''}. {tone === 'ok' ? 'Tutto regolare.' : 'In ritardo: l\'app legge comunque calendario e turni direttamente da Dunkest e il blocco formazioni si chiude e riapre da solo agli orari previsti. Puoi avviarlo a mano da GitHub → Actions → Sync Dunkest → Run workflow.'}</span>
      </div>
    </div>
  );
}

export default function Admin() {
  const data = useData();
  const { franchises, franchiseById, config, standings, players, playersMeta, owners, live, h2hPublic, lock } = data;
  const [tab, setTab] = useState('users');
  const [msg, setMsg] = useState(null);
  const ok = (m = 'Salvato ✓') => { setMsg(typeof m === 'string' ? `${m} ✓` : 'Salvato ✓'); setTimeout(() => setMsg(null), 2500); };
  const fail = (e) => setMsg(`Errore: ${e.code || e.message}`);
  const users = useCol('users');
  const lineups = useCol('lineups');

  return (
    <div className="grid">
      <div className="row between" style={{ flexWrap: 'wrap' }}>
        <div><div className="kicker">Area riservata</div><h2>Dashboard Commissioner</h2></div>
        {msg && <span className="pill warn">{msg}</span>}
      </div>
      <TokenAlert />
      <SyncHealth lock={lock} playersMeta={playersMeta} />
      <div className="tabs">{TABS.map(([k, l]) => <button key={k} className={`tab ${tab === k ? 'on' : ''}`} onClick={() => setTab(k)}>{l}</button>)}</div>

      {tab === 'users' && <Users users={users} franchises={franchises} ok={ok} fail={fail} />}
      {tab === 'site' && <Site config={config} ok={ok} fail={fail} />}
      {tab === 'standings' && <Standings standings={data.manualStandings} dunkest={h2hPublic} source={data.standingsSource} franchises={franchises} ok={ok} fail={fail} />}
      {tab === 'picks' && <PicksAdmin ok={ok} fail={fail} />}
      {tab === 'franchises' && <FranchisesAdmin ok={ok} fail={fail} />}
      {tab === 'rules' && <RulesEditor ok={ok} fail={fail} />}
      {tab === 'tournaments' && <TournamentsAdmin ok={ok} fail={fail} />}
      {tab === 'history' && <HistoryAdmin ok={ok} fail={fail} />}
      {tab === 'records' && <Records records={data.records} ok={ok} fail={fail} />}
      {tab === 'rosters' && <Rosters franchises={franchises} franchiseById={franchiseById} players={players} playerByKey={data.playerByKey} owners={owners} ok={ok} fail={fail} />}
      {tab === 'lineups' && (
        <div className="card table-wrap">
          <table>
            <thead><tr><th>Franchigia</th><th>Giornata</th><th>Capitano</th><th>Ultimo salvataggio</th></tr></thead>
            <tbody>{franchises.map((f) => {
              const l = lineups.find((x) => x.id === f.id);
              const current = l && l.matchday === (live?.matchday?.number ?? config.matchday);
              return <tr key={f.id}><td><a href={`/app/formazione/${f.id}`}>{f.name}</a></td><td>{l ? <span className={`pill ${current ? 'ok' : 'warn'}`}>G{l.matchday ?? '?'}</span> : <span className="pill bad">Mai salvata</span>}</td><td>{l?.captain || '–'}</td><td className="small muted">{l?.updatedAt?.toDate?.().toLocaleString('it-IT')} {l?.updatedBy}</td></tr>;
            })}</tbody>
          </table>
        </div>
      )}
      {tab === 'mcc' && <MccEngine />}
      {tab === 'sync' && (
        <div className="card pad">
          <h3>Sincronizzazione Dunkest</h3>
          <p>Ultimo aggiornamento: <b>{playersMeta?.updatedAt?.toDate?.().toLocaleString('it-IT') || 'mai'}</b> · {playersMeta?.count || 0} giocatori.</p>
          <p className="small muted">Fonte: API pubblica statistiche Dunkest (crediti, PDK, medie). Aggiornamento automatico con GitHub Actions due volte al giorno (08:30 e 14:30 ora italiana), dopo i calcoli notturni di Dunkest. Costo: 0 (piano Firebase Spark + minuti GitHub Actions gratuiti).</p>
          <p className="small muted">Per forzare un aggiornamento: GitHub → repository mcc-app → Actions → "Sync Dunkest" → Run workflow.</p>
        </div>
      )}
    </div>
  );
}
