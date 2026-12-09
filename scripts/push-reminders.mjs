// Promemoria formazione via notifica push (Firebase Cloud Messaging, gratuito).
// A ogni sync: se il prossimo blocco formazioni inizia entro 3 ore, chi non ha salvato la formazione per quella
// giornata riceve una notifica (una sola volta per giornata e franchigia). I dispositivi si registrano dall'app
// (Altro → Promemoria formazione) in pushTokens/{token} = { uid, franchiseId }.
import { commit, getDocData, listDocs, PROJECT } from './firestore.mjs';

const AHEAD = 3 * 3600e3;
const SITE = 'https://milano-city-championship.web.app';

const roundsOf = (s) => (s?.rounds || []).map((r) => ({ md: s.number, first: Math.min(...(r.matches || []).filter((m) => m.startedAt).map((m) => new Date(m.startedAt).getTime())) }))
  .filter((r) => Number.isFinite(r.first));

export async function sendReminders(live, accessToken) {
  const now = Date.now();
  const next = [...roundsOf(live.schedule), ...roundsOf(live.next)].filter((r) => r.first > now).sort((a, b) => a.first - b.first)[0];
  if (!next || next.first - now > AHEAD) return 'nessun blocco entro 3 ore';
  const tokens = await listDocs('pushTokens');
  if (!tokens.length) return 'nessun dispositivo registrato';
  const sentDoc = (await getDocData('league/reminders')) || {};
  const sent = { ...(sentDoc.sent || {}) };
  const byFid = {};
  for (const t of tokens) if (t.franchiseId) (byFid[t.franchiseId] ||= []).push(t.id);
  const mins = Math.round((next.first - now) / 60e3);
  const when = mins >= 90 ? `tra circa ${Math.round(mins / 60)} ore` : `tra ${mins} minuti`;
  const stale = [];
  let n = 0;
  for (const [fid, list] of Object.entries(byFid)) {
    const key = `${next.md}_${fid}`;
    if (sent[key]) continue;
    const lu = await getDocData(`lineups/${fid}`).catch(() => null);
    if (lu?.matchday === next.md) { sent[key] = now; continue; } // già salvata per questa giornata
    for (const token of list) {
      const res = await fetch(`https://fcm.googleapis.com/v1/projects/${PROJECT}/messages:send`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${accessToken}`, 'Content-Type': 'application/json', 'x-goog-user-project': PROJECT },
        body: JSON.stringify({ message: { token, webpush: {
          notification: { title: `Formazione G${next.md} da salvare`, body: `Il turno inizia ${when}: apri l'app e premi Salva.`, icon: `${SITE}/icons/icon-192.png`, badge: `${SITE}/icons/icon-192.png`, tag: `lineup-${next.md}` },
          fcm_options: { link: `${SITE}/app/formazione` },
        } } }),
      });
      if (res.ok) { n++; continue; }
      const body = await res.text();
      // si rimuove il dispositivo solo se FCM dice che il token non esiste più (app disinstallata / token scaduto),
      // non per un errore del messaggio (400 INVALID_ARGUMENT), che toglierebbe tutti i dispositivi
      if (res.status === 404 || /UNREGISTERED/.test(body)) stale.push(token);
      else console.warn(`::warning::Push non inviata (${res.status}): ${body.slice(0, 200)}`);
    }
    sent[key] = now;
  }
  // si tengono solo le chiavi degli ultimi 30 giorni
  for (const [k, t] of Object.entries(sent)) if (now - t > 30 * 864e5) delete sent[k];
  await commit([{ path: 'league/reminders', data: { sent, updatedAt: new Date() } }]);
  if (stale.length) await Promise.all(stale.map((t) => fetch(`https://firestore.googleapis.com/v1/projects/${PROJECT}/databases/(default)/documents/pushTokens/${encodeURIComponent(t)}`, { method: 'DELETE', headers: { Authorization: `Bearer ${accessToken}`, 'x-goog-user-project': PROJECT } }).catch(() => {})));
  return `${n} promemoria inviati per G${next.md}${stale.length ? `, ${stale.length} dispositivi non più validi rimossi` : ''}`;
}
