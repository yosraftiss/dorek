// Lance le serveur (port 3000) et l'interface avec rechargement automatique (port 5173).
import { spawn } from 'node:child_process';
const run = (cmd, args) => spawn(cmd, args, { stdio: 'inherit', shell: process.platform === 'win32' });
const all = [run('node', ['--watch-path=server', '--watch-path=shared', 'server/index.js']), run('npx', ['vite'])];
process.on('SIGINT', () => { all.forEach(p => p.kill()); process.exit(); });
