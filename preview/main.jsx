// Aperçu sans serveur : la même interface et le même code serveur, avec PostgreSQL (PGlite) dans la page.
import { createRoot } from 'react-dom/client';
import { MemoryRouter } from 'react-router-dom';
import { PGlite } from '@electric-sql/pglite';
import { fromPglite } from '../server/db.js';
import { createCore } from '../server/core.js';
import { miniRouter } from './router.js';
import { ApiError } from '../client/src/lib/api.js';
import { useCustomVoice } from '../client/src/lib/voice.js';
import App from '../client/src/app.jsx';
import '../client/src/fonts.css';
import '../client/src/styles.css';
import './preview.css';

const $ = id => document.getElementById(id), bar = p => { $('bootbar').style.width = p + '%'; };
const PARTS = import.meta.env.VITE_PARTS ? JSON.parse(import.meta.env.VITE_PARTS) : null;
async function bytes() { // moteur de base de données, compressé et découpé en fichiers
  let got = 0; const size = PARTS.reduce((a, p) => a + p.size, 0), out = await Promise.all(PARTS.map(async p => { const r = await fetch(p.file); if (!r.ok) throw new Error(p.file + ' ' + r.status); const reader = r.body.getReader(), chunks = []; for (;;) { const { done, value } = await reader.read(); if (done) break; chunks.push(value); got += value.length; bar(4 + Math.min(76, (76 * got) / size)); } return new Blob(chunks).text(); }));
  const load = async kind => { const bin = atob(PARTS.map((p, i) => (p.kind === kind ? out[i].trim() : '')).join('')), a = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) a[i] = bin.charCodeAt(i); return new Response(new Blob([a]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer(); };
  return { wasm: await load('wasm'), initdb: await load('initdb'), data: await load('data') };
}
async function boot() {
  const b = await bytes(); bar(84);
  const lite = await PGlite.create({ pgliteWasmModule: await WebAssembly.compile(b.wasm), initdbWasmModule: await WebAssembly.compile(b.initdb), fsBundle: new Blob([b.data]) }); bar(92);
  const db = fromPglite(lite), core = await createCore({ db, env: { DEMO: 'on' }, demoWeeks: 6 }), { r, call } = miniRouter(); core.register(r); await core.tick(0); bar(100); setInterval(core.background, 5000);
  globalThis.__DOREK_API__ = async (m, p, body) => { const { code, data } = await call(m, p, body); if (code >= 400) throw new ApiError(data?.error || 'server', data); return data; };
  createRoot($('root')).render(<MemoryRouter><App /></MemoryRouter>);
  globalThis.claude?.use?.('tts').then(t => { if (t) useCustomVoice({ speak: (x, language) => t.speak(x, { language }).catch(() => {}), stop: () => t.stop() }); }).catch(() => {});
}
boot().catch(e => { console.error(e); $('bootmsg').textContent = 'لم يعمل المستشفى التجريبي هنا. L’aperçu n’a pas pu démarrer. (' + e.message + ')'; });
