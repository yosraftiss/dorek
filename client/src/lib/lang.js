// Langue de l'interface : L('عربي', 'français', 'English') partout dans les écrans.
import { useSyncExternalStore } from 'react';
import { LANGS, tr, pick as pickIn, duration, longDay as longDayIn, clock, locale } from '../../../shared/i18n.js';
import { load, save } from './store.js';

let lang = LANGS.includes(load('lang')) ? load('lang') : 'ar';
const subs = new Set();
const apply = () => { document.documentElement.lang = lang; document.documentElement.dir = lang === 'ar' ? 'rtl' : 'ltr'; };
apply();
export const getLang = () => lang;
export function setLang(l) { lang = l; save('lang', l); apply(); subs.forEach(f => f()); }
export const useLang = () => useSyncExternalStore(f => { subs.add(f); return () => subs.delete(f); }, getLang);
export const L = (ar, fr, en) => tr(lang, ar, fr, en);
export const pick = arr => pickIn(lang, arr);
export const mins = m => duration(lang, m);
export const day = (d, o) => longDayIn(lang, d, o);
export const time = clock;
export const nf = (x, d = 0) => (x === null || x === undefined ? '–' : Number(x).toLocaleString(locale(lang), { maximumFractionDigits: d }));
export const sep = () => L('، ', ', ', ', ');
/** Messages d'erreur du serveur, en mots simples. */
export const errText = e => ({
  closed: L('المصلحة مغلقة الآن. جرّب في وقت العمل.', 'Le service est fermé. Réessayez aux heures d’ouverture.', 'This service is closed. Try again during opening hours.'), phone: L('رقم الهاتف غير صحيح: 8 أرقام.', 'Numéro incorrect : il faut 8 chiffres.', 'Wrong number: it needs 8 digits.'),
  password: L('كلمة السر: 8 حروف أو أرقام على الأقل.', 'Mot de passe : 8 caractères au moins.', 'Password: at least 8 characters.'), login: L('اكتب بريدًا إلكترونيًا أو رقم هاتف صحيحًا.', 'Écrivez un e-mail ou un numéro de téléphone correct.', 'Enter a valid email or phone number.'), login_taken: L('هذا الحساب موجود. ادخل به.', 'Ce compte existe déjà. Connectez-vous.', 'This account already exists. Sign in.'), bad_login: L('الاسم أو كلمة السر غير صحيحة.', 'Identifiant ou mot de passe incorrect.', 'Wrong login or password.'),
  name: L('اكتب الاسم.', 'Écrivez le nom.', 'Enter the name.'), hospital_name: L('اكتب اسم المستشفى.', 'Écrivez le nom de l’hôpital.', 'Enter the hospital name.'), slot_taken: L('هذا الوقت لم يعد متاحًا. اختر وقتًا آخر.', 'Ce créneau n’est plus libre. Choisissez-en un autre.', 'That slot is gone. Pick another one.'), slow_down: L('محاولات كثيرة. انتظر قليلًا.', 'Trop d’essais. Attendez un peu.', 'Too many tries. Wait a little.'),
  busy: L('أنهِ الزيارة الحالية أولًا.', 'Terminez d’abord la consultation en cours.', 'Finish the current visit first.'), nobody: L('لا أحد وصل إلى القاعة بعد.', 'Personne n’est encore arrivé en salle.', 'No one has arrived yet.'), demo_locked: L('هذا مقفل في التجربة. أنشئ فضاء مستشفى حقيقيًا لاستعماله.', 'Bloqué dans la démo. Créez un vrai espace hôpital pour l’utiliser.', 'Locked in the demo. Create a real hospital space to use it.'), offline: L('لا يوجد اتصال. سنحاول من جديد.', 'Pas de connexion. Nous réessayons.', 'No connection. We’ll try again.'),
  not_found: L('غير موجود.', 'Introuvable.', 'Not found.'), too_many: L('بلغت الحد الأقصى.', 'Limite atteinte.', 'Limit reached.'), hours: L('وقت الإغلاق يجب أن يكون بعد وقت الفتح.', 'La fermeture doit être après l’ouverture.', 'Closing time must be after opening time.'), birth: L('سنة الميلاد غير صحيحة.', 'Année de naissance incorrecte.', 'Wrong birth year.'), yourself: L('لا يمكنك تغيير حسابك من هنا.', 'Vous ne pouvez pas modifier votre propre compte ici.', 'You can’t change your own account here.'), forbidden: L('هذا الحساب لا يملك هذه الصلاحية.', 'Ce compte n’a pas ce droit.', 'This account isn’t allowed to do that.'), bad_key: L('هذا الرابط غير صحيح.', 'Ce lien n’est pas valable.', 'This link isn’t valid.'), already_done: L('حساب صاحب المنصّة موجود. ادخل به.', 'Le compte propriétaire existe déjà. Connectez-vous.', 'The owner account already exists. Sign in.'), not_your_patient: L('هذه الزيارة انتهت.', 'Cette consultation est terminée.', 'This visit is over.')
})[e?.code] || L('حدث خطأ. حاول مرة أخرى.', 'Une erreur est survenue. Réessayez.', 'Something went wrong. Try again.');
