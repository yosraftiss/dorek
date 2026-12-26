import { Link } from 'react-router-dom';
import Door from '../Door.jsx';
import { Icon, Picto, Logo } from '../pictos.jsx';
import { Btn, Speak, Title, usePage } from '../ui.jsx';
import { L, setLang } from '../lib/lang.js';
import { say, setPrefs, usePrefs } from '../lib/voice.js';
import { myTickets, save } from '../lib/store.js';

/** Premier écran : la langue, avec la voix. Aucun texte à lire. */
export function Welcome({ onDone }) {
  const hello = { ar: 'مرحبًا بك في دورك. اضغط هنا للمتابعة بالعربية.', fr: 'Bienvenue sur Dorek. Appuyez ici pour continuer en français.', en: 'Welcome to Dorek. Tap here to continue in English.' };
  const go = (l, voice) => { setLang(l); setPrefs({ assist: voice }); save('welcomed', true); say({ ar: 'مرحبًا بك في دورك.', fr: 'Bienvenue sur Dorek.', en: 'Welcome to Dorek.' }[l], l); onDone(); };
  return <main className="welcome"><div className="wl"><Logo /><h1>Dorek <span lang="ar">دورك</span></h1></div>
    {[['ar', 'العربية'], ['fr', 'Français'], ['en', 'English']].map(([l, n]) => <div key={l} className="wrow" lang={l} dir={l === 'ar' ? 'rtl' : 'ltr'}><button className="b p big" onClick={() => go(l, false)}>{n}</button><button className="spk big" aria-label={hello[l]} onClick={() => say(hello[l], l)}><Icon n="sound" /></button></div>)}
    <button className="b k big" onClick={() => { const l = (navigator.language || 'ar').slice(0, 2); go(['fr', 'en'].includes(l) ? l : 'ar', true); }}><Icon n="sound" /><span><span lang="ar">بالصوت</span> · Avec la voix · With voice</span></button></main>;
}

