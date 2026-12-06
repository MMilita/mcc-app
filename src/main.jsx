import React from 'react';
import ReactDOM from 'react-dom/client';
import { BrowserRouter } from 'react-router-dom';
import { DataProvider } from './lib/data';
import App from './App';
import { registerSW } from 'virtual:pwa-register';
import './styles.css';

try {
  const t = localStorage.getItem('mcc-theme');
  if (t === 'light' || t === 'dark') document.documentElement.setAttribute('data-theme', t);
} catch { /* storage non disponibile */ }

ReactDOM.createRoot(document.getElementById('root')).render(
  <React.StrictMode>
    <BrowserRouter>
      <DataProvider>
        <App />
      </DataProvider>
    </BrowserRouter>
  </React.StrictMode>,
);

const t0 = performance.now();
requestAnimationFrame(() => {
  const el = document.getElementById('splash');
  if (!el) return; // già mostrata in questa sessione
  const wait = Math.max(0, 700 - (performance.now() - t0));
  setTimeout(() => { el.classList.add('hide'); setTimeout(() => el.remove(), 500); }, wait);
});

// Aggiornamenti automatici della PWA: controllo ogni 30 minuti (app installata e lasciata aperta).
// La versione nuova si attiva quando la pagina non è in primo piano (o subito se lo è già),
// così un GM non perde una formazione non salvata per un ricaricamento a metà modifica.
const updateSW = registerSW({
  immediate: true,
  onNeedRefresh() {
    const apply = () => updateSW(true);
    if (document.visibilityState === 'hidden') apply();
    else document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') apply(); }, { once: true });
  },
  onRegisteredSW(_url, reg) {
    if (reg) setInterval(() => reg.update().catch(() => {}), 30 * 60 * 1000);
  },
});
