// Côté hôpital : réception et médecin. Toutes les requêtes sont limitées à l'hôpital de la personne connectée.
import { fail, str, int, oneOf, phone } from '../lib/http.js';
import { newId } from '../lib/crypto.js';
import { allergyConflict } from '../../shared/catalog.js';
import { phaseOf } from '../../shared/estimate.js';
import { LANGS, dayOf } from '../../shared/i18n.js';
import { names } from '../queue.js';

const ts = d => (d ? new Date(d).getTime() : null);
export default function staffRoutes(r, { db, now, queue, auth, vault, notify, sendPush }) {
  const staff = auth.guard('doctor', 'reception', 'admin'), desk = auth.guard('reception', 'admin'), doctor = auth.guard('doctor');
  const service = async (req, id) => { const s = await queue.service(str(id)); return s && s.hospital_id === req.user.hospital_id ? s : fail(404, 'not_found'); };
  const ticket = async (req, id) => (await db.one('SELECT * FROM tickets WHERE id = $1 AND hospital_id = $2', [str(id), req.user.hospital_id])) || fail(404, 'not_found');
  const human = s => (s.demo ? db.q('UPDATE services SET human_until = $2 WHERE id = $1', [s.id, new Date(now() + 180000)]) : null); // la simulation laisse la main

  r.get('/staff/services', staff, async (req, res) => res.json((await db.q('SELECT id, letter, icon, name_ar, name_fr, name_en, room, is_open FROM services WHERE hospital_id = $1 ORDER BY position, letter', [req.user.hospital_id])).map(s => ({ id: s.id, letter: s.letter, icon: s.icon, name: names(s), room: s.room, open: s.is_open }))));
  r.get('/staff/queue/:service', staff, async (req, res) => {
    const s = await service(req, req.params.service), l = await queue.load(s), t = now(), doc = req.user.role === 'doctor';
    const row = x => { const p = x.state === 'waiting' ? queue.planFor(s, l, x, t) : null; return { id: x.id, code: x.code, person: x.person, birthYear: x.birth_year, place: x.place, state: x.state, priority: x.priority, channel: x.channel, missed: x.missed, at: p?.at || null, phase: phaseOf(x, p, t), calledAt: ts(x.called_at), mine: doc && x.doctor_id === req.user.id, account: !!x.user_id }; };
    res.json({ service: { id: s.id, name: names(s), icon: s.icon, room: s.room, doctors: s.doctors, open: s.is_open, avg: l.q.avg, delay: Math.round(l.q.delay), demo: s.demo }, now: t, serving: l.serving.map(row), waiting: l.waiting.map(row) });
  });
  /** Accueil : inscrire une personne qui est sur place, ou borne à l'entrée. */
  r.post('/staff/tickets', desk, async (req, res) => {
    const b = req.body, s = await service(req, b.service), t = await queue.create(s.id, { channel: b.kiosk ? 'kiosk' : 'desk', person: str(b.person, 60), birthYear: b.birthYear ? int(b.birthYear, 1900, 2100, 'birth') : null, phone: phone(b.phone), lang: oneOf(b.lang || 'ar', LANGS), priority: b.priority ? (b.kiosk ? 'asked' : 'ok') : 'none' });
    res.status(201).json(await queue.view(t));
  });
  const actions = {
    arrive: [desk, t => queue.arrive(t)], priority: [desk, t => queue.promote(t)], cancel: [desk, t => queue.cancel(t)],
    finish: [staff, t => queue.finish(t)], absent: [staff, t => queue.absent(t)], recall: [staff, t => notify(t, 'called')]
  };
  r.post('/staff/tickets/:id/:action', staff, async (req, res) => {
    const a = actions[req.params.action]; if (!a) fail(404, 'not_found'); let ok = false; a[0](req, res, () => { ok = true; }); if (!ok) return;
    const t = await ticket(req, req.params.id); await human(await queue.service(t.service_id)); await a[1](t); res.json({ ok: true });
  });
  r.post('/staff/next/:service', staff, async (req, res) => {
    const s = await service(req, req.params.service), doc = req.user.role === 'doctor' ? req.user.id : null; await human(s);
    if (doc && await db.one("SELECT 1 FROM tickets WHERE doctor_id = $1 AND state = 'serving' AND day = $2", [doc, dayOf(now())])) fail(409, 'busy');
    const t = await queue.callNext(s.id, doc); if (!t) fail(409, 'nobody'); res.json({ id: t.id, code: t.code });
  });
  r.post('/staff/delay/:service', staff, async (req, res) => { const s = await service(req, req.params.service); await queue.delay(s.id, int(req.body.minutes, 5, 120)); res.json({ ok: true }); });
  /** Démonstration seulement : faire arriver un ticket précis en tête de file pour essayer la consultation. */
  r.post('/staff/demo-first/:id', staff, async (req, res) => { const t = await ticket(req, req.params.id), s = await queue.service(t.service_id); if (!s.demo) fail(403, 'forbidden'); await human(s); await queue.arrive(t); await queue.moveTo(t, 0); res.json({ ok: true }); });

  /* ---- médecin ---- */
  async function mine(req) { const t = await ticket(req, req.params.id), s = await queue.service(t.service_id); if (t.state !== 'serving' || t.day !== dayOf(now()) || (req.user.service_id && req.user.service_id !== s.id)) fail(403, 'not_your_patient'); return t; }
  const log = (req, t, action) => t.user_id && db.q('INSERT INTO access_log (hospital_id, user_id, actor_id, actor, action, at) VALUES ($1,$2,$3,$4,$5,$6)', [req.user.hospital_id, t.user_id, req.user.id, req.user.name, action, new Date(now())]);
  const health = async t => { if (!t.user_id || t.family_id) return null; const u = await db.one('SELECT consent, health_enc FROM users WHERE id = $1', [t.user_id]); return u.consent ? (await vault.open(u.health_enc)) || { allergies: [], conditions: '', blood: '' } : 'refused'; };
  r.post('/staff/file/:id', doctor, async (req, res) => {
    const t = await mine(req), h = await health(t); await human(await queue.service(t.service_id)); if (h === 'refused') return res.json({ refused: true }); await log(req, t, 'open');
    const rx = t.user_id && !t.family_id ? await db.q('SELECT items_enc, at FROM prescriptions WHERE user_id = $1 ORDER BY at DESC LIMIT 5', [t.user_id]) : [], notes = t.user_id && !t.family_id ? await db.q('SELECT note_enc, doctor, at FROM notes WHERE user_id = $1 AND hospital_id = $2 ORDER BY at DESC LIMIT 5', [t.user_id, t.hospital_id]) : [];
    res.json({ health: h, treatments: (await Promise.all(rx.map(async p => (await vault.open(p.items_enc)).filter(i => now() - ts(p.at) < i.days * 86400000).map(i => i.name)))).flat(), notes: await Promise.all(notes.map(async n => ({ text: await vault.open(n.note_enc), doctor: n.doctor, at: ts(n.at) }))) });
  });
  r.post('/staff/finish/:id', doctor, async (req, res) => {
    const t = await mine(req), b = req.body, note = str(b.note, 2000), h = await health(t), al = h && h !== 'refused' ? h.allergies : [];
    const items = (Array.isArray(b.items) ? b.items : []).slice(0, 15).map(i => ({ name: str(i.name, 80) || fail(400, 'drug'), how: str(i.how, 160), times: (Array.isArray(i.times) ? i.times : []).slice(0, 6).map(m => int(m, 0, 1439)), days: int(i.days, 1, 365) }));
    for (const i of items) { const c = allergyConflict(i.name, al); if (c) fail(409, 'allergy', { allergy: c, drug: i.name }); }
    if (note) await db.q('INSERT INTO notes (id, hospital_id, ticket_id, user_id, doctor, note_enc, at) VALUES ($1,$2,$3,$4,$5,$6,$7)', [newId(), t.hospital_id, t.id, t.family_id ? null : t.user_id, req.user.name, await vault.seal(note), new Date(now())]);
    if (items.length) {
      await db.q('INSERT INTO prescriptions (id, hospital_id, ticket_id, user_id, doctor_id, doctor, person, code, items_enc, at) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)', [newId(), t.hospital_id, t.id, t.family_id ? null : t.user_id, req.user.id, req.user.name, t.person, `RX-${newId().slice(0, 8)}`, await vault.seal(items), new Date(now())]);
      await log(req, t, 'rx'); await notify(t, 'rx');
    }
    await queue.finish(t); res.json({ ok: true });
  });
}
