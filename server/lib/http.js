// Petits outils pour les routes : erreurs, validation, limite de débit.
export class HttpError extends Error { constructor(status, code, extra) { super(code); this.status = status; this.code = code; this.extra = extra; } }
export const fail = (status, code, extra) => { throw new HttpError(status, code, extra); };
export const str = (v, max = 80) => String(v ?? '').replace(/[\u0000-\u001f\u007f]/g, ' ').trim().slice(0, max);
export const need = (v, code) => (v || v === 0 ? v : fail(400, code));
export const int = (v, min, max, code = 'invalid') => { const n = Number(v); return Number.isFinite(n) && n >= min && n <= max ? Math.round(n) : fail(400, code); };
export const num = (v, min, max, code = 'invalid') => { const n = Number(v); return v !== '' && v !== null && Number.isFinite(n) && n >= min && n <= max ? n : fail(400, code); };
export const oneOf = (v, list, code = 'invalid') => (list.includes(v) ? v : fail(400, code));
/** Numéro tunisien : 8 chiffres, avec ou sans +216. */
export function phone(v) { const d = String(v ?? '').replace(/[\s.\-()]/g, ''); if (!d) return null; const m = d.match(/^(?:\+216|00216|216)?([2-9]\d{7})$/); return m ? `+216${m[1]}` : fail(400, 'phone'); }
export function limiter() {
  const hits = new Map();
  return (max, seconds, name) => (req, res, next) => {
    const k = `${name}:${req.ip}`, now = Date.now(), h = (hits.get(k) || []).filter(t => now - t < seconds * 1000);
    if (h.length >= max) return res.status(429).json({ error: 'slow_down' });
    h.push(now); hits.set(k, h); if (hits.size > 5000) hits.clear(); next();
  };
}
