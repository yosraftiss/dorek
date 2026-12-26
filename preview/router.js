// Un tout petit Express : juste ce que les routes de Dorek utilisent, pour faire tourner le serveur dans la page.
export function miniRouter() {
  const stack = []; let cookie = '';
  const add = (method, path, ...fns) => { const keys = [], re = new RegExp('^' + path.replace(/:(\w+)/g, (_, k) => { keys.push(k); return '([^/]+)'; }) + '$'); stack.push({ method, re, keys, fns }); };
  const r = { use: fn => stack.push({ fns: [fn] }), get: (...a) => add('GET', ...a), post: (...a) => add('POST', ...a), patch: (...a) => add('PATCH', ...a), delete: (...a) => add('DELETE', ...a) };
  async function call(method, url, body) {
    const u = new URL(url, 'http://x'), req = { method, path: u.pathname, query: Object.fromEntries(u.searchParams), body: body ? JSON.parse(JSON.stringify(body)) : {}, params: {}, headers: { cookie }, ip: '::1' };
    let done, code = 200; const out = new Promise(ok => { done = ok; }), res = { status(c) { code = c; return res; }, json(d) { done({ code, data: d === undefined ? null : JSON.parse(JSON.stringify(d)) }); }, send(d) { done({ code, data: d }); }, setHeader(k, v) { if (k === 'Set-Cookie') cookie = v.split(';')[0]; } };
    (async () => { for (const l of stack) { if (l.re) { if (l.method !== method) continue; const m = l.re.exec(u.pathname); if (!m) continue; req.params = Object.fromEntries(l.keys.map((k, i) => [k, decodeURIComponent(m[i + 1])])); } for (const fn of l.fns) { let next = false; await fn(req, res, () => { next = true; }); if (!next) return; } } done({ code: 404, data: { error: 'not_found' } }); })().catch(e => { if (!e.status) console.error(e); done({ code: e.status || 500, data: { error: e.code || 'server', ...e.extra } }); });
    return out;
  }
  return { r, call };
}
