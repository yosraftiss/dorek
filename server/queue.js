// La file d'attente : créer un ticket, appeler, décaler, estimer. Toutes les règles sont ici.
import { plan, phaseOf, estimate, learnedAvg, HOLD_PLACES } from '../shared/estimate.js';
import { dayOf, minuteOf, weekday, isHoliday } from '../shared/i18n.js';
import { newId, newToken } from './lib/crypto.js';
import { fail } from './lib/http.js';

const ms = d => (d ? new Date(d).getTime() : null);
export const names = r => [r.name_ar, r.name_fr, r.name_en];
export const isOpenNow = (h, now) => h.demo || (h.days.includes(String(weekday(dayOf(now)))) && !isHoliday(dayOf(now)) && minuteOf(now) >= h.open_min - 120 && minuteOf(now) < h.close_min);

export function makeQueue({ db, now, notify }) {
  const SERVICE = `SELECT s.*, h.slug, h.scale, h.buffer_min, h.demo, h.suspended, h.open_min, h.close_min, h.days, h.lat, h.lng, h.name_ar AS h_ar, h.name_fr AS h_fr, h.name_en AS h_en, h.city FROM services s JOIN hospitals h ON h.id = s.hospital_id`;
  const service = (id, d = db) => d.one(`${SERVICE} WHERE s.id = $1`, [id]);

  async function load(s, d = db) {
    const t = now(), rows = await d.q(`SELECT * FROM tickets WHERE service_id = $1 AND day = $2 AND state IN ('waiting','serving') ORDER BY sort, num`, [s.id, dayOf(t)]);
    const waiting = rows.filter(r => r.state === 'waiting'), serving = rows.filter(r => r.state === 'serving');
    const unit = 60000 / s.scale, delay = s.delay_at ? Math.max(0, s.delay_min - (t - ms(s.delay_at)) / unit) : 0;
    return { waiting, serving, q: { doctors: s.doctors, avg: s.live_avg || s.avg_min, delay, scale: s.scale, serving: serving.map(r => ({ started: ms(r.called_at) })) } };
  }
  const planFor = (s, l, r, t = now()) => {
    const i = l.waiting.findIndex(x => x.id === r.id); if (i < 0) return null;
    return plan(l.q, i, { km: r.km, mode: r.mode, place: r.place, goAt: r.alerts.go || null, notBefore: ms(r.not_before) }, s.buffer_min, t);
  };

  /** Ce que voit la personne qui tient le ticket (aucun nom des autres). */
  async function view(r) {
    const s = await service(r.service_id), l = await load(s), t = now(), p = r.state === 'waiting' ? planFor(s, l, r, t) : null;
    const events = await db.q('SELECT kind, data, at FROM ticket_events WHERE ticket_id = $1 ORDER BY id DESC LIMIT 8', [r.id]);
    return {
      token: r.token, code: r.code, state: r.state, place: r.place, priority: r.priority, person: r.person, km: r.km, mode: r.mode, lang: r.lang, now: t, scale: s.scale, demo: s.demo, hasPhone: !!r.phone,
      service: { id: s.id, name: names(s), icon: s.icon, room: s.room, open: s.is_open }, hospital: { slug: s.slug, name: [s.h_ar, s.h_fr, s.h_en], city: s.city, lat: s.lat, lng: s.lng },
      phase: phaseOf(r, p, t), arrivesAt: ms(r.arrives_at), plan: p && { ahead: p.ahead, at: p.at, lo: p.lo, hi: p.hi, leave: p.leave, trip: p.trip, margin: p.margin, unit: p.unit },
      canPostpone: r.state === 'waiting' && l.waiting.at(-1)?.id !== r.id,
      queue: [...l.serving, ...l.waiting].slice(0, 30).map(x => ({ code: x.code, place: x.state === 'serving' ? 'serving' : x.place, me: x.id === r.id })),
      events: events.map(e => ({ kind: e.kind, x: e.data, at: ms(e.at) }))
    };
  }
  /** Vue publique d'un hôpital : files et attentes, sans aucune donnée personnelle. */
  async function hospitalView(h) {
    const list = await db.q(`${SERVICE} WHERE s.hospital_id = $1 ORDER BY s.position, s.letter`, [h.id]), t = now();
    return Promise.all(list.map(async s => { const l = await load(s), e = estimate(l.q, l.waiting.length, t); return { id: s.id, letter: s.letter, icon: s.icon, name: names(s), room: s.room, open: s.is_open, doctors: s.doctors, waiting: l.waiting.length, inRoom: l.waiting.filter(x => x.place === 'room').length, waitMin: (e.at - t) / (60000 / s.scale), nextAt: e.at }; }));
  }

  async function create(serviceId, o = {}) {
    const t = now(), day = dayOf(t);
    const row = await db.tx(async d => {
      const s = await d.one(`${SERVICE} WHERE s.id = $1 FOR UPDATE OF s`, [serviceId]); if (!s || s.suspended) fail(404, 'not_found');
      if (!o.force && (!s.is_open || !isOpenNow(s, t))) fail(409, 'closed', { open: s.open_min });
      const n = ((await d.one('SELECT max(num) AS n FROM tickets WHERE service_id = $1 AND day = $2', [s.id, day])).n || 0) + 1, id = newId(), here = ['desk', 'kiosk'].includes(o.channel);
      const l = await load(s, d), e = plan(l.q, l.waiting.length, { km: o.km ?? 5, mode: o.mode || 'car', place: here ? 'room' : 'home' }, s.buffer_min, t);
      return d.one(`INSERT INTO tickets (id, token, hospital_id, service_id, day, num, code, place, sort, priority, channel, user_id, family_id, person, birth_year, phone, lang, km, mode, not_before, predicted_at, created_at, arrived_at)
        VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19,$20,$21,$22,$23) RETURNING *`,
      [id, newToken(), s.hospital_id, s.id, day, n, s.letter + String(n).padStart(3, '0'), here ? 'room' : 'home', t + n, o.priority || 'none', o.channel || 'app', o.userId || null, o.familyId || null, o.person || '', o.birthYear || null, o.phone || null, o.lang || 'ar', o.km ?? 5, o.mode || 'car', o.notBefore ? new Date(o.notBefore) : null, new Date(e.at), new Date(t), here ? new Date(t) : null]);
    });
    if (row.priority === 'ok') await promote(row);
    if (!o.quiet) await notify(row, 'took');
    return row;
  }
  /** Place un ticket à une position donnée de la file. */
  async function moveTo(r, index) {
    const s = await service(r.service_id), w = (await load(s)).waiting.filter(x => x.id !== r.id), a = w[index - 1], b = w[index];
    const sort = a && b ? (a.sort + b.sort) / 2 : a ? a.sort + 1000 : b ? b.sort - 1000 : r.sort;
    await db.q('UPDATE tickets SET sort = $2 WHERE id = $1', [r.id, sort]);
  }
  /** La priorité passe devant les autres, mais jamais devant les deux prochaines personnes ni une autre priorité. */
  async function promote(r) {
    const s = await service(r.service_id), w = (await load(s)).waiting.filter(x => x.id !== r.id), mine = w.findIndex(x => x.sort > r.sort);
    let i = Math.min(2, w.length); while (i < w.length && w[i].priority === 'ok') i++;
    await db.q("UPDATE tickets SET priority = 'ok' WHERE id = $1", [r.id]);
    if (mine < 0 || i < mine) await moveTo(r, i);
  }
  async function postpone(r, places = HOLD_PLACES) {
    if (r.state !== 'waiting') return 0;
    const s = await service(r.service_id), w = (await load(s)).waiting, i = w.findIndex(x => x.id === r.id), j = Math.min(w.length - 1, i + places); if (i < 0 || j <= i) return 0;
    await moveTo(r, j); await db.q("UPDATE tickets SET alerts = '{}' WHERE id = $1", [r.id]); await notify(r, 'moved', { n: j - i }); return j - i;
  }
  async function leave(r) {
    if (r.state !== 'waiting' || r.place !== 'home') return;
    const s = await service(r.service_id), l = await load(s), p = planFor(s, l, r), t = now();
    await db.q("UPDATE tickets SET place = 'road', left_at = $2, arrives_at = $3 WHERE id = $1", [r.id, new Date(t), new Date(t + p.trip)]);
  }
  async function arrive(r) {
    if (r.state !== 'waiting' || r.place === 'room') return;
    await db.q("UPDATE tickets SET place = 'room', arrived_at = $2 WHERE id = $1", [r.id, new Date(now())]); await notify({ ...r, place: 'room' }, 'arrived');
  }
  async function cancel(r) {
    if (r.state !== 'waiting') return;
    await db.q("UPDATE tickets SET state = 'cancelled', finished_at = $2 WHERE id = $1", [r.id, new Date(now())]); await notify(r, 'cancelled');
  }
  /** Appelle la première personne présente. Celles qui ne sont pas arrivées gardent leur place. */
  async function callNext(serviceId, doctorId = null) {
    const t = now(), r = await db.tx(async d => {
      const x = await d.one("SELECT id FROM tickets WHERE service_id = $1 AND day = $2 AND state = 'waiting' AND place = 'room' ORDER BY sort, num LIMIT 1 FOR UPDATE SKIP LOCKED", [serviceId, dayOf(t)]);
      return x && d.one("UPDATE tickets SET state = 'serving', called_at = $2, doctor_id = $3 WHERE id = $1 RETURNING *", [x.id, new Date(t), doctorId]);
    });
    if (!r) return null;
    await notify(r, 'called'); return r;
  }
  async function finish(r) {
    const t = now(), s = await service(r.service_id);
    await db.q("UPDATE tickets SET state = 'done', finished_at = $2 WHERE id = $1 AND state = 'serving'", [r.id, new Date(t)]);
    const last = await db.q("SELECT called_at, finished_at FROM tickets WHERE service_id = $1 AND day = $2 AND state = 'done' AND called_at IS NOT NULL ORDER BY finished_at DESC LIMIT 15", [s.id, dayOf(t)]);
    await db.q('UPDATE services SET live_avg = $2 WHERE id = $1', [s.id, learnedAvg(s.avg_min, last.map(x => ((ms(x.finished_at) - ms(x.called_at)) / 60000) * s.scale))]);
  }
  /** Absent à l'appel : une deuxième chance trois places plus loin, puis le ticket est fermé. */
  async function absent(r) {
    if (r.state !== 'serving') return;
    if (r.missed >= 1) { await db.q("UPDATE tickets SET state = 'absent', finished_at = $2 WHERE id = $1", [r.id, new Date(now())]); return; }
    await db.q("UPDATE tickets SET state = 'waiting', place = 'home', called_at = NULL, doctor_id = NULL, missed = missed + 1, alerts = '{}' WHERE id = $1", [r.id]); await moveTo(r, HOLD_PLACES); await notify(r, 'missed');
  }
  async function delay(serviceId, minutes) {
    const s = await service(serviceId), l = await load(s);
    await db.q('UPDATE services SET delay_min = $2, delay_at = $3 WHERE id = $1', [s.id, Math.min(180, l.q.delay + minutes), new Date(now())]);
    for (const r of l.waiting) if (r.place === 'home') { await db.q("UPDATE tickets SET alerts = '{}' WHERE id = $1", [r.id]); await notify(r, 'delay', { min: minutes }); }
  }
  return { service, load, planFor, view, hospitalView, create, promote, postpone, leave, arrive, cancel, callNext, finish, absent, delay, moveTo };
}
