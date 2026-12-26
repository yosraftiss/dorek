import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from 'react';

export class ApiError extends Error { constructor(code, data) { super(code); this.code = code; this.data = data; } }
async function viaNetwork(method, path, body) {
  let r; try { r = await fetch('/api' + path, { method, headers: { 'x-dorek': '1', 'content-type': 'application/json' }, body: body && JSON.stringify(body), credentials: 'same-origin' }); } catch { throw new ApiError('offline'); }
  const text = await r.text(); let data = null; try { data = JSON.parse(text); } catch { data = text; }
  if (!r.ok) throw new ApiError(data?.error || 'server', data); return data;
}
const call = (m, p, b) => (globalThis.__DOREK_API__ ? globalThis.__DOREK_API__(m, p, b) : viaNetwork(m, p, b)); // l'aperçu fait tourner le serveur dans la page
export const api = { get: p => call('GET', p), post: (p, b = {}) => call('POST', p, b), patch: (p, b) => call('PATCH', p, b), del: p => call('DELETE', p) };

/** Données tenues à jour : relues toutes les `every` ms quand l'écran est visible. */
export function useLive(path, every = 6000) {
  const [s, set] = useState({ data: null, error: null }), last = useRef('');
  const load = useCallback(async () => { if (!path) return; try { const d = await api.get(path), j = JSON.stringify(d); if (j !== last.current) { last.current = j; set({ data: d, error: null }); } else set(x => (x.error ? { ...x, error: null } : x)); } catch (e) { set(x => ({ ...x, error: e })); } }, [path]);
  useEffect(() => { last.current = ''; set({ data: null, error: null }); load(); if (!every) return; const t = setInterval(() => { if (!document.hidden) load(); }, every), v = () => { if (!document.hidden) load(); }; document.addEventListener('visibilitychange', v); return () => { clearInterval(t); document.removeEventListener('visibilitychange', v); }; }, [load, every]);
  return { ...s, reload: load, set: d => { last.current = JSON.stringify(d); set({ data: d, error: null }); } };
}

/* ---- personne connectée ---- */
let user; const subs = new Set(), tell = () => subs.forEach(f => f());
export const setUser = u => { user = u; tell(); };
export const useUser = () => useSyncExternalStore(f => { subs.add(f); return () => subs.delete(f); }, () => user); // undefined = pas encore chargé
export const loadUser = () => api.get('/auth/me').then(setUser).catch(() => setUser(null));
export const logout = async () => { await api.post('/auth/logout').catch(() => {}); setUser(null); };
export const homeOf = u => ({ patient: '/me', doctor: '/doctor', reception: '/desk', admin: '/admin', owner: '/owner' })[u?.role] || '/';
