// Dorek par SMS : un menu à chiffres, pour un téléphone simple et sans internet.
import { tr, pick, clock, arN } from '../shared/i18n.js';
import { names } from './queue.js';

const ZONES = [3, 10, 22]; // km moyens des trois réponses
export function makeSmsMenu({ db, now, queue }) {
  const hospitals = () => db.q('SELECT * FROM hospitals WHERE NOT suspended AND listed ORDER BY demo, name_fr LIMIT 9');
  const services = h => db.q('SELECT * FROM services WHERE hospital_id = $1 AND is_open ORDER BY position, letter LIMIT 9', [h]);
  const save = (from, step, data = {}) => db.q('INSERT INTO sms_threads (phone, step, data, at) VALUES ($1,$2,$3,$4) ON CONFLICT (phone) DO UPDATE SET step = $2, data = $3, at = $4', [from, step, JSON.stringify(data), new Date(now())]);
  const list = (lang, title, rows) => `${title}\n${rows.map((r, i) => `${i + 1} ${pick(lang, names(r))}`).join('\n')}`;
  /** Renvoie la liste des réponses à envoyer. */
  return async function handle({ from, text, lang = 'ar', hospitalId = null }) {
    const T = (a, f, e) => tr(lang, a, f, e), x = String(text).trim().replace(/[٠-٩]/g, d => '٠١٢٣٤٥٦٧٨٩'.indexOf(d)), n = /^\d$/.test(x) ? +x : NaN;
    const HELP = T('أرسل 0 لمعرفة دورك، 5 إذا خرجت، 6 إذا وصلت، 9 للإلغاء.', 'Envoyez 0 pour votre tour, 5 quand vous partez, 6 à l’arrivée, 9 pour annuler.', 'Send 0 for your turn, 5 when you leave, 6 when you arrive, 9 to cancel.');
    const BAD = T('لم نفهم. أرسل رقمًا من القائمة.', 'Non compris. Envoyez un chiffre du menu.', 'Not understood. Send a digit from the menu.');
    const th = await db.one('SELECT * FROM sms_threads WHERE phone = $1', [from]), fresh = th && now() - new Date(th.at).getTime() < 12 * 3600000 ? th : null;
    const askService = async h => { await save(from, 'service', { h }); return [list(lang, T('Dorek. اختر المصلحة:', 'Dorek. Choisissez le service :', 'Dorek. Choose the service:'), await services(h))]; };
    const start = async () => { if (hospitalId) return askService(hospitalId); const hs = await hospitals(); if (hs.length === 1) return askService(hs[0].id); await save(from, 'hospital', { ids: hs.map(h => h.id) }); return [list(lang, T('Dorek. اختر المستشفى:', 'Dorek. Choisissez l’hôpital :', 'Dorek. Choose the hospital:'), hs)]; };
    if (!fresh || /^(dorek|دورك)$/i.test(x)) return start();
    if (fresh.step === 'hospital') { const h = fresh.data.ids[n - 1]; return h ? askService(h) : [BAD]; }
    if (fresh.step === 'service') {
      const s = (await services(fresh.data.h))[n - 1]; if (!s) return [BAD];
      await save(from, 'zone', { ...fresh.data, s: s.id });
      return [T('أين تسكن؟\n1 أقل من 5 كم\n2 بين 5 و15 كم\n3 أكثر من 15 كم', 'Où habitez-vous ?\n1 moins de 5 km\n2 entre 5 et 15 km\n3 plus de 15 km', 'Where do you live?\n1 under 5 km\n2 5 to 15 km\n3 over 15 km')];
    }
    if (fresh.step === 'zone') {
      const km = ZONES[n - 1]; if (!km) return [BAD];
      try { const r = await queue.create(fresh.data.s, { channel: 'sms', phone: from, lang, km, mode: 'bus' }); await save(from, 'ticket', { ...fresh.data, t: r.id }); return [HELP]; } // l'alerte « ticket pris » part toute seule
      catch (e) { if (e.code !== 'closed') throw e; await save(from, 'done'); return [T('المصلحة مغلقة الآن. أعد المحاولة في وقت العمل.', 'Le service est fermé. Réessayez aux heures d’ouverture.', 'The service is closed. Try again during opening hours.')]; }
    }
    const r = fresh.data.t && await db.one('SELECT * FROM tickets WHERE id = $1', [fresh.data.t]);
    if (!r || !['waiting', 'serving'].includes(r.state)) return start();
    if (n === 0) { const v = await queue.view(r); return [v.plan ? (r.place === 'home' ? T(`${r.code}: قبلك ${arN(v.plan.ahead, 'شخص واحد', 'شخصان', 'أشخاص', 'شخصًا')}. الخروج على ${clock(v.plan.leave)}.`, `${r.code} : ${v.plan.ahead} avant vous. Départ à ${clock(v.plan.leave)}.`, `${r.code}: ${v.plan.ahead} ahead. Leave at ${clock(v.plan.leave)}.`) : T(`${r.code}: الدور حوالي ${clock(v.plan.at)}.`, `${r.code} : tour vers ${clock(v.plan.at)}.`, `${r.code}: turn around ${clock(v.plan.at)}.`)) : T('حان دورك.', 'C’est votre tour.', 'It’s your turn.')]; }
    if (n === 5) { await queue.leave(r); return [T('طريق السلامة. أرسل 6 عند الوصول.', 'Bonne route. Envoyez 6 à l’arrivée.', 'Safe trip. Send 6 when you arrive.')]; }
    if (n === 6) { await queue.arrive(r); return []; }
    if (n === 9) { await queue.cancel(r); await save(from, 'done'); return [T(`أُلغيت التذكرة ${r.code}.`, `Ticket ${r.code} annulé.`, `Ticket ${r.code} cancelled.`)]; }
    return [HELP];
  };
}
