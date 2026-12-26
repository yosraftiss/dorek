// Le compte du patient : profil, famille, rendez-vous, ordonnances, et contrôle de ses propres données.
import { fail, str, int, oneOf, phone } from '../lib/http.js';
import { newId } from '../lib/crypto.js';
import { publicUser } from '../auth.js';
import { ALLERGIES } from '../../shared/catalog.js';
import { LANGS, dayOf, addDays, weekday, isHoliday, atTunis } from '../../shared/i18n.js';
import { names } from '../queue.js';

export default function accountRoutes(r, ctx) {
  const { db, now, auth, limit, vault, queue } = ctx;
  const patient = auth.guard('patient'), any = auth.guard(), ts = d => new Date(d).getTime();
  const year = v => (v ? int(v, 1900, new Date(now()).getFullYear(), 'birth') : null);

  r.post('/auth/register', limit(12, 3600, 'register'), async (req, res) => {
    const b = req.body, login = auth.login(b.login), name = str(b.name, 60) || fail(400, 'name'), pass = await auth.hash(auth.password(b.password)), id = newId();
    if (await db.one('SELECT 1 FROM users WHERE login = $1', [login])) fail(409, 'login_taken');
    await db.q("INSERT INTO users (id, role, name, login, phone, pass_hash, lang, birth_year) VALUES ($1,'patient',$2,$3,$4,$5,$6,$7)", [id, name, login, login.startsWith('+') ? login : phone(b.phone), pass, oneOf(b.lang || 'ar', LANGS), year(b.birthYear)]);
    if (b.ticket) await db.q('UPDATE tickets SET user_id = $1 WHERE token = $2 AND user_id IS NULL', [id, str(b.ticket)]);
    await auth.open(res, id); res.status(201).json(publicUser(await db.one('SELECT * FROM users WHERE id = $1', [id])));
  });
  r.post('/auth/login', limit(15, 600, 'login'), async (req, res) => { const u = await auth.check(req.body.login, req.body.password); await auth.open(res, u.id); res.json(publicUser(u)); });
  r.post('/auth/logout', async (req, res) => { await auth.close(req, res); res.json({ ok: true }); });
  r.get('/auth/me', (req, res) => res.json(publicUser(req.user) || null));
  /** Entrer dans la démonstration sans compte. Seulement pour l'hôpital de démonstration. */
  r.post('/auth/demo', limit(40, 600, 'demo'), async (req, res) => {
    if (!ctx.demo) fail(404, 'not_found'); const role = oneOf(req.body.role, ['patient', 'doctor', 'reception', 'admin']), u = role === 'patient' ? { id: await ctx.demo.newPatient() } : (await db.one('SELECT id FROM users WHERE login = $1', [`${role}@demo.dorek`])) || fail(404, 'not_found');
    await auth.open(res, u.id); res.json(publicUser(await db.one('SELECT u.*, h.slug, h.name_ar AS h_ar, h.name_fr AS h_fr, h.name_en AS h_en, h.demo, h.listed FROM users u LEFT JOIN hospitals h ON h.id = u.hospital_id WHERE u.id = $1', [u.id])));
  });
  const isDemo = u => u.login.endsWith('@demo.dorek');
  r.post('/auth/password', any, limit(10, 600, 'password'), async (req, res) => {
    if (isDemo(req.user)) fail(403, 'demo_locked');
    await auth.check(req.user.login, req.body.current); await db.q('UPDATE users SET pass_hash = $2, must_change = false WHERE id = $1', [req.user.id, await auth.hash(auth.password(req.body.password))]);
    await db.q('DELETE FROM sessions WHERE user_id = $1', [req.user.id]); await auth.open(res, req.user.id); res.json({ ok: true });
  });

  r.get('/me', patient, async (req, res) => {
    const u = req.user, health = (await vault.open(u.health_enc)) || { allergies: [], conditions: '', blood: '' };
    const [fam, log, tickets] = await Promise.all([db.q('SELECT id, name, birth_year FROM family WHERE user_id = $1 ORDER BY name', [u.id]), db.q('SELECT l.actor, l.action, l.at, h.name_ar, h.name_fr, h.name_en FROM access_log l LEFT JOIN hospitals h ON h.id = l.hospital_id WHERE l.user_id = $1 ORDER BY l.id DESC LIMIT 30', [u.id]),
      db.q("SELECT t.token, t.code, t.state, t.person, t.created_at, s.icon, s.name_ar, s.name_fr, s.name_en FROM tickets t JOIN services s ON s.id = t.service_id WHERE t.user_id = $1 ORDER BY t.created_at DESC LIMIT 20", [u.id])]);
    res.json({ health, family: fam.map(f => ({ id: f.id, name: f.name, birthYear: f.birth_year })), log: log.map(l => ({ actor: l.actor, action: l.action, at: ts(l.at), hospital: l.name_ar ? names(l) : null })), tickets: tickets.map(t => ({ token: t.token, code: t.code, state: t.state, person: t.person, at: ts(t.created_at), icon: t.icon, service: names(t) })) });
  });
  r.patch('/me', any, async (req, res) => {
    const u = req.user, b = req.body;
    if (b.lang) await db.q('UPDATE users SET lang = $2 WHERE id = $1', [u.id, oneOf(b.lang, LANGS)]);
    if (u.role === 'patient') {
      if ('consent' in b) await db.q('UPDATE users SET consent = $2 WHERE id = $1', [u.id, !!b.consent]);
      if ('name' in b) await db.q('UPDATE users SET name = $2, birth_year = $3, phone = $4 WHERE id = $1', [u.id, str(b.name, 60) || fail(400, 'name'), year(b.birthYear), phone(b.phone)]);
      if (b.health) await db.q('UPDATE users SET health_enc = $2 WHERE id = $1', [u.id, await vault.seal({ allergies: (b.health.allergies || []).filter(a => ALLERGIES[a]), conditions: str(b.health.conditions, 400), blood: oneOf(b.health.blood || '', ['', 'A+', 'A-', 'B+', 'B-', 'AB+', 'AB-', 'O+', 'O-']) })]);
    }
    res.json(publicUser(await db.one('SELECT * FROM users WHERE id = $1', [u.id])));
  });
  r.post('/me/family', patient, async (req, res) => { if ((await db.one('SELECT count(*)::int AS n FROM family WHERE user_id = $1', [req.user.id])).n >= 8) fail(409, 'too_many'); const id = newId(); await db.q('INSERT INTO family (id, user_id, name, birth_year) VALUES ($1,$2,$3,$4)', [id, req.user.id, str(req.body.name, 60) || fail(400, 'name'), year(req.body.birthYear)]); res.status(201).json({ id }); });
  r.delete('/me/family/:id', patient, async (req, res) => { await db.q('DELETE FROM family WHERE id = $1 AND user_id = $2', [req.params.id, req.user.id]); res.json({ ok: true }); });

  /* ---- rendez-vous ---- */
  async function free(s, day) { // la moitié de la capacité est réservée aux tickets du jour
    if (day <= dayOf(now()) || day > addDays(dayOf(now()), 60) || !s.days.includes(String(weekday(day))) || isHoliday(day)) return [];
    const cap = Math.max(1, Math.floor((30 / s.avg_min) * s.doctors * 0.5)), taken = Object.fromEntries((await db.q("SELECT minute, count(*)::int AS n FROM appointments WHERE service_id = $1 AND day = $2 AND state <> 'cancelled' GROUP BY minute", [s.id, day])).map(x => [x.minute, x.n])), out = [];
    for (let m = s.open_min + 30; m <= s.close_min - 60; m += 30) if ((taken[m] || 0) < cap) out.push(m);
    return out;
  }
  const svc = async (slug, id) => { const s = await queue.service(str(id)); return s && s.slug === slug && !s.suspended ? s : fail(404, 'not_found'); };
  r.get('/h/:slug/slots', async (req, res) => { const s = await svc(req.params.slug, req.query.service), out = []; for (let i = 1, d = addDays(dayOf(now()), 1); out.length < 8 && i < 40; i++, d = addDays(d, 1)) { const minutes = await free(s, d); if (minutes.length) out.push({ day: d, minutes }); } res.json(out); });
  r.get('/me/appointments', patient, async (req, res) => res.json((await db.q("SELECT a.*, s.icon, s.name_ar, s.name_fr, s.name_en, s.prep_ar, s.prep_fr, s.prep_en, h.name_ar AS h_ar, h.name_fr AS h_fr, h.name_en AS h_en, t.token FROM appointments a JOIN services s ON s.id = a.service_id JOIN hospitals h ON h.id = a.hospital_id LEFT JOIN tickets t ON t.id = a.ticket_id WHERE a.user_id = $1 AND a.state <> 'cancelled' AND a.day >= $2 ORDER BY a.day, a.minute", [req.user.id, dayOf(now())])).map(a => ({ id: a.id, day: a.day, minute: a.minute, at: atTunis(a.day, a.minute), person: a.person, icon: a.icon, service: names(a), hospital: [a.h_ar, a.h_fr, a.h_en], prep: [a.prep_ar, a.prep_fr, a.prep_en], ticket: a.token }))));
  r.post('/me/appointments', patient, limit(20, 3600, 'rdv'), async (req, res) => {
    const b = req.body, s = await svc(str(b.hospital), b.service), day = str(b.day, 10), minute = int(b.minute, 0, 1439), kid = b.family ? (await db.one('SELECT * FROM family WHERE id = $1 AND user_id = $2', [str(b.family), req.user.id])) || fail(404, 'not_found') : null, id = newId();
    if (!/^\d{4}-\d\d-\d\d$/.test(day) || !(await free(s, day)).includes(minute)) fail(409, 'slot_taken');
    if ((await db.one("SELECT count(*)::int AS n FROM appointments WHERE user_id = $1 AND state = 'booked' AND day >= $2", [req.user.id, dayOf(now())])).n >= 10) fail(409, 'too_many');
    await db.q('INSERT INTO appointments (id, hospital_id, service_id, user_id, family_id, person, day, minute, created_at) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9)', [id, s.hospital_id, s.id, req.user.id, kid?.id || null, kid?.name || req.user.name, day, minute, new Date(now())]); res.status(201).json({ id });
  });
  r.delete('/me/appointments/:id', patient, async (req, res) => { await db.q("UPDATE appointments SET state = 'cancelled' WHERE id = $1 AND user_id = $2", [req.params.id, req.user.id]); res.json({ ok: true }); });

  /* ---- ordonnances et prises ---- */
  r.get('/me/prescriptions', patient, async (req, res) => {
    const rows = await db.q('SELECT * FROM prescriptions WHERE user_id = $1 ORDER BY at DESC LIMIT 40', [req.user.id]), today = dayOf(now());
    res.json({ today, taken: (await db.q('SELECT key FROM doses WHERE user_id = $1 AND day = $2', [req.user.id, today])).map(d => d.key), list: await Promise.all(rows.map(async p => ({ id: p.id, code: p.code, doctor: p.doctor, at: ts(p.at), items: (await vault.open(p.items_enc)).map(i => ({ ...i, left: Math.max(0, Math.ceil(i.days - (now() - ts(p.at)) / 86400000)) })) }))) });
  });
  r.post('/me/doses', patient, async (req, res) => { const k = str(req.body.key, 80), d = dayOf(now()); await db.q(req.body.taken ? 'INSERT INTO doses (user_id, key, day) VALUES ($1,$2,$3) ON CONFLICT DO NOTHING' : 'DELETE FROM doses WHERE user_id = $1 AND key = $2 AND day = $3', [req.user.id, k, d]); res.json({ ok: true }); });

  /* ---- mes données m'appartiennent ---- */
  r.get('/me/export', patient, async (req, res) => {
    const u = req.user, rx = await db.q('SELECT * FROM prescriptions WHERE user_id = $1', [u.id]);
    res.setHeader('Content-Disposition', 'attachment; filename="dorek-mes-donnees.json"');
    res.json({ profile: publicUser(u), health: await vault.open(u.health_enc), family: await db.q('SELECT name, birth_year FROM family WHERE user_id = $1', [u.id]), appointments: await db.q('SELECT day, minute, person, state FROM appointments WHERE user_id = $1', [u.id]), tickets: await db.q('SELECT code, day, state, created_at FROM tickets WHERE user_id = $1', [u.id]), prescriptions: await Promise.all(rx.map(async p => ({ doctor: p.doctor, at: p.at, items: await vault.open(p.items_enc) }))), access: await db.q('SELECT actor, action, at FROM access_log WHERE user_id = $1', [u.id]) });
  });
  r.post('/me/delete', patient, async (req, res) => { if (isDemo(req.user)) fail(403, 'demo_locked'); await auth.check(req.user.login, req.body.password); await db.q("UPDATE tickets SET person = '', phone = NULL WHERE user_id = $1", [req.user.id]); await db.q('DELETE FROM users WHERE id = $1', [req.user.id]); await auth.close(req, res); res.json({ ok: true }); });
}
