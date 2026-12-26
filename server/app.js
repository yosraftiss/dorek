import express from 'express';
import helmet from 'helmet';
import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { join, dirname } from 'node:path';
import { createCore } from './core.js';
import { HttpError } from './lib/http.js';

/** Clés des notifications du téléphone : dans l'environnement, sinon créées une fois et gardées dans la base. */
async function makePush(env, setting) {
  const { default: webpush } = await import('web-push');
  const keys = env.VAPID_PUBLIC ? { publicKey: env.VAPID_PUBLIC, privateKey: env.VAPID_PRIVATE } : JSON.parse(await setting('vapid', () => JSON.stringify(webpush.generateVAPIDKeys())));
  webpush.setVapidDetails(env.CONTACT || 'mailto:contact@dorek.example', keys.publicKey, keys.privateKey);
  return { key: keys.publicKey, send: (sub, body) => webpush.sendNotification(sub, body, { TTL: 900, urgency: 'high' }) };
}

export async function createApp({ db, env = process.env, secure = env.NODE_ENV === 'production', push = makePush, dist, ...rest }) {
  const core = await createCore({ db, env, secure, makePush: push, ...rest }), app = express(), api = express.Router();
  app.set('trust proxy', 1); app.disable('x-powered-by');
  app.use(helmet({ contentSecurityPolicy: { directives: { defaultSrc: ["'self'"], scriptSrc: ["'self'"], styleSrc: ["'self'", "'unsafe-inline'"], imgSrc: ["'self'", 'data:', 'blob:'], fontSrc: ["'self'"], connectSrc: ["'self'"], workerSrc: ["'self'"], upgradeInsecureRequests: secure ? [] : null } }, crossOriginEmbedderPolicy: false }));
  app.use((req, res, next) => { res.setHeader('Permissions-Policy', 'geolocation=(self), microphone=(self), camera=()'); next(); });
  app.use(express.json({ limit: '50kb' }), express.urlencoded({ extended: false, limit: '20kb' }));
  // Une autre page web ne peut pas agir à la place de la personne connectée : cet en-tête est obligatoire pour toute écriture.
  api.use((req, res, next) => { res.setHeader('Cache-Control', 'no-store'); if (!['GET', 'HEAD'].includes(req.method) && req.path !== '/sms/inbound' && req.path !== '/tick' && req.headers['x-dorek'] !== '1') return res.status(403).json({ error: 'forbidden' }); next(); });
  api.all('/tick', async (req, res) => { await core.background(); res.json({ ok: true }); }); // appelé par la tâche planifiée ; sans danger s'il est appelé trop souvent
  // Après une longue pause, la première demande attend que la file soit à jour ; ensuite, la mise à jour se fait à côté.
  const { now } = core.ctx; let fresh = 0;
  api.use(async (req, res, next) => { const run = core.background().then(() => { fresh = now(); }); if (now() - fresh > 300000) await run; next(); });
  core.register(api);
  api.use((req, res) => res.status(404).json({ error: 'not_found' }));
  app.use('/api', api);

  const web = dist || join(dirname(fileURLToPath(import.meta.url)), '..', 'dist');
  if (existsSync(join(web, 'index.html'))) {
    app.use('/assets', express.static(join(web, 'assets'), { immutable: true, maxAge: '1y', fallthrough: false }));
    app.use(express.static(web, { index: false, maxAge: '1h' }));
    app.use((req, res, next) => (req.method === 'GET' ? res.sendFile(join(web, 'index.html'), { headers: { 'Cache-Control': 'no-cache' } }) : next()));
  }
  app.use((err, req, res, next) => { // eslint-disable-line no-unused-vars
    if (err instanceof HttpError) return res.status(err.status).json({ error: err.code, ...err.extra });
    if (err.status && err.status < 500) return res.status(err.status).json({ error: 'invalid' });
    console.error(err); res.status(500).json({ error: 'server' });
  });
  return { app, core };
}
