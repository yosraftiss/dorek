// Une seule interface pour deux moteurs : PostgreSQL (en ligne) ou PGlite (PostgreSQL embarqué, pour tester sans rien installer).
const wrap = query => {
  const q = async (text, params = []) => (await query(text, params)).rows;
  return { q, one: async (text, params) => (await q(text, params))[0] || null };
};
export function fromPglite(lite) {
  return { ...wrap((t, p) => lite.query(t, p)), exec: sql => lite.exec(sql), tx: fn => lite.transaction(t => fn(wrap((x, p) => t.query(x, p)))), close: () => lite.close() };
}
export async function openDb(url, dir) {
  if (!url) { const { PGlite } = await import('@electric-sql/pglite'); return fromPglite(dir ? new PGlite(dir) : new PGlite()); }
  const { default: pg } = await import('pg');
  const pool = new pg.Pool({ connectionString: url, max: 8, idleTimeoutMillis: 20000 });
  pool.on('error', e => console.error('Base de données :', e.message));
  return {
    ...wrap((t, p) => pool.query(t, p)), exec: sql => pool.query(sql), close: () => pool.end(),
    async tx(fn) {
      const c = await pool.connect();
      try { await c.query('BEGIN'); const r = await fn(wrap((t, p) => c.query(t, p))); await c.query('COMMIT'); return r; }
      catch (e) { await c.query('ROLLBACK').catch(() => {}); throw e; } finally { c.release(); }
    }
  };
}
