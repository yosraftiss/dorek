// Envoi des alertes : écran en direct, notification du téléphone, SMS. Et la surveillance qui décide quand les envoyer.
import { phaseOf } from '../shared/estimate.js';
import { alertText, dayOf, minuteOf, atTunis, addDays, hhmm, tr } from '../shared/i18n.js';

/** Fournisseur SMS choisi par configuration. Sans fournisseur, le message est seulement journalisé (« simulated »). */
export function makeSms(env = {}, fetcher = globalThis.fetch) {
  if (env.SMS_PROVIDER === 'twilio') return async (to, body) => {
    const r = await fetcher(`https://api.twilio.com/2010-04-01/Accounts/${env.TWILIO_SID}/Messages.json`, { method: 'POST', headers: { authorization: 'Basic ' + btoa(`${env.TWILIO_SID}:${env.TWILIO_TOKEN}`), 'content-type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams({ To: to, From: env.SMS_FROM, Body: body }) });
    return r.ok ? 'sent' : 'failed';
  };
  if (env.SMS_PROVIDER === 'webhook') return async (to, body) => { // opérateur ou agrégateur tunisien : POST JSON { to, body }
    const r = await fetcher(env.SMS_WEBHOOK_URL, { method: 'POST', headers: { 'content-type': 'application/json', authorization: `Bearer ${env.SMS_WEBHOOK_KEY || ''}` }, body: JSON.stringify({ to, body }) });
    return r.ok ? 'sent' : 'failed';
  };
  return async () => 'simulated';
}

export function makeNotifier({ db, now, sms, push }) {
  async function sendSms(hospitalId, to, body) {
    let status = 'failed'; try { status = await sms(to, body); } catch (e) { console.error('SMS :', e.message); }
    await db.q('INSERT INTO outbox (hospital_id, phone, body, status, at) VALUES ($1,$2,$3,$4,$5)', [hospitalId, to, body, status, new Date(now())]); return status;
  }
  async function sendPush(where, id, payload) {
    if (!push) return;
    for (const s of await db.q(`SELECT endpoint, keys FROM push_subs WHERE ${where} = $1`, [id])) {
      try { await push({ endpoint: s.endpoint, keys: s.keys }, JSON.stringify(payload)); }
      catch (e) { if ([404, 410].includes(e.statusCode)) await db.q('DELETE FROM push_subs WHERE endpoint = $1', [s.endpoint]); else console.error('Notification :', e.statusCode || e.message); }
    }
  }
  async function notify(r, kind, x = {}) {
    const s = await db.one('SELECT name_ar, name_fr, name_en, room FROM services WHERE id = $1', [r.service_id]), body = alertText(r.lang, kind, { code: r.code, service: [s.name_ar, s.name_fr, s.name_en], room: s.room }, x);
    await db.q('INSERT INTO ticket_events (ticket_id, kind, data, at) VALUES ($1,$2,$3,$4)', [r.id, kind, JSON.stringify(x), new Date(now())]);
    if (r.phone && kind !== 'cancelled') await sendSms(r.hospital_id, r.phone, body);
    if (kind !== 'took') await sendPush('ticket_id', r.id, { title: kind === 'go' ? tr(r.lang, 'اخرج الآن', 'Partez maintenant', 'Leave now') : kind === 'called' ? tr(r.lang, 'حان دورك', 'C’est votre tour', 'It’s your turn') : 'Dorek', body, url: `/t/${r.token}`, tag: r.id, urgent: ['go', 'called', 'near'].includes(kind), lang: r.lang });
  }
  return { notify, sendSms, sendPush };
}

/** Passe toutes les 15 secondes quand quelqu'un utilise Dorek, et par une tâche planifiée le reste du temps. Rien n'est envoyé deux fois : chaque envoi est noté dans la base. */
export function makeWatcher({ db, now, queue, notify, sendPush, sendSms, vault }) {
  const mark = (r, k) => db.one(`UPDATE tickets SET alerts = alerts || jsonb_build_object($2::text, $3::double precision) WHERE id = $1 AND NOT (alerts ? $2::text) RETURNING id`, [r.id, k, now()]);
  async function tickets() {
    const t = now(), day = dayOf(t);
    for (const { service_id } of await db.q("SELECT DISTINCT service_id FROM tickets WHERE day = $1 AND state = 'waiting'", [day])) {
      const s = await queue.service(service_id), l = await queue.load(s);
      for (const r of l.waiting) {
        const p = queue.planFor(s, l, r, t), ph = phaseOf(r, p, t), min = v => Math.round(v / p.unit);
        if (ph === 'ready' && await mark(r, 'ready')) await notify(r, 'ready', { min: min(p.leave - t) });
        if (ph === 'go' && await mark(r, 'go')) await notify(r, 'go', { min: min(p.trip) });
        if (ph === 'late' && await mark(r, 'late')) await notify(r, 'late');
        if (ph === 'room' && p.ahead > 0 && p.ahead <= 2 && await mark(r, 'near')) await notify(r, 'near', { n: p.ahead });
      }
    }
    await db.q("UPDATE tickets SET state = CASE WHEN state = 'serving' THEN 'done' ELSE 'absent' END, finished_at = $2 WHERE day < $1 AND state IN ('waiting','serving')", [day, new Date(t)]);
  }
  async function appointments() {
    const t = now(), today = dayOf(t);
    const rows = await db.q(`SELECT a.*, u.lang, u.phone, s.name_ar, s.name_fr, s.name_en, s.prep_ar, s.prep_fr, s.prep_en FROM appointments a JOIN users u ON u.id = a.user_id JOIN services s ON s.id = a.service_id WHERE a.state = 'booked' AND a.day >= $1 AND a.day <= $2`, [today, addDays(today, 7)]);
    for (const a of rows) {
      const at = atTunis(a.day, a.minute), days = (atTunis(a.day, 0) - atTunis(today, 0)) / 86400000;
      const k = days <= 0 ? null : days <= 1 ? 'rdv1' : 'rdv7';
      if (k && minuteOf(t) >= 480 && await db.one(`UPDATE appointments SET reminders = reminders || jsonb_build_object($2::text, true) WHERE id = $1 AND NOT (reminders ? $2::text) RETURNING id`, [a.id, k])) {
        const body = alertText(a.lang, k, { service: [a.name_ar, a.name_fr, a.name_en] }, { day: a.day, time: hhmm(a.minute), prep: tr(a.lang, a.prep_ar, a.prep_fr, a.prep_en) });
        await sendPush('user_id', a.user_id, { title: 'Dorek', body, url: '/me/appointments', tag: a.id, lang: a.lang }); if (a.phone) await sendSms(a.hospital_id, a.phone, body);
      }
      if (days === 0 && !a.ticket_id && t >= at - 90 * 60000 && t < at + 3600000) { // le rendez-vous du jour devient un ticket
        const r = await queue.create(a.service_id, { channel: 'rdv', userId: a.user_id, familyId: a.family_id, person: a.person, phone: a.phone, lang: a.lang, notBefore: at, force: true });
        await db.q("UPDATE appointments SET ticket_id = $2, state = 'today' WHERE id = $1", [a.id, r.id]);
        for (const p of await db.q('SELECT endpoint, keys FROM push_subs WHERE user_id = $1', [a.user_id])) await db.q('UPDATE push_subs SET ticket_id = $2 WHERE endpoint = $1', [p.endpoint, r.id]);
      }
    }
  }
  async function doses(since) { // toutes les prises prévues depuis le dernier passage
    const t = now(), m = minuteOf(t), a = dayOf(since) === dayOf(t) ? minuteOf(since) : -1; if (a >= m || t - since > 2 * 3600000) return;
    for (const rx of await db.q('SELECT p.id, p.user_id, p.items_enc, p.at, u.lang FROM prescriptions p JOIN users u ON u.id = p.user_id WHERE p.at > $1 AND EXISTS (SELECT 1 FROM push_subs x WHERE x.user_id = p.user_id)', [new Date(t - 366 * 86400000)]))
      for (const it of await vault.open(rx.items_enc)) for (const x of it.times) if (x > a && x <= m && t - new Date(rx.at).getTime() < it.days * 86400000) await sendPush('user_id', rx.user_id, { title: 'Dorek', body: alertText(rx.lang, 'dose', {}, { name: it.name }), url: '/me/medicines', tag: `dose-${rx.id}-${x}`, lang: rx.lang });
  }
  return async since => { await tickets(); await appointments(); await doses(since); };
}
