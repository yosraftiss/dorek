// Petites préférences gardées sur l'appareil. Tout marche aussi si le stockage est refusé.
const mem = {};
export function load(k, d = null) { try { const v = localStorage.getItem('dorek.' + k); return v === null ? d : JSON.parse(v); } catch { return k in mem ? mem[k] : d; } }
export function save(k, v) { mem[k] = v; try { localStorage.setItem('dorek.' + k, JSON.stringify(v)); } catch { /* navigation privée */ } }
/** Tickets pris sur cet appareil, le plus récent d'abord. */
export const myTickets = () => load('tickets', []).filter(t => Date.now() - t.at < 36 * 3600000);
export const rememberTicket = t => save('tickets', [{ token: t.token, code: t.code, at: Date.now() }, ...myTickets().filter(x => x.token !== t.token)].slice(0, 6));
export const forgetTicket = token => save('tickets', myTickets().filter(x => x.token !== token));
