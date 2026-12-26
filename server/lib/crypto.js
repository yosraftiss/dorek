import { randomBytes, createHash, scrypt, timingSafeEqual, createCipheriv, createDecipheriv } from 'node:crypto';
import { promisify } from 'node:util';
const derive = promisify(scrypt);

export const newId = () => randomBytes(9).toString('base64url');
export const newToken = () => randomBytes(24).toString('base64url');
export const sha256 = async s => createHash('sha256').update(s).digest('hex');
export async function hashPassword(p) { const salt = randomBytes(16); return `${salt.toString('hex')}:${(await derive(p, salt, 64)).toString('hex')}`; }
export async function checkPassword(p, stored) {
  const [salt, hash] = String(stored).split(':'); if (!hash) return false;
  return timingSafeEqual(Buffer.from(hash, 'hex'), await derive(p, Buffer.from(salt, 'hex'), 64));
}
/** Chiffrement des données de santé (AES-256-GCM). key = 64 caractères hexadécimaux. */
export function makeVault(key) {
  const k = Buffer.from(key, 'hex'); if (k.length !== 32) throw new Error('DATA_KEY doit contenir 64 caractères hexadécimaux');
  return {
    async seal(value) { const iv = randomBytes(12), c = createCipheriv('aes-256-gcm', k, iv), d = Buffer.concat([c.update(JSON.stringify(value), 'utf8'), c.final()]); return Buffer.concat([iv, c.getAuthTag(), d]).toString('base64'); },
    async open(text) { if (!text) return null; const b = Buffer.from(text, 'base64'), d = createDecipheriv('aes-256-gcm', k, b.subarray(0, 12)); d.setAuthTag(b.subarray(12, 28)); return JSON.parse(Buffer.concat([d.update(b.subarray(28)), d.final()]).toString('utf8')); }
  };
}
export const newKey = () => randomBytes(32).toString('hex');
