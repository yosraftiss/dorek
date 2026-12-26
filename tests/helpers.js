import { openDb } from '../server/db.js';
import { createApp } from '../server/app.js';

/** Base neuve pour chaque test : PGlite, ou un vrai PostgreSQL si TEST_DATABASE_URL est donné (base créée puis supprimée). */
async function freshDb() {
  const url = process.env.TEST_DATABASE_URL; if (!url) return openDb(null);
  const root = await openDb(url), name = 'dorek_test_' + Math.random().toString(36).slice(2, 10); await root.exec(`CREATE DATABASE ${name}`); const u = new URL(url); u.pathname = '/' + name; const db = await openDb(u.href), end = db.close;
  db.close = async () => { await end(); await root.exec(`DROP DATABASE ${name} WITH (FORCE)`); await root.close(); }; return db;
}
/** Un vrai serveur en mémoire, avec une horloge que le test fait avancer. */
export async function boot({ env = {}, start = '2027-01-11T09:00:00+01:00', push = null, ...rest } = {}) {
  const db = await freshDb(), clock = { t: Date.parse(start) };
  const { app, core } = await createApp({ db, env: { DEMO: 'off', OWNER_LOGIN: 'owner@dorek.test', OWNER_PASSWORD: 'owner-password', ...env }, secure: false, push, now: () => clock.t, dist: '/nowhere', log: () => {}, ...rest });
  const server = await new Promise(ok => { const s = app.listen(0, '127.0.0.1', () => { s.unref(); ok(s); }); }), base = `http://127.0.0.1:${server.address().port}/api`;
  /** Un navigateur : garde son cookie. */
  const client = () => { let cookie = ''; const call = async (method, path, body, headers = {}) => { const r = await fetch(base + path, { method, headers: { 'x-dorek': '1', 'content-type': 'application/json', cookie, ...headers }, body: body && JSON.stringify(body) }); const c = r.headers.get('set-cookie'); if (c) cookie = c.split(';')[0]; const text = await r.text(); let data = text; try { data = JSON.parse(text); } catch {} return { status: r.status, data, headers: r.headers }; }; return { get: p => call('GET', p), post: (p, b = {}, h) => call('POST', p, b, h), patch: (p, b) => call('PATCH', p, b), del: p => call('DELETE', p), cookie: () => cookie }; };
  return { db, core, clock, client, base, minutes: n => { clock.t += n * 60000; }, close: async () => { server.closeAllConnections(); await new Promise(ok => server.close(ok)); await db.close(); } };
}
/** Crée un hôpital avec un médecin et une réception ; renvoie les clients connectés. */
export async function hospital(s, name = 'Hopital Test', letters = ['G', 'C']) {
  const tag = name.toLowerCase().replace(/\W/g, ''), admin = s.client(), r = await admin.post('/hospitals', { nameFr: name, nameAr: 'مستشفى', city: 'Sousse', name: 'Admin', login: `admin@${tag}.tn`, password: 'password-1', services: letters }); if (r.status !== 201) throw new Error(JSON.stringify(r.data));
  const info = (await admin.get('/admin')).data, make = async (role, service) => { const a = (await admin.post('/admin/staff', { name: role, login: `${role}@${tag}.tn`, role, service })).data, c = s.client(); const l = await c.post('/auth/login', { login: a.login, password: a.password }); if (l.status !== 200) throw new Error(JSON.stringify(l.data)); return c; };
  return { slug: r.data.slug, admin, info, services: info.services, doctor: await make('doctor', info.services[0].id), desk: await make('reception') };
}
