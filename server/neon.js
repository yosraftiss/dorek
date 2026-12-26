// Entrée pour Neon Functions : la plateforme appelle fetch(request). On garde la même application Express, écoutée en interne.
import { createServer } from 'node:http';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { waitUntil } from '@neon/functions';
import { openDb } from './db.js';
import { createApp } from './app.js';

const ready = (async () => {
  const db = await openDb(process.env.DATABASE_URL);
  const { app, core } = await createApp({ db, secure: true, dist: join(dirname(fileURLToPath(import.meta.url)), 'dist') });
  const server = createServer(app); await new Promise(ok => server.listen(0, '127.0.0.1', ok)); server.unref();
  return { core, base: `http://127.0.0.1:${server.address().port}` };
})();
const SKIP = new Set(['host', 'connection', 'content-length', 'transfer-encoding', 'accept-encoding']);

export default {
  async fetch(request) {
    const { base, core } = await ready, url = new URL(request.url), headers = new Headers();
    for (const [k, v] of request.headers) if (!SKIP.has(k)) headers.set(k, v);
    headers.set('x-forwarded-proto', 'https');
    const body = ['GET', 'HEAD'].includes(request.method) ? undefined : await request.arrayBuffer();
    const res = await fetch(base + url.pathname + url.search, { method: request.method, headers, body, redirect: 'manual' });
    if (url.pathname.startsWith('/api/')) waitUntil(core.watchOver()); // après la réponse, donc après l'enregistrement : le serveur reste éveillé tant que quelqu'un attend une alerte
    return res;
  }
};
