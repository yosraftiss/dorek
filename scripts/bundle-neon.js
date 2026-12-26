// Prépare la version en ligne : build/fn (serveur en un fichier + interface), build/dorek.zip pour Neon Functions,
// et build/release (paquet compressé + empreinte) que le lanceur deploy/launcher.mjs télécharge.
import { build } from 'esbuild';
import { cpSync, mkdirSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { brotliCompressSync, constants } from 'node:zlib';
import { createHash } from 'node:crypto';

rmSync('build/fn', { recursive: true, force: true }); rmSync('build/release', { recursive: true, force: true }); mkdirSync('build/fn', { recursive: true }); mkdirSync('build/release', { recursive: true });
await build({ entryPoints: ['server/neon.js'], outfile: 'build/fn/index.mjs', bundle: true, minify: true, platform: 'node', target: 'node24', format: 'esm', external: ['@electric-sql/pglite', 'pg-native'], alias: { 'iconv-lite': './scripts/iconv-utf8.cjs' }, legalComments: 'none',
  banner: { js: "import{createRequire as ___cr}from'module';import{fileURLToPath as ___f}from'url';import{dirname as ___d}from'path';const require=___cr(import.meta.url);const __filename=___f(import.meta.url);const __dirname=___d(__filename);" } });
cpSync('dist', 'build/fn/dist', { recursive: true });

const walk = p => readdirSync('build/fn/' + p).flatMap(f => { const q = p ? `${p}/${f}` : f; return statSync('build/fn/' + q).isDirectory() ? walk(q) : [q]; });
const files = walk(''), bodies = files.map(f => readFileSync('build/fn/' + f)), head = Buffer.from(JSON.stringify(files.map((f, i) => [f, bodies[i].length]))), size = Buffer.alloc(4); size.writeUInt32BE(head.length);
const packed = brotliCompressSync(Buffer.concat([size, head, ...bodies]), { params: { [constants.BROTLI_PARAM_QUALITY]: 11, [constants.BROTLI_PARAM_LGWIN]: 24 } }), sha256 = createHash('sha256').update(packed).digest('hex');
writeFileSync('build/release/dorek.br', packed); writeFileSync('build/release/version.json', JSON.stringify({ sha256, size: packed.length }) + '\n');
writeFileSync('build/release/README.md', 'Paquet construit automatiquement après les tests. Ne pas modifier à la main.\n');
console.log(`Paquet : ${Math.round(packed.length / 1024)} Ko, ${sha256.slice(0, 12)}`);
