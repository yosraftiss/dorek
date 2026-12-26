import { openDb } from './db.js';
import { createApp } from './app.js';

const { DATABASE_URL, PORT = 3000, DATA_DIR = './data' } = process.env;
const db = await openDb(DATABASE_URL, DATABASE_URL ? null : DATA_DIR);
const { app, core } = await createApp({ db });
app.listen(PORT, () => console.log(`Dorek est prêt : http://localhost:${PORT}  (base : ${DATABASE_URL ? 'PostgreSQL' : 'embarquée, dossier ' + DATA_DIR})`));
setInterval(core.background, 5000);
process.on('SIGTERM', async () => { await db.close(); process.exit(0); });
