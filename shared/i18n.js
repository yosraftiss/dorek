// Textes communs au serveur (SMS, notifications) et à l'écran. Ordre : arabe, français, anglais.
export const LANGS = ['ar', 'fr', 'en'];
export const tr = (lang, ar, fr, en) => (lang === 'fr' ? fr : lang === 'en' ? en : ar);
export const pick = (lang, arr) => tr(lang, ...arr);
export const TZ = 'Africa/Tunis';

/** Accord des nombres en arabe : 1, 2, 3 à 10, 11 et plus. */
export const arN = (n, one, two, few, many) => (n === 1 ? one : n === 2 ? two : n > 2 && n < 11 ? `${n} ${few}` : `${n} ${many}`);
const arMin = n => arN(n, 'دقيقة واحدة', 'دقيقتين', 'دقائق', 'دقيقة');

export function duration(lang, minutes) {
  const m = Math.max(0, Math.round(minutes)), h = Math.floor(m / 60), r = m % 60;
  if (!h) return tr(lang, arMin(m), `${m} min`, `${m} min`);
  return tr(lang, r ? `${arN(h, 'ساعة', 'ساعتين', 'ساعات', 'ساعة')} و${arMin(r)}` : arN(h, 'ساعة', 'ساعتين', 'ساعات', 'ساعة'), r ? `${h} h ${String(r).padStart(2, '0')}` : `${h} h`, r ? `${h} h ${r} min` : `${h} h`);
}
const parts = new Intl.DateTimeFormat('en-CA', { timeZone: TZ, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });
const split = ms => Object.fromEntries(parts.formatToParts(new Date(ms)).map(p => [p.type, p.value]));
export const clock = ms => { const p = split(ms); return `${p.hour}:${p.minute}`; };
export const dayOf = ms => { const p = split(ms); return `${p.year}-${p.month}-${p.day}`; };
export const minuteOf = ms => { const p = split(ms); return +p.hour * 60 + +p.minute; };
/** La Tunisie est à UTC+1 toute l'année. */
export const atTunis = (day, minute) => Date.parse(`${day}T00:00:00+01:00`) + minute * 60000;
export const addDays = (day, n) => dayOf(atTunis(day, 720) + n * 86400000);
export const weekday = day => new Date(`${day}T12:00:00Z`).getUTCDay(); // 0 = dimanche
export const locale = lang => ({ ar: 'ar-TN-u-nu-latn', fr: 'fr-TN', en: 'en-GB' })[lang] || 'ar-TN-u-nu-latn';
export const longDay = (lang, day, o = { weekday: 'long', day: 'numeric', month: 'long' }) => new Date(`${day}T12:00:00Z`).toLocaleDateString(locale(lang), { ...o, timeZone: 'UTC' });
export const hhmm = m => `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;

const HOLIDAYS = ['01-01', '01-14', '03-20', '04-09', '05-01', '07-25', '08-13', '10-15', '12-17']; // jours fériés à date fixe
export const isHoliday = day => HOLIDAYS.includes(day.slice(5));

/** Texte d'une alerte. t = { code, service: [ar, fr, en], room } */
export function alertText(lang, kind, t, x = {}) {
  const T = (a, f, e) => tr(lang, a, f, e), s = t.service ? pick(lang, t.service) : '', d = m => duration(lang, m);
  switch (kind) {
    case 'took': return T(`التذكرة ${t.code}، ${s}. سنخبرك متى تخرج من المنزل.`, `Ticket ${t.code}, ${s}. On vous dira quand partir.`, `Ticket ${t.code}, ${s}. We’ll tell you when to leave.`);
    case 'ready': return T(`استعداد: الخروج بعد حوالي ${d(x.min)}. جهّز أوراقك.`, `Préparez-vous : départ dans environ ${d(x.min)}. Prenez vos papiers.`, `Get ready: leave in about ${d(x.min)}. Take your papers.`);
    case 'go': return T(`حان وقت الخروج الآن. الطريق ${d(x.min)}.`, `Partez maintenant. Trajet : ${d(x.min)}.`, `Leave now. The trip takes ${d(x.min)}.`);
    case 'late': return T('لم تخرج بعد. مكانك محفوظ، وسيمرّ من وصل قبلك.', 'Vous n’êtes pas encore parti. Votre place est gardée, les présents passent avant.', 'You haven’t left yet. Your place is kept, people already here go first.');
    case 'arrived': return T(`تمّ تسجيل وصولك. القاعة ${t.room}.`, `Arrivée enregistrée. Salle ${t.room}.`, `Arrival recorded. Room ${t.room}.`);
    case 'near': return T(`بقي ${arN(x.n, 'شخص واحد', 'شخصان', 'أشخاص', 'شخصًا')} قبلك. اقترب من القاعة ${t.room}.`, `Plus que ${x.n} avant vous. Approchez de la salle ${t.room}.`, `Only ${x.n} ahead of you. Head to room ${t.room}.`);
    case 'called': return T(`حان دورك: التذكرة ${t.code}، القاعة ${t.room}.`, `C’est votre tour : ticket ${t.code}, salle ${t.room}.`, `It’s your turn: ticket ${t.code}, room ${t.room}.`);
    case 'missed': return T('ناديناك ولم نجدك. أبقينا لك مكانًا قريبًا في الصف.', 'Nous vous avons appelé sans vous trouver. Votre place est gardée un peu plus loin.', 'We called you and didn’t find you. Your place is kept a little further back.');
    case 'moved': return T(`تأخّر دورك ${arN(x.n, 'مكانًا واحدًا', 'مكانين', 'أماكن', 'مكانًا')}. الوقت الجديد محسوب.`, `Votre tour est décalé de ${x.n} place${x.n > 1 ? 's' : ''}. Nouvelle heure calculée.`, `Your turn moved back ${x.n} place${x.n > 1 ? 's' : ''}. New time calculated.`);
    case 'delay': return T(`الطبيب متأخر ${d(x.min)}. وقت خروجك تغيّر.`, `Le médecin a ${d(x.min)} de retard. Votre heure de départ change.`, `The doctor is ${d(x.min)} late. Your leaving time has changed.`);
    case 'rx': return T('وصلتك وصفة جديدة. افتح Dorek لقراءتها أو سماعها.', 'Vous avez une nouvelle ordonnance. Ouvrez Dorek pour la lire ou l’écouter.', 'You have a new prescription. Open Dorek to read it or hear it.');
    case 'cancelled': return T(`أُلغيت التذكرة ${t.code}.`, `Ticket ${t.code} annulé.`, `Ticket ${t.code} cancelled.`);
    case 'rdv7': case 'rdv1': return T(`تذكير: موعدك في ${s} يوم ${longDay(lang, x.day)} على ${x.time}.${x.prep ? ` أحضر: ${x.prep}.` : ''}`, `Rappel : rendez-vous en ${s} ${longDay(lang, x.day)} à ${x.time}.${x.prep ? ` À apporter : ${x.prep}.` : ''}`, `Reminder: ${s} appointment on ${longDay(lang, x.day)} at ${x.time}.${x.prep ? ` Bring: ${x.prep}.` : ''}`);
    case 'dose': return T(`حان وقت الدواء: ${x.name}.`, `C’est l’heure du médicament : ${x.name}.`, `Time for your medicine: ${x.name}.`);
    default: return '';
  }
}
