// L'hôpital de démonstration : personnes inventées, temps dix fois plus rapide, file qui avance toute seule.
// Rien ici ne touche les vrais hôpitaux.
import { SERVICES } from '../shared/catalog.js';
import { travelMin, NOSHOW } from '../shared/estimate.js';
import { dayOf, addDays, weekday, isHoliday, atTunis } from '../shared/i18n.js';
import { newId, newToken, hashPassword } from './lib/crypto.js';

const NAMES = ['منية ب.', 'حبيب ز.', 'سنية ت.', 'رضا م.', 'نجوى ك.', 'علي ف.', 'هدى س.', 'مراد ل.', 'زينب غ.', 'كمال ن.', 'سعاد ج.', 'أنور ح.', 'ريم د.', 'صالح ع.', 'وفاء ر.', 'نبيل ش.', 'عائشة و.', 'فتحي ق.', 'إيمان خ.', 'توفيق ص.'];
const PREP = { C: ['دفتر العلاج، آخر تخطيط للقلب', 'carnet de soins, dernier ECG', 'care booklet, last ECG'], P: ['دفتر التلاقيح، بطاقة علاج الولي', 'carnet de vaccination, carte de soins du parent', 'vaccination booklet, parent’s care card'], O: ['النظارات الحالية، مرافق', 'lunettes actuelles, un accompagnateur', 'current glasses, someone to go with you'], G: ['دفتر العلاج', 'carnet de soins', 'care booklet'], R: ['طلب الأشعة، الصور القديمة', 'demande de radio, anciens clichés', 'X-ray request, earlier images'], D: ['دفتر العلاج', 'carnet de soins', 'care booklet'] };
const HOURS = [1.5, 1.45, 1.15, 0.85, 0.55, 0.3], DOW = [0, 1.4, 1.1, 0.95, 0.95, 1.05, 0.6], BASE = { C: 6, O: 9, P: 11, G: 13, R: 4, D: 3 };
const rng = s => () => { s = (s + 0x6d2b79f5) | 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t ^= t + Math.imul(t ^ (t >>> 7), 61 | t); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };

