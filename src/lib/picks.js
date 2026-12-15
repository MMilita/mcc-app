// Scelte al FantaDraft scambiate nelle trade (Regolamento 4.3: al massimo le scelte dei tre Draft successivi).
// league/picks = { list: [{ id, season, round, original, owner, date, note }] }
//   season = stagione del Draft (es. '2027/2028' = FantaDraft di ottobre 2027), round = giro,
//   original = franchigia a cui spettava la scelta, owner = franchigia che la possiede ora.
import { useEffect, useState } from 'react';
import { doc, onSnapshot } from 'firebase/firestore';
import { db } from '../firebase';
import { SEASON_KEY } from './cap';

export function usePicks() {
  const [p, setP] = useState(undefined);
  useEffect(() => onSnapshot(doc(db, 'league', 'picks'), (s) => setP(s.data()?.list || []), () => setP([])), []);
  return p;
}

// Draft su cui si possono scambiare scelte: i tre successivi alla stagione in corso
export const DRAFT_SEASONS = [1, 2, 3].map((k) => { const y = +SEASON_KEY.slice(0, 4) + k; return `${y}/${y + 1}`; });
export const draftLabel = (s) => `Draft ${s.slice(0, 4)}`;
export const roundLabel = (r) => `${r}° giro`;

// Storico dal file Excel (franchise.picksExcel = { stagione: ['2 (RED)', …] }): il file non dice se la scelta è stata
// acquisita o ceduta, lo indica il Commissioner. franchise.picksExcelDir = { stagione: ['a' | 'c' | null, …] } (stesso ordine).
export const PICK_DIR = { a: 'Acquisita', c: 'Ceduta' };
export const excelDir = (f, season, i) => f?.picksExcelDir?.[season]?.[i] || null;
