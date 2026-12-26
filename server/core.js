// Assemble Dorek : base, file d'attente, alertes, routes. Indépendant d'Express, donc facile à tester.
import { migrate } from './schema.js';
import { makeQueue } from './queue.js';
import { makeNotifier, makeSms, makeWatcher } from './notify.js';
import { makeSmsMenu } from './sms.js';
import { makeAuth } from './auth.js';
import { makeDemo } from './demo.js';
import { makeVault, newKey, newId } from './lib/crypto.js';
import { limiter } from './lib/http.js';
import { dayOf } from '../shared/i18n.js';
import publicRoutes from './routes/public.js';
import accountRoutes from './routes/account.js';
import staffRoutes from './routes/staff.js';
import adminRoutes from './routes/admin.js';
import nourRoutes from './routes/nour.js';

export async function createCore({ db, env = {}, now = Date.now, makePush = null, secure = false, demoWeeks = 8, log = console.log }) {
  await migrate(db);
  /** Un réglage généré une seule fois et gardé dans la base. */
  const setting = async (key, make) => { const s = await db.one('SELECT value FROM settings WHERE key = $1', [key]); if (s) return s.value; await db.q('INSERT INTO settings (key, value) VALUES ($1,$2) ON CONFLICT DO NOTHING', [key, await make()]); return (await db.one('SELECT value FROM settings WHERE key = $1', [key])).value; };
  if (!env.DATA_KEY && secure) log('Attention : DATA_KEY absente. La clé de chiffrement est gardée dans la base ; mettez-la dans une variable secrète avant de vrais patients.');
  const vault = makeVault(env.DATA_KEY || (await setting('data_key', newKey)));
  const p = makePush ? await makePush(env, setting) : null, sendRaw = makeSms(env);
  const ctx = { db, env, now, vault, limit: limiter(), auth: makeAuth({ db, secure }), pushKey: p?.key };
  const { notify, sendSms, sendPush } = makeNotifier({ db, now, push: p?.send, sms: (to, body) => (to.startsWith('demo:') ? 'simulated' : sendRaw(to, body)) });
  ctx.queue = makeQueue({ db, now, notify }); Object.assign(ctx, { notify, sendPush, sms: { key: env.SMS_INBOUND_KEY, menu: makeSmsMenu({ db, now, queue: ctx.queue }), send: sendSms } });
  const watch = makeWatcher({ db, now, queue: ctx.queue, notify, sendPush, sendSms, vault }), demo = makeDemo({ db, now, queue: ctx.queue, vault, weeks: demoWeeks }); ctx.demo = env.DEMO === 'off' ? null : demo;
  if (env.DEMO !== 'off') await demo.seed();
  if (env.OWNER_LOGIN && env.OWNER_PASSWORD) { const l = ctx.auth.login(env.OWNER_LOGIN); if (!(await db.one('SELECT 1 FROM users WHERE login = $1', [l]))) await db.q("INSERT INTO users (id, role, name, login, pass_hash) VALUES ($1,'owner','Dorek',$2,$3)", [newId(), l, await ctx.auth.hash(env.OWNER_PASSWORD)]); }

  /** Un passage au plus toutes les 5 secondes, même avec plusieurs serveurs : la base sert de verrou. */
  async function tick(every = 5000) {
    const t = now(), r = await db.one("WITH old AS (SELECT value FROM settings WHERE key = 'tick') INSERT INTO settings (key, value) VALUES ('tick', $1) ON CONFLICT (key) DO UPDATE SET value = $1 WHERE settings.value::float8 <= $2 RETURNING (SELECT value FROM old) AS prev", [String(t), t - every]);
    if (!r) return false; const since = r.prev ? +r.prev : 0; if (env.DEMO !== 'off') await demo.step(since); await watch(since || t - 60000); return true;
  }
  let running = null;
  const background = () => { running ||= tick().catch(e => log('Surveillance :', e.message)).finally(() => { running = null; }); return running; };
  /** Une veille : tant qu'une personne attend une alerte (notification ou SMS), on repasse toutes les 10 secondes, même si plus personne n'a la page ouverte.
   *  Chaque visite la prolonge de 14 minutes ; au-delà, la tâche planifiée prend le relais. */
  const awaited = () => db.one("SELECT 1 FROM tickets t WHERE t.state = 'waiting' AND t.day = $1 AND (t.phone NOT LIKE 'demo:%' OR EXISTS (SELECT 1 FROM push_subs p WHERE p.ticket_id = t.id)) LIMIT 1", [dayOf(now())]);
  let vigil = null, until = 0;
  const watchOver = ({ pause = 10000, span = 14 * 60000 } = {}) => {
    until = now() + span;
    vigil ||= (async () => { await background(); while (now() < until && await awaited()) { await new Promise(ok => setTimeout(ok, pause)); await background(); } })().catch(e => log('Veille :', e.message)).finally(() => { vigil = null; });
    return vigil;
  };
  const register = r => { r.use(ctx.auth.attach); for (const f of [publicRoutes, accountRoutes, staffRoutes, adminRoutes, nourRoutes]) f(r, ctx); };
  return { ctx, register, tick, background, watchOver };
}
