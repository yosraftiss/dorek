// Notifications du téléphone (Web Push).
import { api } from './api.js';
const decode = s => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), c => c.charCodeAt(0));
const iOS = /iPhone|iPad/.test(navigator.userAgent), installed = globalThis.matchMedia?.('(display-mode: standalone)').matches || navigator.standalone;
/** 'ok' : possible, 'install' : iPhone, il faut d'abord ajouter Dorek à l'écran d'accueil, 'no' : impossible. */
export const pushState = () => (globalThis.__DOREK_API__ ? 'no' : 'serviceWorker' in navigator && 'PushManager' in globalThis && 'Notification' in globalThis ? (Notification.permission === 'denied' ? 'denied' : 'ok') : iOS && !installed ? 'install' : 'no');
export async function enablePush(token) {
  if ((await Notification.requestPermission()) !== 'granted') return false;
  const { pushKey } = await api.get('/config'); if (!pushKey) return false;
  const reg = await navigator.serviceWorker.ready, sub = (await reg.pushManager.getSubscription()) || (await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: decode(pushKey) }));
  await api.post('/push', { sub: sub.toJSON(), token }); return true;
}