export default function Home() {
  const last = myTickets()[0], p = usePrefs();
  usePage(L('البداية', 'Accueil', 'Home'), L('دورك. انتظر دورك في منزلك، لا في الصف. الزر الكبير في الوسط يأخذ لك تذكرة.', 'Dorek. Attendez votre tour chez vous, pas dans la file. Le grand bouton au centre prend un ticket.', 'Dorek. Wait for your turn at home, not in line. The big button in the middle takes a ticket.'));
  return <><section className="hero land"><div className="wrap"><Door open={0} code="" />
    <div className="txt"><Title>{L('انتظر دورك في منزلك، لا في الصف', 'Attendez votre tour chez vous, pas dans la file', 'Wait for your turn at home, not in line')}</Title>
      <p>{L('خذ تذكرة المستشفى من بعيد. Dorek يحسب الصف والطريق، ويقول لك متى تخرج.', 'Prenez votre ticket d’hôpital à distance. Dorek calcule la file et le trajet, et vous dit quand partir.', 'Take your hospital ticket from anywhere. Dorek works out the queue and the trip, and tells you when to leave.')}</p>
      <Link className="bigdo" to="/take"><Picto n="ticket" /><span>{L('خذ تذكرة', 'Prendre un ticket', 'Take a ticket')}</span></Link>
      <div className="row">{last && <Btn to={`/t/${last.token}`} icon="ticket">{L('تذكرتي', 'Mon ticket', 'My ticket')} <bdi>{last.code}</bdi></Btn>}<Btn icon="sound" to="/voice">{L('كل شيء بالصوت', 'Tout à la voix', 'All by voice')}</Btn></div></div></div></section>
  <section className="wrap band st"><h2>{L('ثلاث خطوات', 'Trois étapes', 'Three steps')}</h2><ol className="steps">{[['ticket', L('خذ تذكرة من المنزل', 'Prenez un ticket chez vous', 'Take a ticket at home')], ['house', L('ابقَ في منزلك حتى يأتي التنبيه', 'Restez chez vous jusqu’à l’alerte', 'Stay home until the alert')], ['hospital', L('اخرج، وادخل عند وصولك تقريبًا', 'Partez, et entrez presque dès l’arrivée', 'Leave, and go in almost as you arrive')]].map(([i, t], k) => <li key={i}><Picto n={i} /><b>{k + 1}</b><p>{t}</p><Speak text={t} /></li>)}</ol></section>
  <section className="skyb"><div className="wrap band st"><h2>{L('لا أحد يبقى خارج الخدمة', 'Personne n’est laissé de côté', 'No one is left out')}</h2><div className="ways">
    <div><Icon n="sound" className="lgi" /><h3>{L('بالصوت فقط', 'Tout à la voix', 'By voice alone')}</h3><p>{L('لمن لا يرى أو لا يقرأ: كل شاشة تُسمع، وثلاثة أزرار كبيرة تكفي.', 'Pour qui ne voit pas ou ne lit pas : chaque écran s’écoute, trois gros boutons suffisent.', 'For people who can’t see or read: every screen speaks, and three big buttons are enough.')}</p><div className="row"><Btn to="/voice">{L('وضع الصوت', 'Mode vocal', 'Voice mode')}</Btn>{!p.assist && <Btn onClick={() => { setPrefs({ assist: true }); say(L('المساعدة الصوتية تعمل.', 'Aide vocale activée.', 'Voice help is on.')); }}>{L('اقرأ لي الصفحات', 'Me lire les pages', 'Read pages to me')}</Btn>}</div></div>
    <div><Icon n="sms" className="lgi" /><h3>{L('بهاتف عادي', 'Avec un téléphone simple', 'With a basic phone')}</h3><p>{L('رسالة SMS وأرقام فقط، بلا إنترنت. التنبيه يصل أيضًا في رسالة.', 'Un SMS et des chiffres, sans internet. L’alerte arrive aussi par SMS.', 'One SMS and a few digits, no internet. The alert also comes by SMS.')}</p><Btn to="/sms">{L('جرّب الهاتف', 'Essayer le téléphone', 'Try the phone')}</Btn></div>
    <div><Icon n="kiosk" className="lgi" /><h3>{L('بلا هاتف', 'Sans téléphone', 'With no phone')}</h3><p>{L('جهاز في مدخل المستشفى يطبع تذكرة ورقية في الصف نفسه.', 'Une borne à l’entrée imprime un ticket papier, dans la même file.', 'A kiosk at the entrance prints a paper ticket for the same queue.')}</p></div></div></div></section>
  <section className="wrap band st"><h2>{L('للمستشفيات', 'Pour les hôpitaux', 'For hospitals')}</h2><p>{L('أنشئ فضاء مستشفاك في دقيقتين: مصالحك، فريقك، صفوفك وإحصائياتك، منفصلة تمامًا عن غيرك.', 'Créez l’espace de votre hôpital en deux minutes : vos services, votre équipe, vos files et vos statistiques, séparés des autres.', 'Create your hospital’s space in two minutes: your services, team, queues and statistics, kept apart from everyone else’s.')}</p><div className="row"><Btn kind="p" to="/hospitals/new" icon="plus">{L('أنشئ فضاء مستشفى', 'Créer un espace hôpital', 'Create a hospital space')}</Btn><Btn to="/login" icon="user">{L('دخول الفريق', 'Connexion du personnel', 'Staff sign-in')}</Btn></div></section>
  <footer><div className="wrap band st"><p>{L('Dorek لا يعوّض الطبيب ولا الإسعاف. في حالة خطر اتصل بـ 190.', 'Dorek ne remplace ni un médecin ni les secours. En cas de danger, appelez le 190.', 'Dorek doesn’t replace a doctor or emergency services. In danger, call 190.')}</p><p className="sm">{L('موقعك لا يُرسل أبدًا: هاتفك يحسب المسافة وحده.', 'Votre position n’est jamais envoyée : votre téléphone calcule la distance lui-même.', 'Your location is never sent: your phone works out the distance itself.')}</p></div></footer></>;
}
