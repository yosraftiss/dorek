// Comptes, sessions et rôles. Le cookie ne contient qu'un jeton aléatoire ; la base n'en garde que l'empreinte.
import { newToken, sha256, hashPassword, checkPassword } from './lib/crypto.js';
import { fail, str, need } from './lib/http.js';

const DAYS = 30;
export const publicUser = u => u && { id: u.id, role: u.role, name: u.name, login: u.login, phone: u.phone, lang: u.lang, birthYear: u.birth_year, consent: u.consent, mustChange: u.must_change, hospitalId: u.hospital_id, serviceId: u.service_id, hospital: u.slug ? { slug: u.slug, name: [u.h_ar, u.h_fr, u.h_en], demo: u.demo, listed: u.listed } : null };

export function makeAuth({ db, secure }) {
  const cookie = (v, age) => `sid=${v}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${age}${secure ? '; Secure' : ''}`;
  const sid = req => /(?:^|;\s*)sid=([\w-]+)/.exec(req.headers.cookie || '')?.[1];
  const FIND = `SELECT u.*, h.slug, h.name_ar AS h_ar, h.name_fr AS h_fr, h.name_en AS h_en, h.demo, h.listed, h.suspended FROM users u LEFT JOIN hospitals h ON h.id = u.hospital_id`;
  async function attach(req, res, next) {
    const t = sid(req); if (t) req.user = await db.one(`${FIND} JOIN sessions s ON s.user_id = u.id WHERE s.token_hash = $1 AND s.expires_at > now() AND NOT u.disabled AND NOT COALESCE(h.suspended, false)`, [await sha256(t)]);
    next();
  }
  async function open(res, userId) {
    const t = newToken(); await db.q('INSERT INTO sessions (token_hash, user_id, expires_at) VALUES ($1,$2,$3)', [await sha256(t), userId, new Date(Date.now() + DAYS * 86400000)]);
    res.setHeader('Set-Cookie', cookie(t, DAYS * 86400));
  }
  async function close(req, res) { const t = sid(req); if (t) await db.q('DELETE FROM sessions WHERE token_hash = $1', [await sha256(t)]); res.setHeader('Set-Cookie', cookie('', 0)); }
  /** guard('doctor', 'admin') : refuse l'accès si le rôle ne correspond pas. */
  const guard = (...roles) => (req, res, next) => { if (!req.user) return res.status(401).json({ error: 'login_needed' }); if (roles.length && !roles.includes(req.user.role)) return res.status(403).json({ error: 'forbidden' }); next(); };
  const password = p => { const v = String(p ?? ''); if (v.length < 8 || v.length > 200) fail(400, 'password'); return v; };
  /** Identifiant : une adresse e-mail ou un numéro de téléphone tunisien. */
  const login = v => { const s = str(v, 120).toLowerCase().replace(/\s/g, ''); if (/^[^@]+@[^@]+\.[^@]+$/.test(s)) return s; const m = s.replace(/[.\-()]/g, '').match(/^(?:\+216|00216|216)?([2-9]\d{7})$/); return m ? `+216${m[1]}` : fail(400, 'login'); };
  async function check(l, p) { const u = await db.one(`${FIND} WHERE u.login = $1`, [login(l)]), ok = await checkPassword(String(p ?? ''), u?.pass_hash || (await dummy)); if (!u || !ok || u.disabled || u.suspended) fail(401, 'bad_login'); return u; }
  const dummy = hashPassword('dorek-dummy'); // même durée de calcul si le compte n'existe pas
  return { attach, open, close, guard, password, login, check, hash: hashPassword, need };
}
