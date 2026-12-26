import test from 'node:test';
import assert from 'node:assert/strict';
import { boot, hospital } from './helpers.js';

test('parcours complet : ticket à distance → départ → arrivée → consultation → ordonnance', async () => {
  const s = await boot(), h = await hospital(s), svc = h.services[0].id;
  for (let i = 0; i < 9; i++) assert.equal((await h.desk.post('/staff/tickets', { service: svc, person: `P${i}` })).status, 201);
  const p = s.client(), t = (await p.post(`/h/${h.slug}/tickets`, { service: svc, person: 'Leïla', km: 6, mode: 'car', phone: '22 345 678', lang: 'fr' })).data;
  assert.equal(t.code, 'C010'); assert.equal(t.plan.ahead, 9); assert.equal(t.phase, 'stay');
  const go = async () => (await p.get(`/t/${t.token}`)).data; let v, seen = new Set(), doc = [];
  const next = async () => { const r = await h.doctor.post(`/staff/next/${svc}`); return r.data.id; };
  let cur = await next(); for (let i = 0; i < 80; i++) { s.minutes(1); if (i % 5 === 4 && cur) { await h.doctor.post(`/staff/finish/${cur}`, {}); cur = (await next()) || null; } await s.core.tick(0); v = await go(); seen.add(v.phase); if (v.phase === 'go') { v = (await p.post(`/t/${t.token}/leave`)).data; assert.equal(v.place, 'road'); } if (v.place === 'road' && s.clock.t >= v.arrivesAt) await p.post(`/t/${t.token}/arrive`); if (v.state === 'serving') break; }
  assert.equal(v.state, 'serving'); for (const k of ['ready', 'go', 'road', 'room', 'serving']) assert.ok(seen.has(k) || k === 'road', `phase ${k}`);
  const kinds = v.events.map(e => e.kind); for (const k of ['took', 'go', 'arrived', 'called']) assert.ok(kinds.includes(k), k); assert.equal(new Set(kinds).size, kinds.length, 'aucune alerte en double');
  const sms = await s.db.q('SELECT phone, body, status FROM outbox ORDER BY id'); assert.ok(sms.some(m => /Partez maintenant/.test(m.body)) && sms.every(m => m.phone === '+21622345678' && m.status === 'simulated'));
  const q = (await h.doctor.get(`/staff/queue/${svc}`)).data, me = q.serving.find(x => x.code === 'C010');
  assert.equal((await h.doctor.post(`/staff/finish/${me.id}`, { note: 'RAS', items: [{ name: 'Paracétamol 1 g', how: '1 le soir', times: [1200], days: 5 }] })).status, 200);
  v = await go(); assert.equal(v.state, 'done'); assert.equal(v.prescriptions[0].items[0].name, 'Paracétamol 1 g');
  const raw = await s.db.one('SELECT items_enc FROM prescriptions'); assert.ok(!raw.items_enc.includes('Parac'), 'ordonnance chiffrée dans la base');
  await s.close();
});
test('la place est gardée : une personne absente ne bloque pas la file', async () => {
  const s = await boot(), h = await hospital(s), svc = h.services[0].id, p = s.client(), t = (await p.post(`/h/${h.slug}/tickets`, { service: svc, km: 20 })).data;
  await h.desk.post('/staff/tickets', { service: svc, person: 'Présent' });
  assert.equal((await h.doctor.post(`/staff/next/${svc}`)).data.code, 'C002'); let v = (await p.get(`/t/${t.token}`)).data; assert.equal(v.state, 'waiting'); assert.equal(v.plan.ahead, 0);
  assert.equal((await h.doctor.post(`/staff/next/${svc}`)).data.error, 'busy'); s.minutes(15); await s.core.tick(0); v = (await p.get(`/t/${t.token}`)).data; assert.equal(v.phase, 'go'); s.minutes(14); await s.core.tick(0); assert.equal((await p.get(`/t/${t.token}`)).data.phase, 'late');
  await p.post(`/t/${t.token}/arrive`); const q = (await h.doctor.get(`/staff/queue/${svc}`)).data; await h.doctor.post(`/staff/finish/${q.serving[0].id}`, {}); const n = (await h.doctor.post(`/staff/next/${svc}`)).data; assert.equal(n.code, 'C001');
  await h.doctor.post(`/staff/tickets/${n.id}/absent`); v = (await p.get(`/t/${t.token}`)).data; assert.equal(v.state, 'waiting'); assert.ok(v.events.some(e => e.kind === 'missed'));
  await p.post(`/t/${t.token}/arrive`); await h.doctor.post(`/staff/next/${svc}`); await h.doctor.post(`/staff/tickets/${n.id}/absent`); assert.equal((await p.get(`/t/${t.token}`)).data.state, 'absent'); await s.close();
});
test('décaler, priorité confirmée par l’accueil, retard annoncé', async () => {
  const s = await boot(), h = await hospital(s), svc = h.services[0].id, p = s.client(), ids = [];
  const t = (await p.post(`/h/${h.slug}/tickets`, { service: svc })).data; for (let i = 0; i < 5; i++) ids.push((await h.desk.post('/staff/tickets', { service: svc, person: 'x' })).data);
  let v = (await p.post(`/t/${t.token}/postpone`)).data; assert.equal(v.plan.ahead, 3);
  const pr = (await s.client().post(`/h/${h.slug}/tickets`, { service: svc, priority: true })).data; assert.equal(pr.plan.ahead, 6, 'la priorité demandée à distance ne passe pas devant sans vérification');
  const row = (await h.desk.get(`/staff/queue/${svc}`)).data.waiting.find(x => x.code === pr.code); await h.desk.post(`/staff/tickets/${row.id}/priority`); assert.equal((await s.client().get(`/t/${pr.token}`)).data.plan.ahead, 2, 'jamais devant les deux prochains');
  const before = (await p.get(`/t/${t.token}`)).data.plan.at; await h.doctor.post(`/staff/delay/${svc}`, { minutes: 15 }); const after = (await p.get(`/t/${t.token}`)).data; assert.ok(after.plan.at - before > 14 * 60000); assert.ok(after.events.some(e => e.kind === 'delay')); await s.close();
});
test('SaaS : un hôpital ne voit jamais les données d’un autre', async () => {
  const s = await boot(), a = await hospital(s, 'Alpha'), b = await hospital(s, 'Beta'), svcA = a.services[0].id, tk = (await a.desk.post('/staff/tickets', { service: svcA, person: 'Secret' })).data, id = (await a.desk.get(`/staff/queue/${svcA}`)).data.waiting[0].id;
  assert.equal((await b.desk.get(`/staff/queue/${svcA}`)).status, 404); assert.equal((await b.desk.post('/staff/tickets', { service: svcA })).status, 404); assert.equal((await b.desk.post(`/staff/tickets/${id}/cancel`)).status, 404); assert.equal((await b.doctor.post(`/staff/next/${svcA}`)).status, 404); assert.equal((await b.admin.patch(`/admin/services/${svcA}`, { doctors: 9 })).status, 404); assert.equal((await b.admin.get(`/admin/stats?service=${svcA}`)).status, 404);
  const staffA = a.info.staff[0].id; assert.equal((await b.admin.post(`/admin/staff/${staffA}/reset`)).status, 404); assert.equal((await s.client().post(`/h/${b.slug}/tickets`, { service: svcA })).status, 404); assert.ok(tk.token);
  assert.equal((await s.client().get('/hospitals')).data.length, 0, 'un nouvel hôpital n’est pas public avant validation'); const o = s.client(); await o.post('/auth/login', { login: 'owner@dorek.test', password: 'owner-password' }); const list = (await o.get('/owner')).data; await o.post(`/owner/${list.find(x => x.slug === 'alpha').id}/list`); assert.deepEqual((await s.client().get('/hospitals')).data.map(x => x.slug), ['alpha']);
  await o.post(`/owner/${list.find(x => x.slug === 'beta').id}/suspend`); assert.equal((await b.desk.get('/staff/services')).status, 401); assert.equal((await s.client().get('/h/beta')).status, 404); await s.close();
});
test('rôles : chacun son espace', async () => {
  const s = await boot(), h = await hospital(s), anon = s.client(), svc = h.services[0].id, pat = s.client(); await pat.post('/auth/register', { login: '22111222', name: 'P', password: 'password-1' });
  assert.equal((await anon.get(`/staff/queue/${svc}`)).status, 401); assert.equal((await pat.get(`/staff/queue/${svc}`)).status, 403); assert.equal((await h.desk.get('/admin')).status, 403); assert.equal((await h.doctor.get('/admin/stats')).status, 403); assert.equal((await h.doctor.post('/staff/tickets', { service: svc })).status, 403); assert.equal((await h.admin.get('/owner')).status, 403); assert.equal((await h.admin.get('/me')).status, 403);
  await h.desk.post('/staff/tickets', { service: svc, person: 'x' }); const n = (await h.doctor.post(`/staff/next/${svc}`)).data; assert.equal((await h.desk.post(`/staff/file/${n.id}`)).status, 403, 'l’accueil n’ouvre pas un dossier médical');
  assert.equal((await h.doctor.post(`/staff/tickets/${n.id}/priority`)).status, 403); assert.equal((await anon.post('/auth/login', { login: 'x@y.zz', password: 'nope' })).status, 401);
  const r = await fetch(`${s.base}/auth/logout`, { method: 'POST' }); assert.equal(r.status, 403, 'écriture refusée sans l’en-tête Dorek'); await s.close();
});
test('dossier : consentement, journal d’accès, allergie bloquée, export, suppression', async () => {
  const s = await boot(), h = await hospital(s), svc = h.services[0].id, p = s.client(); await p.post('/auth/register', { login: 'leila@test.tn', name: 'Leïla', password: 'password-1', birthYear: 1985 }); await p.patch('/me', { health: { allergies: ['penicillin', 'bidon'], conditions: 'HTA', blood: 'A+' } });
  assert.deepEqual((await p.get('/me')).data.health.allergies, ['penicillin']); const t = (await p.post(`/h/${h.slug}/tickets`, { service: svc })).data; await p.post(`/t/${t.token}/arrive`); const n = (await h.doctor.post(`/staff/next/${svc}`)).data;
  await p.patch('/me', { consent: false }); assert.equal((await h.doctor.post(`/staff/file/${n.id}`)).data.refused, true); assert.equal((await p.get('/me')).data.log.length, 0); await p.patch('/me', { consent: true });
  const f = (await h.doctor.post(`/staff/file/${n.id}`)).data; assert.equal(f.health.blood, 'A+'); assert.equal((await p.get('/me')).data.log[0].action, 'open');
  const bad = await h.doctor.post(`/staff/finish/${n.id}`, { items: [{ name: 'Augmentin 1 g', days: 5 }] }); assert.equal(bad.status, 409); assert.equal(bad.data.allergy, 'penicillin'); assert.equal((await h.doctor.post(`/staff/finish/${n.id}`, { items: [{ name: 'Paracétamol', times: [480], days: 10 }] })).status, 200); assert.equal((await h.doctor.post(`/staff/file/${n.id}`)).status, 403, 'plus d’accès après la consultation');
  const rx = (await p.get('/me/prescriptions')).data; assert.equal(rx.list[0].items[0].left, 10); await p.post('/me/doses', { key: 'k', taken: true }); assert.deepEqual((await p.get('/me/prescriptions')).data.taken, ['k']);
  const e = (await p.get('/me/export')).data; assert.equal(e.health.conditions, 'HTA'); assert.ok(!JSON.stringify(e).includes('pass_hash')); assert.equal((await p.post('/me/delete', { password: 'faux' })).status, 401); assert.equal((await p.post('/me/delete', { password: 'password-1' })).status, 200); assert.equal((await p.get('/me')).status, 401); assert.equal((await s.db.one("SELECT count(*)::int AS n FROM prescriptions")).n, 0); await s.close();
});
test('rendez-vous : créneaux, rappels, et ticket créé tout seul le jour même', async () => {
  const s = await boot(), h = await hospital(s), svc = h.services[0].id, p = s.client(); await p.post('/auth/register', { login: '55123456', name: 'Ali', password: 'password-1', lang: 'fr' });
  const slots = (await p.get(`/h/${h.slug}/slots?service=${svc}`)).data; assert.ok(slots.length === 8 && !slots.some(d => d.day === '2027-01-14' || d.day === '2027-01-17'), 'ni jour férié ni dimanche'); const d = slots[1];
  assert.equal((await p.post('/me/appointments', { hospital: h.slug, service: svc, day: d.day, minute: d.minutes[0] })).status, 201); assert.equal((await p.post('/me/appointments', { hospital: h.slug, service: svc, day: '2027-01-17', minute: 540 })).status, 409);
  await s.core.tick(0); await s.core.tick(0); let out = await s.db.q('SELECT body FROM outbox'); assert.equal(out.length, 1); assert.match(out[0].body, /Rappel/); s.minutes(24 * 60); await s.core.tick(0); assert.equal((await s.db.q('SELECT 1 FROM outbox')).length, 2);
  s.clock.t = Date.parse(`${d.day}T00:00:00+01:00`) + (d.minutes[0] - 80) * 60000; await s.core.tick(0); await s.core.tick(0); const a = (await p.get('/me/appointments')).data; assert.ok(a[0].ticket); const v = (await p.get(`/t/${a[0].ticket}`)).data; assert.ok(v.plan.at >= a[0].at); assert.equal((await s.db.one('SELECT count(*)::int AS n FROM tickets')).n, 1); await s.close();
});
test('SMS : ticket, position, départ, annulation avec un téléphone simple', async () => {
  const s = await boot({ env: { SMS_INBOUND_KEY: 'k1' } }), h = await hospital(s); await s.db.q('UPDATE hospitals SET listed = true'); const c = s.client(), send = text => c.post('/sms/inbound?key=k1', { From: '+21622333444', Body: text }, { 'x-dorek': '' }), last = async () => (await s.db.one('SELECT body FROM outbox ORDER BY id DESC LIMIT 1')).body;
  assert.equal((await c.post('/sms/inbound?key=faux', { From: '22333444', Body: 'x' })).status, 403); await send('Dorek'); assert.match(await last(), /1 طب القلب|1 الطب العام/); await send('9'); assert.match(await last(), /لم نفهم/); await send('١'); assert.match(await last(), /أين تسكن/); await send('3'); assert.match(await last(), /أرسل 0/); await send('0'); assert.match(await last(), /قبلك|الخروج/); await send('5'); assert.equal((await s.db.one('SELECT place FROM tickets')).place, 'road'); await send('6'); assert.equal((await s.db.one('SELECT place FROM tickets')).place, 'room'); await send('9'); assert.equal((await s.db.one('SELECT state FROM tickets')).state, 'cancelled'); assert.ok(h); await s.close();
});
test('heures d’ouverture et saisies invalides', async () => {
  const s = await boot({ start: '2027-01-10T10:00:00+01:00' }), h = await hospital(s), svc = h.services[0].id, c = s.client(); const r = await c.post(`/h/${h.slug}/tickets`, { service: svc }); assert.equal(r.status, 409); assert.equal(r.data.error, 'closed'); s.clock.t = Date.parse('2027-01-11T09:00:00+01:00');
  for (const b of [{ phone: '123' }, { km: -4 }, { mode: 'avion' }, { lang: 'xx' }]) assert.equal((await c.post(`/h/${h.slug}/tickets`, { service: svc, ...b })).status, 400, JSON.stringify(b)); assert.equal((await c.get('/t/inconnu')).status, 404); assert.equal((await c.post('/auth/register', { login: 'a@b.co', name: 'A', password: 'court' })).data.error, 'password'); await h.admin.patch(`/admin/services/${svc}`, { open: false }); assert.equal((await c.post(`/h/${h.slug}/tickets`, { service: svc })).status, 409); await s.close();
});
test('deux médecins appellent en même temps : jamais la même personne', async () => {
  const s = await boot(), h = await hospital(s), svc = h.services[0].id; for (let i = 0; i < 6; i++) await h.desk.post('/staff/tickets', { service: svc, person: 'x' });
  const r = await Promise.all([1, 2, 3, 4].map(() => h.desk.post(`/staff/next/${svc}`))), codes = r.map(x => x.data.code); assert.equal(new Set(codes).size, 4); const mk = await Promise.all([1, 2, 3, 4, 5].map(() => s.client().post(`/h/${h.slug}/tickets`, { service: svc }))); assert.equal(new Set(mk.map(x => x.data.code)).size, 5, 'numéros uniques'); await s.close();
});
test('statistiques et export : justes et sans nom', async () => {
  const s = await boot(), h = await hospital(s), svc = h.services[0].id; for (let i = 0; i < 3; i++) await h.desk.post('/staff/tickets', { service: svc, person: 'NomSecret' }); for (let i = 0; i < 3; i++) { s.minutes(10); const n = (await h.doctor.post(`/staff/next/${svc}`)).data; s.minutes(5); await h.doctor.post(`/staff/finish/${n.id}`, {}); }
  const st = (await h.admin.get('/admin/stats?weeks=4')).data; assert.equal(st.total.n, 3); assert.equal(st.total.hall, 25); assert.equal(st.services[0].visit, 5); assert.ok(st.forecast.hours.length > 3); const csv = (await h.admin.get('/admin/export?weeks=4')).data; assert.equal(csv.trim().split('\n').length, 4); assert.ok(!csv.includes('NomSecret')); await s.close();
});
test('démonstration : la file avance toute seule et les actions sensibles sont bloquées', async () => {
  const s = await boot({ env: { DEMO: 'on' }, demoWeeks: 2 }); await s.core.tick(0); const c = s.client(), h = (await c.get('/h/demo')).data; assert.ok(h.services.every(x => x.waiting >= 5)); const t = (await c.post('/h/demo/tickets', { service: h.services[0].id, km: 8 })).data; let v; const ph = new Set();
  for (let i = 0; i < 200; i++) { s.clock.t += 5000; await s.core.tick(0); v = (await c.get(`/t/${t.token}`)).data; ph.add(v.phase); if (v.phase === 'go') await c.post(`/t/${t.token}/leave`); if (v.state === 'done') break; } assert.equal(v.state, 'done', [...ph].join()); for (const k of ['go', 'road', 'serving']) assert.ok(ph.has(k), k); assert.ok(v.events.some(e => e.kind === 'arrived'));
  const a = s.client(); await a.post('/auth/demo', { role: 'admin' }); assert.equal((await a.post('/admin/staff', { login: 'x@y.zz', role: 'admin', name: 'x' })).data.error, 'demo_locked'); assert.ok((await a.get('/admin/stats')).data.total.n > 300); const p = s.client(); await p.post('/auth/demo', { role: 'patient' }); assert.equal((await p.post('/me/delete', { password: 'x' })).status, 403); assert.equal((await p.get('/me/appointments')).data.length, 2);
  s.minutes(1440); const again = (await c.get('/h/demo')).data; assert.ok(again.services.every(x => x.waiting >= 5), 'le lendemain, le premier visiteur trouve une file pleine');
  const m = (await c.post('/h/demo/sms-demo', { from: 'abc', text: 'dorek', lang: 'fr' })).data; assert.match(m[0].body, /Choisissez le service/); await s.close();
});
test('propriétaire : le lien de création ne sert qu’une fois et refuse une mauvaise clé', async () => {
  const s = await boot({ env: { OWNER_LOGIN: '', OWNER_SETUP_KEY: 'cle-secrete' } }), c = s.client(), b = { login: 'moi@dorek.tn', password: 'password-1', name: 'Yosra' };
  assert.equal((await c.post('/owner-setup', { ...b, key: 'faux' })).status, 403); assert.equal((await c.post('/owner-setup', b)).status, 403); assert.equal((await c.post('/owner-setup', { ...b, key: 'cle-secrete' })).status, 201); assert.equal((await c.get('/owner')).status, 200);
  assert.equal((await s.client().post('/owner-setup', { ...b, login: 'autre@dorek.tn', key: 'cle-secrete' })).data.error, 'already_done'); await s.close();
  const t = await boot({ env: { OWNER_LOGIN: '' } }); assert.equal((await t.client().post('/owner-setup', { ...b, key: '' })).status, 403, 'sans clé configurée, la création est fermée'); await t.close();
});

