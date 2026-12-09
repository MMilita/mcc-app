/**
 * Avvio affidabile del sync Dunkest (Google Apps Script, gratuito).
 * Il cron di GitHub Actions su repo pubblici salta esecuzioni anche per ore: questo script, con un trigger
 * a tempo ogni 10 minuti, chiede a GitHub di avviare il workflow "Sync Dunkest" (mode=auto).
 * Il cron di GitHub resta attivo come riserva.
 *
 * Installazione (una volta sola, con l'account Google della lega):
 *  1. GitHub → Settings → Developer settings → Fine-grained tokens → Generate new token
 *     Repository access: solo MMilita/mcc-app · Permissions → Actions: Read and write · scadenza 1 anno.
 *  2. https://script.google.com → Nuovo progetto → incolla questo file.
 *  3. Impostazioni progetto (ingranaggio) → Proprietà script → aggiungi GITHUB_TOKEN = <token del punto 1>.
 *  4. Seleziona la funzione "installa" ed esegui (autorizza l'accesso quando richiesto).
 * Fatto: "Trigger" (sveglia a sinistra) mostra "avviaSync" ogni 10 minuti.
 */
const REPO = 'MMilita/mcc-app';
const WORKFLOW = 'sync.yml';

function avviaSync() {
  const token = PropertiesService.getScriptProperties().getProperty('GITHUB_TOKEN');
  if (!token) throw new Error('Manca la proprietà GITHUB_TOKEN');
  const headers = { Authorization: 'Bearer ' + token, Accept: 'application/vnd.github+json', 'X-GitHub-Api-Version': '2022-11-28' };
  // se un sync è già in corso o in coda non se ne accoda un altro
  const runs = JSON.parse(UrlFetchApp.fetch('https://api.github.com/repos/' + REPO + '/actions/workflows/' + WORKFLOW + '/runs?per_page=5', { headers: headers }).getContentText());
  const busy = (runs.workflow_runs || []).some(function (r) { return r.status === 'queued' || r.status === 'in_progress'; });
  if (busy) return;
  for (let i = 1; i <= 3; i++) {
    const res = UrlFetchApp.fetch('https://api.github.com/repos/' + REPO + '/actions/workflows/' + WORKFLOW + '/dispatches', {
      method: 'post', headers: headers, contentType: 'application/json', muteHttpExceptions: true,
      payload: JSON.stringify({ ref: 'main', inputs: { mode: 'auto' } }),
    });
    if (res.getResponseCode() === 204) return;
    if (res.getResponseCode() === 401 || res.getResponseCode() === 403 || res.getResponseCode() === 404) {
      throw new Error('GitHub ha rifiutato il token (' + res.getResponseCode() + '): rinnovalo e aggiorna GITHUB_TOKEN');
    }
    Utilities.sleep(5000 * i);
  }
  throw new Error('GitHub non risponde: riprovo al prossimo giro');
}

function installa() {
  ScriptApp.getProjectTriggers().forEach(function (t) { ScriptApp.deleteTrigger(t); });
  ScriptApp.newTrigger('avviaSync').timeBased().everyMinutes(10).create();
  avviaSync();
}
