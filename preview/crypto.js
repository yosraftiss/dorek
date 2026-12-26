// Remplace server/lib/crypto.js dans l'aperçu : mêmes fonctions, avec le navigateur. Les données de l'aperçu sont fictives.
const b64 = a => btoa(String.fromCharCode(...a)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, ''), rand = n => crypto.getRandomValues(new Uint8Array(n)), hex = a => [...new Uint8Array(a)].map(x => x.toString(16).padStart(2, '0')).join('');
export const newId = () => b64(rand(9)), newToken = () => b64(rand(24)), newKey = () => hex(rand(32));
const mix = s => { let a = 7, b = 11; for (const c of s) { a = Math.imul(a ^ c.charCodeAt(0), 16777619); b = Math.imul(b + c.charCodeAt(0), 2654435761); } return (a >>> 0).toString(16) + (b >>> 0).toString(16); };
export const sha256 = async s => (crypto.subtle ? hex(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s))) : mix(s));
export async function hashPassword(p) { const salt = hex(rand(8)); return `${salt}:${await sha256(salt + p)}`; }
export async function checkPassword(p, stored) { const [salt, h] = String(stored).split(':'); return !!h && (await sha256(salt + p)) === h; }
export const makeVault = () => ({ seal: async v => JSON.stringify(v), open: async t => (t ? JSON.parse(t) : null) });