test('page fermée : le serveur veille seul tant que quelqu’un attend une notification, puis s’arrête', async () => {
  const sent = [], s = await boot({ push: async () => ({ key: 'k', send: async (sub, body) => { sent.push(JSON.parse(body)); } }) }), h = await hospital(s), svc = h.services[0].id, p = s.client();
  await s.core.watchOver({ pause: 1 }); // personne n'attend : la veille s'arrête tout de suite
  const t = (await p.post(`/h/${h.slug}/tickets`, { service: svc, km: 20, lang: 'fr' })).data; assert.equal((await p.post('/push', { sub: { endpoint: 'https://ailleurs.example/1', keys: { p256dh: 'a', auth: 'b' } }, token: t.token })).status, 400, 'seuls les services de notification connus');
  assert.equal((await p.post('/push', { sub: { endpoint: 'https://fcm.googleapis.com/fcm/send/1', keys: { p256dh: 'a', auth: 'b' } }, token: t.token })).status, 200);
  let over = false; const w = s.core.watchOver({ pause: 1, span: 3 * 3600000 }).then(() => { over = true; }); // plus aucune requête à partir d'ici
  for (let i = 0; i < 400 && !sent.some(m => m.title === 'Partez maintenant'); i++) { if (i % 10 === 0) s.minutes(1); await new Promise(ok => setTimeout(ok, 5)); }
  assert.equal(sent.filter(m => m.title === 'Partez maintenant').length, 1); assert.equal(over, false);
  await p.post(`/t/${t.token}/cancel`); await w; assert.equal(over, true); await s.close();
});