export function makeDemo({ db, now, queue, vault, weeks = 8 }) {
  const find = () => db.one("SELECT * FROM hospitals WHERE slug = 'demo'");

  async function seed() {
    if (await find()) return;
    const h = newId(), ids = {}, pass = await hashPassword(newToken()), t = now(), today = dayOf(t);
    await db.q("INSERT INTO hospitals (id, slug, name_ar, name_fr, name_en, city, lat, lng, listed, demo, scale, buffer_min) VALUES ($1,'demo','المستشفى النموذجي (تجربة)','Hôpital pilote (démo)','Pilot hospital (demo)','Sousse',35.8256,10.6084,true,true,10,10)", [h]);
    for (const [i, s] of SERVICES.filter(x => BASE[x.letter]).entries()) { ids[s.letter] = newId(); await db.q('INSERT INTO services (id, hospital_id, letter, icon, name_ar, name_fr, name_en, avg_min, doctors, room, position, prep_ar, prep_fr, prep_en) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14)', [ids[s.letter], h, s.letter, s.icon, ...s.name, s.avg, s.doctors, s.room, i, ...PREP[s.letter]]); }
    const user = async (role, name, extra = {}) => { const id = newId(); await db.q('INSERT INTO users (id, hospital_id, service_id, role, name, login, pass_hash) VALUES ($1,$2,$3,$4,$5,$6,$7)', [id, h, extra.service || null, role, name, `${role}@demo.dorek`, pass]); return id; };
    await user('doctor', 'د. إيناس الغربي', { service: ids.C }); await user('reception', 'سامي'); await user('admin', 'هالة');
    await history(h, ids);
  }
  /** Un compte patient neuf pour chaque visiteur de la démo : personne ne voit ce qu'un autre a écrit. */
  async function newPatient() {
    const h = await find(), t = now(), today = dayOf(t), ids = Object.fromEntries((await db.q('SELECT letter, id FROM services WHERE hospital_id = $1', [h.id])).map(s => [s.letter, s.id])), doc = (await db.one("SELECT id FROM users WHERE login = 'doctor@demo.dorek'")).id, p = newId(), kid = newId();
    await db.q("DELETE FROM users WHERE login LIKE 'patient-%@demo.dorek' AND created_at < $1", [new Date(t - 86400000)]);
    await db.q("INSERT INTO users (id, role, name, login, pass_hash, birth_year, health_enc, created_at) VALUES ($1,'patient','ليلى بن صالح',$2,'x',1985,$3,$4)", [p, `patient-${p.toLowerCase()}@demo.dorek`, await vault.seal({ allergies: ['penicillin'], conditions: 'ارتفاع ضغط الدم منذ 2023', blood: 'A+' }), new Date(t)]);
    await db.q("INSERT INTO family (id, user_id, name, birth_year) VALUES ($1,$2,'آدم',2020), ($3,$2,'فاطمة',1958)", [kid, p, newId()]);
    const next = n => { let d = addDays(today, n); while (weekday(d) === 0 || isHoliday(d)) d = addDays(d, 1); return d; };
    for (const [l, d, m, who, f] of [['P', next(1), 630, 'آدم', kid], ['C', next(6), 540, 'ليلى بن صالح', null]]) await db.q('INSERT INTO appointments (id, hospital_id, service_id, user_id, family_id, person, day, minute, created_at) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9)', [newId(), h.id, ids[l], p, f, who, d, m, new Date(t)]);
    await db.q('INSERT INTO prescriptions (id, hospital_id, user_id, doctor_id, doctor, person, code, items_enc, at) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9)', [newId(), h.id, p, doc, 'د. إيناس الغربي', 'ليلى بن صالح', `RX-${newId().slice(0, 8)}`, await vault.seal([{ name: 'Amlodipine 5 mg', how: 'حبة كل صباح / 1 comprimé le matin', times: [480], days: 30 }, { name: 'Atorvastatine 10 mg', how: 'حبة كل مساء / 1 comprimé le soir', times: [1200], days: 30 }]), new Date(t - 24 * 86400000)]);
    await db.q("INSERT INTO access_log (hospital_id, user_id, actor_id, actor, action, at) VALUES ($1,$2,$3,'د. إيناس الغربي','open',$4), ($1,$2,$3,'د. إيناس الغربي','rx',$5)", [h.id, p, doc, new Date(t - 24 * 86400000 - 600000), new Date(t - 24 * 86400000)]);
    return p;
  }
  /** Historique simulé pour le tableau BI : l'attente en salle baisse quand la part de tickets à distance augmente. */
  async function history(h, ids) {
    const r = rng(77), today = dayOf(now()), rows = [], D = weeks * 7;
    for (let k = D; k >= 1; k--) {
      const day = addDays(today, -k), w = (D - k) / D; if (weekday(day) === 0) continue;
      for (const s of SERVICES.filter(x => ids[x.letter])) { let n = 0; HOURS.forEach((f, i) => { const c = Math.max(0, Math.round(BASE[s.letter] * f * DOW[weekday(day)] * (0.75 + r() * 0.5))); for (let j = 0; j < c; j++) {
        n++; const remote = r() < 0.12 + w * 0.6, total = (34 + (s.avg * 5) / s.doctors) * (0.7 + 0.5 * f) * (0.75 + r() * 0.5), hall = remote ? Math.min(total, 8 + r() * 14) : total, at = atTunis(day, 480 + i * 60 + r() * 60), absent = r() < 0.15 - w * 0.09, visit = s.avg * (0.55 + r() * 0.9), err = (r() - 0.5) * 2 * (22 - w * 13);
        rows.push([newId(), 'sim-' + newToken(), ids[s.letter], day, n, s.letter + String(n).padStart(3, '0'), absent ? 'absent' : 'done', remote ? (r() < 0.8 ? 'app' : 'sms') : r() < 0.5 ? 'desk' : 'kiosk', at, absent ? null : at + (total - hall) * 60000, absent ? null : at + total * 60000, at + (total + err) * 60000, absent ? null : at + (total + visit) * 60000]);
      } }); }
    }
    for (let i = 0; i < rows.length; i += 400) { const c = rows.slice(i, i + 400), col = k => c.map(x => x[k]), iso = k => c.map(x => (x[k] ? new Date(x[k]).toISOString() : null));
      await db.q(`INSERT INTO tickets (id, token, hospital_id, service_id, day, num, code, state, place, sort, channel, created_at, arrived_at, called_at, predicted_at, finished_at) SELECT a, b, $1, c, d, e, f, g, 'room', e, i, j::timestamptz, k::timestamptz, l::timestamptz, m::timestamptz, n::timestamptz FROM unnest($2::text[],$3::text[],$4::text[],$5::text[],$6::int[],$7::text[],$8::text[],$9::text[],$10::text[],$11::text[],$12::text[],$13::text[],$14::text[]) AS u(a,b,c,d,e,f,g,i,j,k,l,m,n)`, [h, col(0), col(1), col(2), col(3), col(4), col(5), col(6), col(7), iso(8), iso(9), iso(10), iso(11), iso(12)]); }
  }

  const hash = s => { let x = 7; for (const c of s) x = (x * 31 + c.charCodeAt(0)) % 9973; return x / 9973; };
  async function person(s, place) {
    const r = Math.random, t = await queue.create(s.id, { force: true, quiet: true, channel: ['app', 'app', 'app', 'sms', 'kiosk', 'desk'][Math.floor(r() * 6)], person: NAMES[Math.floor(r() * NAMES.length)], birthYear: s.letter === 'P' ? 2013 + Math.floor(r() * 12) : 1945 + Math.floor(r() * 58), km: 2 + Math.round(r() * 22), mode: r() < 0.55 ? 'car' : 'bus' });
    await db.q("UPDATE tickets SET token = 'sim-' || token, place = COALESCE($2, place), arrived_at = CASE WHEN COALESCE($2, place) = 'room' THEN created_at END WHERE id = $1", [t.id, place || null]); return t.id;
  }
  /** Fait avancer la démonstration. `since` = dernier passage. */
  async function step(since) {
    const h = await find(); if (!h) return; const t = now(), today = dayOf(t), list = await db.q('SELECT id FROM services WHERE hospital_id = $1', [h.id]);
    const live = await db.one("SELECT 1 FROM tickets WHERE hospital_id = $1 AND day = $2 AND token LIKE 'sim-%' AND state = 'waiting' LIMIT 1", [h.id, today]);
    if (!live || t - since > 600000) { // première visite, ou longue pause : on repart d'une file neuve
      await db.q("DELETE FROM tickets WHERE hospital_id = $1 AND day = $2 AND token LIKE 'sim-%' AND state IN ('waiting','serving')", [h.id, today]);
      await db.q("UPDATE tickets SET state = 'cancelled', finished_at = $3 WHERE hospital_id = $1 AND day = $2 AND state IN ('waiting','serving') AND created_at < $4", [h.id, today, new Date(t), new Date(t - 3600000)]);
      await db.q('UPDATE services SET live_avg = NULL, delay_min = 0, delay_at = NULL, human_until = NULL, is_open = true WHERE hospital_id = $1', [h.id]); await db.q('UPDATE hospitals SET buffer_min = 10 WHERE id = $1', [h.id]); for (const x of SERVICES) await db.q('UPDATE services SET doctors = $3 WHERE hospital_id = $1 AND letter = $2', [h.id, x.letter, x.doctors]);
      for (const { id } of list) { const s = await queue.service(id); for (let i = 0; i < s.doctors; i++) await person(s, 'room'); for (let i = 0; i < s.doctors; i++) await queue.callNext(s.id); const n = 6 + Math.floor(Math.random() * 4); for (let i = 0; i < n; i++) await person(s, i < 3 ? 'room' : null); }
      return;
    }
    for (const { id } of list) {
      const s = await queue.service(id), human = s.human_until && new Date(s.human_until).getTime() > t, unit = 60000 / s.scale; let l = await queue.load(s);
      if (!human) for (const r of l.serving) if (t - new Date(r.called_at).getTime() > s.avg_min * (0.6 + hash(r.code) * 0.8) * unit) await queue.finish(r);
      for (const r of l.waiting) {
        if (r.place === 'road' && new Date(r.arrives_at).getTime() <= t) { if (r.token.startsWith('sim-')) await db.q("UPDATE tickets SET place = 'room', arrived_at = $2 WHERE id = $1", [r.id, new Date(t)]); else await queue.arrive(r); }
        else if (r.place === 'home' && r.token.startsWith('sim-') && queue.planFor(s, l, r, t).leave <= t) await db.q("UPDATE tickets SET place = 'road', left_at = $2, arrives_at = $3 WHERE id = $1", [r.id, new Date(t), new Date(t + travelMin(r.km, r.mode) * unit * (0.7 + Math.random() * 0.3))]);
      }
      l = await queue.load(s); if (!human && s.is_open) for (let i = l.serving.length; i < s.doctors; i++) if (!(await queue.callNext(s.id))) break;
      const expect = ((Math.min(t - since, 60000) / unit) * s.doctors) / s.avg_min; if (s.is_open && l.waiting.length < 14 && (l.waiting.length < 5 || Math.random() < expect * (1 + NOSHOW))) await person(s);
    }
  }
  return { seed, step, find, newPatient };
}
