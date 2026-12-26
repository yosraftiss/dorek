import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { fileURLToPath } from 'node:url';
import { gzipSync } from 'node:zlib';
import { readFileSync, rmSync, writeFileSync, mkdirSync } from 'node:fs';

const here = p => fileURLToPath(new URL(p, import.meta.url)), eng = here('../node_modules/@electric-sql/pglite/dist/'), gz = f => gzipSync(readFileSync(eng + f), { level: 9 }).toString('base64');
const files = [['wasm', 'pglite.wasm'], ['initdb', 'initdb.wasm'], ['data', 'pglite.data']].map(([kind, f]) => ({ kind, file: `engine/${kind}.txt`, text: gz(f) }));
process.env.VITE_PARTS = JSON.stringify(files.map(({ kind, file, text }) => ({ kind, file, size: text.length })));
export default defineConfig({
  root: here('.'), base: './',
  plugins: [react(), { name: 'dorek-preview', enforce: 'pre',
    resolveId: id => (id.endsWith('lib/crypto.js') ? here('./crypto.js') : id === 'pg' ? '\0pg' : null), load: id => (id === '\0pg' ? 'export default {}' : null),
    closeBundle() { mkdirSync(here('../build/preview/engine'), { recursive: true }); for (const f of files) writeFileSync(here('../build/preview/' + f.file), f.text); for (const f of ['pglite.wasm', 'initdb.wasm', 'pglite.data']) rmSync(here('../build/preview/assets/' + f), { force: true }); rmSync(here('../build/preview/js/__vite-browser-external.js'), { force: true }); } }],
  build: { outDir: here('../build/preview'), emptyOutDir: true, assetsInlineLimit: 0, target: 'es2022', rollupOptions: { output: { entryFileNames: 'js/app.js', chunkFileNames: 'js/[name].js', assetFileNames: 'assets/[name][extname]' } } },
  define: { 'process.env': {} }
});
