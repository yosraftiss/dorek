import { L, mins, pick, time } from './lang.js';
export const phaseTitle = p => ({
  stay: L('لا داعي للخروج الآن', 'Restez chez vous', 'Stay at home for now'), ready: L('حان وقت الاستعداد', 'Préparez-vous', 'Get ready'), go: L('حان وقت الخروج', 'C’est le moment de partir', 'Time to leave'), late: L('تأخّر الخروج، ومكانك محفوظ', 'Vous êtes en retard, votre place est gardée', 'You’re late, your place is kept'),
  road: L('في الطريق إلى المستشفى', 'En route vers l’hôpital', 'On the way to hospital'), room: L('تمّ تسجيل الوصول', 'Arrivée enregistrée', 'You’ve arrived'), serving: L('حان دورك', 'C’est votre tour', 'It’s your turn'), done: L('انتهت الزيارة', 'Consultation terminée', 'Visit finished'), cancelled: L('أُلغيت التذكرة', 'Ticket annulé', 'Ticket cancelled'), absent: L('أُغلقت التذكرة', 'Ticket fermé', 'Ticket closed')
})[p] || '';
/** L'état du ticket en phrases courtes, pour la voix. */
export function statusText(v) {
  let s = phaseTitle(v.phase) + '. '; const p = v.plan;
  if (p) s += L(`التذكرة ${v.code}، ${pick(v.service.name)}. قبلك ${p.ahead}. `, `Ticket ${v.code}, ${pick(v.service.name)}. ${p.ahead} avant vous. `, `Ticket ${v.code}, ${pick(v.service.name)}. ${p.ahead} ahead of you. `);
  if (['stay', 'ready'].includes(v.phase)) s += L(`الخروج على الساعة ${time(p.leave)}، بعد ${mins((p.leave - v.now) / 60000)}.`, `Départ à ${time(p.leave)}, dans ${mins((p.leave - v.now) / 60000)}.`, `Leave at ${time(p.leave)}, in ${mins((p.leave - v.now) / 60000)}.`);
  if (v.phase === 'go') s += L('اضغط على الزر الوردي عندما تخرج.', 'Appuyez sur le bouton rose quand vous sortez.', 'Press the pink button when you leave.');
  if (v.phase === 'road') s += L('اضغط على «وصلت» عندما تدخل المستشفى.', 'Appuyez sur « Je suis arrivé » en entrant à l’hôpital.', 'Press “I’ve arrived” when you enter the hospital.');
  if (v.phase === 'room') s += L(`الدور حوالي ${time(p.at)}.`, `Tour vers ${time(p.at)}.`, `Turn around ${time(p.at)}.`);
  if (v.phase === 'serving') s += L(`ادخل إلى القاعة ${v.service.room}.`, `Entrez en salle ${v.service.room}.`, `Go to room ${v.service.room}.`);
  return s;
}
