// Administration d'un hôpital, création d'un espace (SaaS) et statistiques.
import { fail, str, int, num, oneOf } from '../lib/http.js';
import { newId, newToken, sha256 } from '../lib/crypto.js';
import { SERVICES, ICONS } from '../../shared/catalog.js';
import { dayOf, addDays, weekday, isHoliday, LANGS } from '../../shared/i18n.js';
import { names } from '../queue.js';

const slugify = s => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 40);
export default function adminRoutes(r, { db, env, now, queue, auth, limit }) {
  const admin = auth.guard('admin'), owner = auth.guard('owner');
  const locked = req => { if (req.user.demo) fail(403, 'demo_locked'); };
  const service = async (req, id) => (await db.one('SELECT * FROM services WHERE id = $1 AND hospital_id = $2', [str(id), req.user.hospital_id])) || fail(404, 'not_found');

  /** Créer son espace hôpital : l'hôpital, ses services et son premier administrateur. */
  r.post('/hospitals', limit(5, 3600, 'signup'), async (req, res) => {
    const b = req.body, fr = str(b.nameFr, 80), ar = str(b.nameAr, 80) || fr, login = auth.login(b.login), name = str(b.name, 60) || fail(400, 'name'), pass = await auth.hash(auth.password(b.password)), id = newId(), uid = newId(); if (!fr) fail(400, 'hospital_name');
    if (await db.one('SELECT 1 FROM users WHERE login = $1', [login])) fail(409, 'login_taken');
    let slug = slugify(fr) || 'hopital'; if (['demo', 'api', 'new'].includes(slug) || await db.one('SELECT 1 FROM hospitals WHERE slug = $1', [slug])) slug += '-' + newId().slice(0, 4).toLowerCase().replace(/[^a-z0-9]/g, 'x');
    const letters = (Array.isArray(b.services) ? b.services : []).filter(l => SERVICES.some(s => s.letter === l)); if (!letters.length) letters.push('G');
    await db.tx(async d => {
      await d.q('INSERT INTO hospitals (id, slug, name_ar, name_fr, name_en, city) VALUES ($1,$2,$3,$4,$5,$6)', [id, slug, ar, fr, str(b.nameEn, 80) || fr, str(b.city, 60)]);
      for (const [i, s] of SERVICES.filter(x => letters.includes(x.letter)).entries()) await d.q('INSERT INTO services (id, hospital_id, letter, icon, name_ar, name_fr, name_en, avg_min, doctors, room, position) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11)', [newId(), id, s.letter, s.icon, ...s.name, s.avg, s.doctors, s.room, i]);
      await d.q("INSERT INTO users (id, hospital_id, role, name, login, pass_hash, lang) VALUES ($1,$2,'admin',$3,$4,$5,$6)", [uid, id, name, login, pass, oneOf(b.lang || 'ar', LANGS)]);
    });
    await auth.open(res, uid); res.status(201).json({ slug });
  });

  r.get('/admin', admin, async (req, res) => {
    const h = await db.one('SELECT * FROM hospitals WHERE id = $1', [req.user.hospital_id]), raw = await db.q('SELECT * FROM services WHERE hospital_id = $1 ORDER BY position, letter', [h.id]), live = await queue.hospitalView(h);
    const staff = await db.q("SELECT id, name, login, role, service_id, disabled FROM users WHERE hospital_id = $1 ORDER BY role, name", [h.id]), out = await db.q('SELECT status, count(*)::int AS n FROM outbox WHERE hospital_id = $1 AND at > $2 GROUP BY status', [h.id, new Date(now() - 7 * 86400000)]);
    res.json({ hospital: { id: h.id, slug: h.slug, name: names(h), city: h.city, lat: h.lat, lng: h.lng, listed: h.listed, demo: h.demo, buffer: h.buffer_min, openMin: h.open_min, closeMin: h.close_min, days: h.days }, services: raw.map(s => ({ ...live.find(x => x.id === s.id), avg: s.avg_min, liveAvg: s.live_avg, prep: [s.prep_ar, s.prep_fr, s.prep_en] })), staff: staff.map(u => ({ id: u.id, name: u.name, login: u.login, role: u.role, service: u.service_id, disabled: u.disabled, me: u.id === req.user.id })), sms: Object.fromEntries(out.map(o => [o.status, o.n])) });
  });
  r.patch('/admin/hospital', admin, async (req, res) => {
    const b = req.body, h = await db.one('SELECT * FROM hospitals WHERE id = $1', [req.user.hospital_id]), at = (k, d) => (k in b ? b[k] : d); if (Object.keys(b).some(k => k !== 'buffer')) locked(req);
    const open = int(at('openMin', h.open_min), 0, 1439), close = int(at('closeMin', h.close_min), 0, 1440), lat = at('lat', h.lat), lng = at('lng', h.lng); if (close <= open) fail(400, 'hours');
    await db.q('UPDATE hospitals SET buffer_min = $2, open_min = $3, close_min = $4, days = $5, lat = $6, lng = $7, city = $8, name_ar = $9, name_fr = $10, name_en = $11 WHERE id = $1', [h.id, int(at('buffer', h.buffer_min), 0, 60), open, close, [...new Set(String(at('days', h.days)).replace(/[^0-6]/g, ''))].join(''), lat === null || lat === '' ? null : num(lat, -90, 90), lng === null || lng === '' ? null : num(lng, -180, 180), str(at('city', h.city), 60), str(at('nameAr', h.name_ar), 80) || h.name_ar, str(at('nameFr', h.name_fr), 80) || h.name_fr, str(at('nameEn', h.name_en), 80) || h.name_en]);
    res.json({ ok: true });
  });
  r.post('/admin/services', admin, async (req, res) => {
    locked(req); const b = req.body, used = (await db.q('SELECT letter FROM services WHERE hospital_id = $1', [req.user.hospital_id])).map(s => s.letter), fr = str(b.nameFr, 40) || fail(400, 'name'), letter = [str(b.letter, 1).toUpperCase(), fr[0]?.toUpperCase(), ...'ABCDEFGHIJKLMNOPQRSTUVWXYZ'].find(l => /^[A-Z]$/.test(l) && !used.includes(l)) || fail(409, 'too_many');
    await db.q('INSERT INTO services (id, hospital_id, letter, icon, name_ar, name_fr, name_en, avg_min, doctors, room, position) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,1,$9,$10)', [newId(), req.user.hospital_id, letter, oneOf(b.icon || 'steth', ICONS), str(b.nameAr, 40) || fr, fr, str(b.nameEn, 40) || fr, num(b.avg || 10, 1, 120), str(b.room, 8) || '1', used.length]); res.status(201).json({ ok: true });
  });
  r.patch('/admin/services/:id', admin, async (req, res) => {
    const s = await service(req, req.params.id), b = req.body, at = (k, d) => (k in b ? b[k] : d); if (Object.keys(b).some(k => !['doctors', 'open'].includes(k))) locked(req);
    await db.q('UPDATE services SET doctors = $2, is_open = $3, avg_min = $4, room = $5, name_ar = $6, name_fr = $7, name_en = $8, prep_ar = $9, prep_fr = $10, prep_en = $11, live_avg = CASE WHEN avg_min = $4 THEN live_avg ELSE NULL END WHERE id = $1', [s.id, int(at('doctors', s.doctors), 1, 20), !!at('open', s.is_open), num(at('avg', s.avg_min), 1, 120), str(at('room', s.room), 8) || s.room, str(at('nameAr', s.name_ar), 40) || s.name_ar, str(at('nameFr', s.name_fr), 40) || s.name_fr, str(at('nameEn', s.name_en), 40) || s.name_en, str(at('prepAr', s.prep_ar), 200), str(at('prepFr', s.prep_fr), 200), str(at('prepEn', s.prep_en), 200)]);
    res.json({ ok: true });
  });
  /** Nouveau compte du personnel : le mot de passe provisoire est montré une seule fois. */
  r.post('/admin/staff', admin, async (req, res) => {
    locked(req); const b = req.body, login = auth.login(b.login), role = oneOf(b.role, ['doctor', 'reception', 'admin']), temp = newToken().replace(/[-_]/g, 'x').slice(0, 10); if (await db.one('SELECT 1 FROM users WHERE login = $1', [login])) fail(409, 'login_taken');
    if (b.service) await service(req, b.service); await db.q('INSERT INTO users (id, hospital_id, service_id, role, name, login, pass_hash, must_change) VALUES ($1,$2,$3,$4,$5,$6,$7,true)', [newId(), req.user.hospital_id, b.service || null, role, str(b.name, 60) || fail(400, 'name'), login, await auth.hash(temp)]); res.status(201).json({ login, password: temp });
  });
  r.post('/admin/staff/:id/:action', admin, async (req, res) => {
    locked(req); const u = await db.one('SELECT * FROM users WHERE id = $1 AND hospital_id = $2', [req.params.id, req.user.hospital_id]) || fail(404, 'not_found'); if (u.id === req.user.id) fail(409, 'yourself');
    if (req.params.action === 'reset') { const temp = newToken().replace(/[-_]/g, 'x').slice(0, 10); await db.q('UPDATE users SET pass_hash = $2, must_change = true WHERE id = $1', [u.id, await auth.hash(temp)]); await db.q('DELETE FROM sessions WHERE user_id = $1', [u.id]); return res.json({ login: u.login, password: temp }); }
    if (req.params.action === 'toggle') { await db.q('UPDATE users SET disabled = NOT disabled WHERE id = $1', [u.id]); await db.q('DELETE FROM sessions WHERE user_id = $1', [u.id]); return res.json({ ok: true }); } fail(404, 'not_found');
  });

  /* ---- statistiques : calculées en SQL sur les vrais tickets, sans aucun nom ---- */
  const HALL = 'EXTRACT(EPOCH FROM (called_at - arrived_at)) / 60', HOME = 'EXTRACT(EPOCH FROM (arrived_at - created_at)) / 60', HOUR = "EXTRACT(HOUR FROM created_at AT TIME ZONE 'Africa/Tunis')::int";
  async function scope(req) { const h = await db.one('SELECT * FROM hospitals WHERE id = $1', [req.user.hospital_id]), today = dayOf(now()), weeks = int(req.query.weeks || 8, 1, 26), to = h.demo ? addDays(today, -1) : today; return { h, from: addDays(to, -7 * weeks + 1), to, service: req.query.service ? (await service(req, req.query.service)).id : null }; }
  r.get('/admin/stats', admin, async (req, res) => {
    const { h, from, to, service: sid } = await scope(req), W = 'hospital_id = $1 AND day BETWEEN $2 AND $3 AND ($4::text IS NULL OR service_id = $4)', A = [h.id, from, to, sid], f = v => (v === null ? null : +Number(v).toFixed(1));
    const total = await db.one(`SELECT count(*)::int AS n, count(*) FILTER (WHERE state = 'absent')::int AS absent, avg(${HALL}) AS hall, avg(${HOME}) AS home, avg(ABS(EXTRACT(EPOCH FROM (called_at - predicted_at))) / 60) FILTER (WHERE channel <> 'rdv') AS err, count(*) FILTER (WHERE channel IN ('app','sms','rdv'))::int AS remote FROM tickets WHERE ${W}`, A);
    const weeks = await db.q(`SELECT ((day::date - $2::text::date) / 7)::int AS w, count(*)::int AS n, avg(${HALL}) AS hall, avg(${HOME}) AS home FROM tickets WHERE ${W} GROUP BY 1 ORDER BY 1`, A);
    const by = await db.q(`SELECT service_id, count(*)::int AS n, avg(${HALL}) AS hall, avg(${HOME}) AS home, avg(EXTRACT(EPOCH FROM (finished_at - called_at)) / 60) FILTER (WHERE state = 'done') AS visit FROM tickets WHERE hospital_id = $1 AND day BETWEEN $2 AND $3 GROUP BY 1`, A.slice(0, 3));
    const cells = await db.q(`SELECT service_id, day, ${HOUR} AS h, count(*)::int AS n FROM tickets WHERE ${W} GROUP BY 1, 2, 3`, A), days = [...new Set(cells.map(c => c.day))], perDow = {}; for (const d of days) perDow[weekday(d)] = (perDow[weekday(d)] || 0) + 1;
    const heat = {}; for (const c of cells) { const k = `${weekday(c.day)}-${c.h}`; heat[k] = (heat[k] || 0) + c.n; } for (const k in heat) heat[k] = f(heat[k] / perDow[k.split('-')[0]]);
    let next = addDays(dayOf(now()), 1); while (!h.days.includes(String(weekday(next))) || isHoliday(next)) next = addDays(next, 1);
    const list = await db.q('SELECT * FROM services WHERE hospital_id = $1 ORDER BY position, letter', [h.id]), fs = list.find(s => s.id === sid) || list[0], same = days.filter(d => weekday(d) === weekday(next)), fc = [];
    if (fs) for (let hr = Math.floor(h.open_min / 60); hr < Math.ceil(h.close_min / 60); hr++) { const v = same.map(d => cells.find(c => c.service_id === fs.id && c.day === d && c.h === hr)?.n || 0), m = v.reduce((a, b) => a + b, 0) / (v.length || 1), sd = Math.sqrt(v.reduce((a, b) => a + (b - m) ** 2, 0) / (v.length || 1)); fc.push({ h: hr, n: f(m), lo: f(Math.max(0, m - 1.28 * sd)), hi: f(m + 1.28 * sd), doctors: Math.max(1, Math.ceil((m * fs.avg_min) / 60 / 0.85)) }); }
    res.json({ from, to, demo: h.demo, total: { ...total, hall: f(total.hall), home: f(total.home), err: f(total.err) }, weeks: weeks.map(w => ({ ...w, hall: f(w.hall), home: f(w.home) })), services: list.map(s => { const x = by.find(b => b.service_id === s.id); return { id: s.id, name: names(s), avg: s.avg_min, n: x?.n || 0, hall: f(x?.hall ?? null), home: f(x?.home ?? null), visit: f(x?.visit ?? null) }; }), heat, forecast: { day: next, samples: same.length, service: fs?.id, avg: fs?.avg_min, buffer: h.buffer_min, open: h.open_min, hours: fc } });
  });
  r.get('/admin/export', admin, async (req, res) => {
    const { h, from, to, service: sid } = await scope(req), q = v => `"${String(v ?? '').replace(/"/g, '""')}"`;
    const rows = await db.q(`SELECT t.day, s.name_fr AS service, t.channel, t.state, t.priority, ${HOUR.replace('created_at', 't.created_at')} AS heure, round((${HOME.replace(/(arrived_at|created_at)/g, 't.$1')})::numeric, 1)::text AS maison, round((${HALL.replace(/(called_at|arrived_at)/g, 't.$1')})::numeric, 1)::text AS salle, round((EXTRACT(EPOCH FROM (t.finished_at - t.called_at)) / 60)::numeric, 1)::text AS visite FROM tickets t JOIN services s ON s.id = t.service_id WHERE t.hospital_id = $1 AND t.day BETWEEN $2 AND $3 AND ($4::text IS NULL OR t.service_id = $4) ORDER BY t.day, t.created_at`, [h.id, from, to, sid]);
    res.setHeader('Content-Type', 'text/csv; charset=utf-8'); res.setHeader('Content-Disposition', 'attachment; filename="dorek-tickets.csv"');
    res.send('\ufeffjour,service,canal,etat,priorite,heure,attente_maison_min,attente_salle_min,duree_visite_min\n' + rows.map(x => [x.day, q(x.service), x.channel, x.state, x.priority, x.heure, x.maison ?? '', x.salle ?? '', x.visite ?? ''].join(',')).join('\n'));
  });

  /* ---- propriétaire de la plateforme ---- */
  /** Créer le compte propriétaire, une seule fois, avec la clé secrète du serveur. La personne choisit elle-même son mot de passe. */
  r.post('/owner-setup', limit(8, 3600, 'setup'), async (req, res) => {
    const b = req.body; if (!env.OWNER_SETUP_KEY || !b.key || (await sha256(String(b.key))) !== (await sha256(env.OWNER_SETUP_KEY))) fail(403, 'bad_key');
    if (await db.one("SELECT 1 FROM users WHERE role = 'owner'")) fail(409, 'already_done'); const login = auth.login(b.login), pass = await auth.hash(auth.password(b.password)), id = newId(); if (await db.one('SELECT 1 FROM users WHERE login = $1', [login])) fail(409, 'login_taken');
    await db.q("INSERT INTO users (id, role, name, login, pass_hash, lang) VALUES ($1,'owner',$2,$3,$4,$5)", [id, str(b.name, 60) || 'Dorek', login, pass, oneOf(b.lang || 'ar', LANGS)]); await auth.open(res, id); res.status(201).json({ ok: true });
  });
  r.get('/owner', owner, async (req, res) => res.json((await db.q("SELECT h.*, (SELECT count(*)::int FROM tickets t WHERE t.hospital_id = h.id AND t.day >= $1) AS n, (SELECT login FROM users u WHERE u.hospital_id = h.id AND u.role = 'admin' ORDER BY created_at LIMIT 1) AS contact FROM hospitals h ORDER BY h.created_at DESC", [addDays(dayOf(now()), -30)])).map(h => ({ id: h.id, slug: h.slug, name: names(h), city: h.city, listed: h.listed, suspended: h.suspended, demo: h.demo, tickets: h.n, contact: h.contact, at: new Date(h.created_at).getTime() }))));
  r.post('/owner/:id/:action', owner, async (req, res) => { const c = { list: 'listed = NOT listed', suspend: 'suspended = NOT suspended' }[req.params.action] || fail(404, 'not_found'); await db.q(`UPDATE hospitals SET ${c} WHERE id = $1`, [req.params.id]); res.json({ ok: true }); });
}
