// Tout Dorek avec trois zones : précédent, valider, suivant. Aucune lecture, aucune précision du geste.
import { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Icon } from '../pictos.jsx';
import { L, getLang, mins, pick, setLang, useLang, day } from '../lib/lang.js';
import { api, useLive, useUser } from '../lib/api.js';
import { buzz, canListen, chime, hush, listen, say } from '../lib/voice.js';
import { load, myTickets, rememberTicket, save } from '../lib/store.js';
import { statusText } from '../lib/status.js';
import { alertText, hhmm } from '../../../shared/i18n.js';
import { answer, unknown } from '../lib/nour.js';
import { errText } from '../lib/lang.js';

export default function Voice() {
  useLang(); const nav = useNavigate(), user = useUser(), [token, setToken] = useState(myTickets()[0]?.token), { data: v, error: bad, reload } = useLive(token ? `/t/${token}` : null, 4000), { data: hospitals } = useLive('/hospitals', 0), [slug, setSlug] = useState(load('hospital')), here = slug || hospitals?.[0]?.slug, { data: h } = useLive(here ? `/h/${here}` : null, 15000);
  const [menu, setMenu] = useState('main'), [i, setI] = useState(0), [note, setNote] = useState(''), pickd = useRef({}), seen = useRef(null), [appts, setAppts] = useState([]), live = v && ['waiting', 'serving'].includes(v.state), wait = !!token && !v && !bad; // tant que le ticket n'est pas lu, ne jamais dire « aucun ticket »
  const none = wait ? L('لحظة، نقرأ تذكرتك.', 'Un instant, je lis votre ticket.', 'One moment, reading your ticket.') : token && !v && bad?.code !== 'not_found' ? errText(bad) : null;
  useEffect(() => { if (user?.role === 'patient') api.get('/me/appointments').then(setAppts).catch(() => {}); }, [user]);
  const tell = x => { setNote(x); say(x); }, open = (m, x) => { setMenu(m); setI(0); setNote(''); if (x) pickd.current = { ...pickd.current, ...x }; };
  const post = async a => { try { await api.post(`/t/${token}/${a}`); const r = await api.get(`/t/${token}`); reload(); setI(0); tell(statusText(r)); } catch (e) { tell(errText(e)); } };
  const back = { n: L('رجوع', 'Retour', 'Back'), go: () => open('main') };
  const menus = {
    main: [
      { n: L('دوري', 'Mon tour', 'My turn'), d: live ? statusText(v) : none || L('لا توجد تذكرة. انتقل إلى التالي لأخذ واحدة.', 'Aucun ticket. Passez au suivant pour en prendre un.', 'No ticket. Go to next to take one.'), go: () => tell(live ? statusText(v) : none || L('لا توجد تذكرة.', 'Aucun ticket.', 'No ticket.')) },
      ...(live && v.state === 'waiting' && v.place === 'home' ? [{ n: L('خرجت من المنزل', 'Je suis parti', 'I’ve left home'), d: L('اضغط موافق عندما تخرج.', 'Validez quand vous sortez.', 'Press OK when you leave.'), go: () => post('leave') }] : []),
      ...(live && v.state === 'waiting' && v.place === 'road' ? [{ n: L('وصلت', 'Je suis arrivé', 'I’ve arrived'), d: L('اضغط موافق عندما تدخل المستشفى.', 'Validez en entrant à l’hôpital.', 'Press OK when you enter the hospital.'), go: () => post('arrive') }] : []),
      ...(live ? [] : [{ n: L('خذ تذكرة', 'Prendre un ticket', 'Take a ticket'), d: L('اضغط موافق لاختيار الطبيب.', 'Validez pour choisir le médecin.', 'Press OK to choose the doctor.'), go: () => open(hospitals?.length > 1 ? 'hospital' : 'service') }]),
      ...(live && v.canPostpone ? [{ n: L('أخّر دوري', 'Décaler mon tour', 'Move my turn back'), d: L('ثلاثة أماكن إلى الخلف.', 'Trois places plus loin.', 'Three places back.'), go: () => post('postpone') }] : []),
      ...(live && v.state === 'waiting' ? [{ n: L('إلغاء التذكرة', 'Annuler le ticket', 'Cancel ticket'), d: L('اضغط موافق ثم أكّد.', 'Validez, puis confirmez.', 'Press OK, then confirm.'), go: () => open('cancel') }] : []),
      { n: L('مواعيدي', 'Mes rendez-vous', 'My appointments'), d: appts.length ? appts.slice(0, 3).map(a => `${pick(a.service)}, ${a.person}, ${day(a.day)}, ${hhmm(a.minute)}`).join('. ') : L('لا مواعيد مسجّلة.', 'Aucun rendez-vous.', 'No appointments.'), go() { tell(this.d); } },
      ...(canListen() ? [{ n: L('اسأل نور', 'Demander à Nour', 'Ask Nour'), d: L('اضغط موافق، ثم تكلّم بعد الصوت.', 'Validez, puis parlez après le signal.', 'Press OK, then speak after the tone.'), go: () => { chime(); setTimeout(() => listen(x => { const a = answer(x, { ticket: live ? v : null, appointments: appts, services: h?.services || [], slug: here, user }); tell(a?.x || unknown()); }, () => {}, () => tell(L('الميكروفون غير متاح.', 'Micro indisponible.', 'No microphone.'))), 700); } }] : []),
      { n: L('خطر: 190', 'Danger : 190', 'Danger: 190'), d: L('اضغط موافق للاتصال بالإسعاف.', 'Validez pour appeler le SAMU.', 'Press OK to call the ambulance.'), go: () => { location.href = 'tel:190'; tell(L('الرقم: واحد، تسعة، صفر.', 'Le numéro : un, neuf, zéro.', 'The number: one, nine, zero.')); } },
      { n: { ar: 'Français', fr: 'English', en: 'العربية' }[getLang()], d: '', lang: { ar: 'fr', fr: 'en', en: 'ar' }[getLang()], go() { setLang(this.lang); setI(0); } },
      { n: L('إغلاق وضع الصوت', 'Quitter le mode vocal', 'Leave voice mode'), d: '', go: () => nav('/') }],
    hospital: [...(hospitals || []).map(x => ({ n: pick(x.name), d: x.city, go: () => { setSlug(x.slug); save('hospital', x.slug); open('service'); } })), back],
    service: [...(h?.services || []).filter(s => s.open && h.open).map(s => ({ n: pick(s.name), d: L(`${s.waiting} في الصف. الانتظار ${mins(s.waitMin)}.`, `${s.waiting} en attente. ${mins(s.waitMin)}.`, `${s.waiting} waiting. ${mins(s.waitMin)}.`), go: () => open('zone', { service: s.id }) })), ...(h && !h.open ? [{ n: L('المستشفى مغلق', 'Hôpital fermé', 'Hospital closed'), d: hhmm(h.openMin), go: () => open('main') }] : []), back],
    zone: [[3, L('قريب', 'Près', 'Near'), L('أقل من 5 كيلومترات', 'moins de 5 kilomètres', 'under 5 kilometres')], [10, L('متوسط', 'Moyen', 'Medium'), L('بين 5 و15 كيلومترًا', 'entre 5 et 15 kilomètres', '5 to 15 kilometres')], [25, L('بعيد', 'Loin', 'Far'), L('أكثر من 15 كيلومترًا', 'plus de 15 kilomètres', 'over 15 kilometres')]].map(([km, n, d]) => ({ n, d, go: () => open('mode', { km }) })).concat(back),
    mode: [['car', L('سيارة', 'Voiture', 'Car')], ['bus', L('حافلة أو لواج', 'Bus ou louage', 'Bus or louage')], ['walk', L('على القدمين', 'À pied', 'On foot')]].map(([mode, n]) => ({ n, d: L('اضغط موافق لأخذ التذكرة.', 'Validez pour prendre le ticket.', 'Press OK to take the ticket.'), go: async () => { try { const t = await api.post(`/h/${here}/tickets`, { ...pickd.current, mode, lang: getLang() }); rememberTicket(t); setToken(t.token); setMenu('main'); setI(0); tell(L(`تمّ. رقمك ${t.code}. `, `C’est fait. Votre numéro : ${t.code}. `, `Done. Your number is ${t.code}. `) + statusText(t)); } catch (e) { tell(errText(e)); } } })).concat(back),
    cancel: [{ n: L('لا، أبقِ تذكرتي', 'Non, garder mon ticket', 'No, keep my ticket'), go: () => open('main') }, { n: L('نعم، ألغِ', 'Oui, annuler', 'Yes, cancel'), go: async () => { setMenu('main'); await post('cancel'); } }]
  };
  const list = menus[menu], k = ((i % list.length) + list.length) % list.length, it = list[k], text = `${it.n}. ${it.d || ''}`, step = d => { setNote(''); setI(k + d); };
  const first = useRef(true); useEffect(() => { if (wait && menu === 'main' && k === 0) { const t = setTimeout(() => say(none), 1500); return () => clearTimeout(t); } const intro = first.current ? L('وضع الصوت. في أسفل الشاشة ثلاثة أزرار: السابق، موافق، التالي. ', 'Mode vocal. En bas, trois boutons : précédent, valider, suivant. ', 'Voice mode. At the bottom, three buttons: previous, OK, next. ') : ''; first.current = false; if (!note) say(intro + text); buzz(25); }, [menu, k, getLang(), it.n, wait]);
  useEffect(() => { if (!v) return; const top = v.events[0]; if (seen.current === null) { seen.current = top?.at || 0; return; } if (top && top.at > seen.current) { seen.current = top.at; if (!['took', 'moved', 'cancelled'].includes(top.kind)) { chime(true); setTimeout(() => tell(alertText(getLang(), top.kind, { code: v.code, service: v.service.name, room: v.service.room }, top.x)), 1200); } } }, [v]);
  useEffect(() => () => hush(), []);
  const f = useRef(); f.current = { step, ok: () => it.go(), text }; useEffect(() => { const key = e => { const r = getLang() === 'ar', m = { ArrowRight: r ? -1 : 1, ArrowLeft: r ? 1 : -1, ArrowDown: 1, ArrowUp: -1 }[e.key]; if (m) { e.preventDefault(); f.current.step(m); } if (e.key === 'Escape') nav('/'); }; addEventListener('keydown', key); return () => removeEventListener('keydown', key); }, []);
  const x0 = useRef(0), moved = useRef(false);
  return <main id="voice"><div className="t"><b dir="ltr">{k + 1} / {list.length}</b><button onClick={() => nav('/')}>{L('إغلاق', 'Fermer', 'Close')}</button></div>
    <button className="c" autoFocus onTouchStart={e => { x0.current = e.touches[0].clientX; moved.current = false; }} onTouchEnd={e => { const d = e.changedTouches[0].clientX - x0.current; if (Math.abs(d) > 70) { moved.current = true; step((d < 0) === (getLang() !== 'ar') ? 1 : -1); } }} onClick={() => { if (moved.current) { moved.current = false; return; } say(note || text); }} onDoubleClick={() => it.go()} onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); it.go(); } }} aria-live="assertive"><b>{it.n}</b><span>{note || it.d}</span></button>
    <div className="k"><button onClick={() => step(-1)}><Icon n="minus" />{L('السابق', 'Précédent', 'Previous')}</button><button onClick={() => it.go()}><Icon n="check" />{L('موافق', 'Valider', 'OK')}</button><button onClick={() => step(1)}><Icon n="plus" />{L('التالي', 'Suivant', 'Next')}</button></div></main>;
}
