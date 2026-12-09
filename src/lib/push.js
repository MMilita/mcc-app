// Notifiche push (promemoria formazione) con Firebase Cloud Messaging.
// iPhone: funzionano solo con l'app installata nella schermata Home (iOS 16.4+).
import { deleteDoc, doc, serverTimestamp, setDoc } from 'firebase/firestore';
import { app, db } from '../firebase';

const KEY = 'mcc-push-token';
export const isIos = () => /iphone|ipad|ipod/i.test(navigator.userAgent);
export const isStandalone = () => window.matchMedia?.('(display-mode: standalone)').matches || navigator.standalone === true;

export async function pushSupport() {
  if (typeof window === 'undefined' || !('serviceWorker' in navigator) || !('Notification' in window)) return { ok: false, why: 'Questo browser non supporta le notifiche.' };
  if (isIos() && !isStandalone()) return { ok: false, why: 'Su iPhone le notifiche funzionano solo con l\'app installata nella schermata Home (Altro → Installa l\'app).' };
  const { isSupported } = await import('firebase/messaging');
  if (!(await isSupported().catch(() => false))) return { ok: false, why: 'Questo browser non supporta le notifiche push.' };
  return { ok: true };
}

export const pushState = () => (typeof Notification === 'undefined' ? 'unsupported' : Notification.permission === 'granted' && localStorage.getItem(KEY) ? 'on' : Notification.permission);

export async function enablePush(user, franchiseId) {
  const perm = await Notification.requestPermission();
  if (perm !== 'granted') throw new Error(perm === 'denied' ? 'Notifiche bloccate: abilitale dalle impostazioni del browser per questo sito.' : 'Permesso non concesso.');
  const { getMessaging, getToken } = await import('firebase/messaging');
  const reg = await navigator.serviceWorker.ready;
  const token = await getToken(getMessaging(app), { serviceWorkerRegistration: reg });
  if (!token) throw new Error('Registrazione non riuscita, riprova.');
  await setDoc(doc(db, 'pushTokens', token), { uid: user.uid, franchiseId: franchiseId || null, ua: navigator.userAgent.slice(0, 120), createdAt: serverTimestamp() });
  localStorage.setItem(KEY, token);
  return token;
}

export async function disablePush() {
  const token = localStorage.getItem(KEY);
  if (!token) return;
  const { deleteToken, getMessaging } = await import('firebase/messaging');
  await deleteDoc(doc(db, 'pushTokens', token)).catch(() => {});
  await deleteToken(getMessaging(app)).catch(() => {});
  localStorage.removeItem(KEY);
}
