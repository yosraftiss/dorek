// Ce que tout le monde peut utiliser sans compte : choisir un hôpital, prendre un ticket, le suivre.
import { fail, str, num, oneOf, phone, need } from '../lib/http.js';
import { LANGS, dayOf } from '../../shared/i18n.js';
import { names, isOpenNow } from '../queue.js';

const card = (h, now) => ({ slug: h.slug, name: names(h), city: h.city, lat: h.lat, lng: h.lng, demo: h.demo, open: isOpenNow(h, now), openMin: h.open_min, closeMin: h.close_min });
/** Le serveur n'écrit qu'aux services de notification des navigateurs (Google, Mozilla, Microsoft, Apple), jamais à une adresse inventée. */
const PUSH_HOSTS = /^https:\/\/([\w-]+\.)*(googleapis\.com|push\.services\.mozilla\.com|notify\.windows\.com|push\.apple\.com)\//;
export default function publicRoutes(r, { db, now, queue, auth, limit, sms, vault, pushKey }) {
  const hospital = async slug => (await db.one('SELECT * FROM hospitals WHERE slug = $1 AND NOT suspended', [slug])) || fail(404, 'not_found');
  const ticket = async token => (await db.one('SELECT * FROM tickets WHERE token = $1', [token])) || fail(404, 'not_found');

  r.get('/health', async (req, res) => { await db.q('SELECT 1'); res.json({ ok: true }); });
  r.get('/config', (req, res) => res.json({ pushKey: pushKey || null }));
  r.get('/hospitals', async (req, res) => res.json((await db.q('SELECT * FROM hospitals WHERE listed AND NOT suspended ORDER BY demo DESC, name_fr')).map(h => card(h, now()))));
  r.get('/h/:slug', async (req, res) => { const h = await hospital(req.params.slug); res.json({ ...card(h, now()), id: h.id, services: await queue.hospitalView(h) }); });

  r.post('/h/:slug/tickets', limit(40, 600, 'ticket'), async (req, res) => {
    const h = await hospital(req.params.slug), b = req.body, s = await db.one('SELECT id FROM services WHERE id = $1 AND hospital_id = $2', [str(b.service), h.id]); if (!s) fail(404, 'not_found');
    const kid = b.family && req.user?.role === 'patient' ? await db.one('SELECT * FROM family WHERE id = $1 AND user_id = $2', [str(b.family), req.user.id]) : null, me = req.user?.role === 'patient' ? req.user : null;
    const t = await queue.create(s.id, { channel: 'app', person: str(b.person, 60) || kid?.name || me?.name || '', birthYear: kid?.birth_year || me?.birth_year, phone: phone(b.phone) || null, lang: oneOf(b.lang || 'ar', LANGS), km: num(b.km ?? 5, 0, 500), mode: oneOf(b.mode || 'car', ['car', 'bus', 'walk']), priority: b.priority ? 'asked' : 'none', userId: me?.id, familyId: kid?.id });
    res.status(201).json(await queue.view(t));
  });
  r.get('/t/:token', async (req, res) => { const t = await ticket(req.params.token), rx = await db.q('SELECT * FROM prescriptions WHERE ticket_id = $1 ORDER BY at DESC', [t.id]); res.json({ ...(await queue.view(t)), prescriptions: await Promise.all(rx.map(async p => ({ id: p.id, code: p.code, doctor: p.doctor, at: new Date(p.at).getTime(), items: await vault.open(p.items_enc) }))) }); });
  const act = { leave: t => queue.leave(t), arrive: t => queue.arrive(t), cancel: t => queue.cancel(t), postpone: t => queue.postpone(t) };
  r.post('/t/:token/:action', limit(120, 600, 'action'), async (req, res) => {
    const t = await ticket(req.params.token), a = req.params.action;
    if (a === 'trip') { await db.q("UPDATE tickets SET km = $2, mode = $3, alerts = CASE WHEN place = 'home' THEN '{}'::jsonb ELSE alerts END WHERE id = $1", [t.id, num(req.body.km, 0, 500), oneOf(req.body.mode, ['car', 'bus', 'walk'])]); }
    else if (a === 'phone') await db.q('UPDATE tickets SET phone = $2 WHERE id = $1', [t.id, need(phone(req.body.phone), 'phone')]);
    else if (a === 'lang') await db.q('UPDATE tickets SET lang = $2 WHERE id = $1', [t.id, oneOf(req.body.lang, LANGS)]);
    else if (act[a]) await act[a](t); else fail(404, 'not_found');
    res.json(await queue.view(await ticket(t.token)));
  });
  r.post('/push', limit(30, 600, 'push'), async (req, res) => {
    const b = req.body, s = b.sub || {}, k = s.keys || {}; if (!PUSH_HOSTS.test(s.endpoint || '') || !k.p256dh || !k.auth) fail(400, 'invalid');
    const t = b.token ? await ticket(str(b.token)) : null; if (!t && !req.user) fail(401, 'login_needed');
    await db.q('INSERT INTO push_subs (endpoint, keys, ticket_id, user_id) VALUES ($1,$2,$3,$4) ON CONFLICT (endpoint) DO UPDATE SET keys = $2, ticket_id = COALESCE($3, push_subs.ticket_id), user_id = COALESCE($4, push_subs.user_id)', [str(s.endpoint, 1000), JSON.stringify({ p256dh: str(k.p256dh, 200), auth: str(k.auth, 100) }), t?.id || null, req.user?.id || null]);
    res.json({ ok: true });
  });
  /** Écran de la salle d'attente : des numéros seulement, jamais de noms. */
  r.get('/h/:slug/screen', async (req, res) => {
    const h = await hospital(req.params.slug), day = dayOf(now());
    const calls = await db.q("SELECT code, service_id, called_at FROM tickets WHERE hospital_id = $1 AND day = $2 AND called_at IS NOT NULL ORDER BY called_at DESC LIMIT 60", [h.id, day]), list = await queue.hospitalView(h);
    res.json({ ...card(h, now()), id: h.id, now: now(), services: list.map(s => { const c = calls.find(x => x.service_id === s.id); return { ...s, code: c?.code || null, calledAt: c ? new Date(c.called_at).getTime() : null }; }), last: calls.slice(0, 6).map(c => c.code) });
  });
  /** SMS entrant envoyé par l'opérateur. La clé secrète est dans l'adresse configurée chez lui. */
  r.post('/sms/inbound', async (req, res) => {
    if (!sms.key || req.query.key !== sms.key) fail(403, 'forbidden');
    const from = need(phone(req.body.From || req.body.from), 'phone'), out = await sms.menu({ from, text: str(req.body.Body || req.body.text, 160) });
    for (const m of out) await sms.send(null, from, m); res.json({ ok: true });
  });
  /** Le même menu SMS, à essayer sur l'hôpital de démonstration depuis l'écran « téléphone simple ». */
  r.post('/h/:slug/sms-demo', limit(120, 600, 'sms'), async (req, res) => {
    const h = await hospital(req.params.slug); if (!h.demo) fail(403, 'forbidden');
    const from = `demo:${need(str(req.body.from, 24).replace(/[^\w-]/g, ''), 'invalid')}`, lang = oneOf(req.body.lang || 'ar', LANGS);
    if (req.body.text) for (const m of await sms.menu({ from, text: str(req.body.text, 160), lang, hospitalId: h.id })) await sms.send(h.id, from, m);
    res.json(await db.q('SELECT id, body, at FROM outbox WHERE phone = $1 ORDER BY id DESC LIMIT 20', [from]).then(x => x.reverse().map(m => ({ id: +m.id, body: m.body, at: new Date(m.at).getTime() }))));
  });
}
