// L'adaptateur Neon : le serveur doit rester éveillé dès qu'une personne demande une alerte, même si elle ferme la page juste après.
import test from 'node:test';
import assert from 'node:assert/strict';

test('Neon : après « prévenez-moi », la dernière demande garde le serveur éveillé, puis le libère', async () => {
  delete process.env.DATABASE_URL; const jobs = []; globalThis.NEON_REQUEST_CONTEXT = { waitUntil: p => jobs.push(p) };
  const app = (await import('../server/neon.js')).default, call = async (method, path, body) => { const r = await app.fetch(new Request('https://dorek.test/api' + path, { method, headers: { 'x-dorek': '1', 'content-type': 'application/json' }, body: body && JSON.stringify(body) })); return { status: r.status, data: await r.json() }; };
  const pending = async p => (await Promise.race([p.then(() => 'fini'), new Promise(ok => setTimeout(ok, 1500, 'veille'))])) === 'veille';
  const h = (await call('GET', '/h/demo')).data, t = (await call('POST', '/h/demo/tickets', { service: h.services[0].id, km: 8, lang: 'fr' })).data;
  assert.equal(await pending(Promise.all(jobs)), false, 'personne n’attend d’alerte : le serveur peut dormir');
  const n = jobs.length; assert.equal((await call('POST', `/t/${t.token}/phone`, { phone: '20 000 000' })).status, 200); assert.equal(jobs.length, n + 1);
  assert.equal(await pending(jobs[n]), true, 'une alerte est attendue : le serveur veille');
  await call('POST', `/t/${t.token}/cancel`); await Promise.all(jobs);
});
