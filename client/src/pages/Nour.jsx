import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { Icon, Picto } from '../pictos.jsx';
import { Speak, Title, usePage } from '../ui.jsx';
import { L, getLang, useLang } from '../lib/lang.js';
import { api, useLive, useUser } from '../lib/api.js';
import { assist, canListen, listen } from '../lib/voice.js';
import { load, myTickets } from '../lib/store.js';
import { answer, unknown } from '../lib/nour.js';
import { statusText } from '../lib/status.js';

export default function Nour() {
  const lang = useLang(), user = useUser(), tk = myTickets()[0]?.token, { data: v, reload } = useLive(tk ? `/t/${tk}` : null, 8000), slug = load('hospital') || 'demo', { data: h } = useLive(`/h/${slug}`, 0), [me, setMe] = useState({ appointments: [], doses: [] }), [log, setLog] = useState([]), [text, setText] = useState(''), [mic, setMic] = useState(false), [wait, setWait] = useState(false), box = useRef(null);
  const ctx = { ticket: v, ...me, services: h?.services || [], slug, user };
  usePage(L('نور', 'Nour', 'Nour'), L('أنا نور. اكتب سؤالك، أو اضغط على الميكروفون وتكلّم.', 'Je suis Nour. Écrivez votre question, ou touchez le micro et parlez.', 'I’m Nour. Type your question, or tap the microphone and speak.'));
  useEffect(() => { if (user?.role === 'patient') Promise.all([api.get('/me/appointments'), api.get('/me/prescriptions')]).then(([appointments, p]) => setMe({ appointments, doses: p.list.flatMap(r => r.items.filter(i => i.left > 0).flatMap(i => i.times.map(minute => ({ minute, name: i.name })))).sort((a, b) => a.minute - b.minute) })).catch(() => {}); }, [user]);
  useEffect(() => { setLog([{ ...answer('hello', ctx) }]); }, [lang]);
  useEffect(() => { box.current?.scrollTo({ top: 1e6, behavior: 'smooth' }); }, [log, wait]);
  async function ask(x) { x = x.trim(); if (!x || wait) return; setText(''); setLog(l => [...l, { me: 1, x }]); let r = answer(x, ctx); if (!r) { setWait(true); r = await api.post('/nour', { text: x, lang: getLang(), token: tk }).then(d => ({ x: d.text })).catch(() => ({ x: unknown() })); setWait(false); } setLog(l => [...l, r]); assist(r.x); }
  const act = async a => { const r = await api.post(`/t/${tk}/${a}`).catch(() => null); if (r) { reload(); setLog(l => [...l, { x: statusText(r) }]); assist(statusText(r)); } };
  return <section className="wrap band"><div className="chat"><div className="row"><Picto n="nour" className="av" /><div><Title>{L('نور', 'Nour', 'Nour')}</Title><p className="soft">{L('تجاوبك بالتونسي على دورك، مواعيدك ودواياتك. ما تعوّضش الطبيب.', 'Répond sur votre tour, vos rendez-vous et vos médicaments. Ne remplace pas le médecin.', 'Answers about your turn, appointments and medicines. Doesn’t replace a doctor.')}</p></div></div>
    <div className="msgs" ref={box} role="log" aria-live="polite">{log.map((m, i) => <div key={i} className="mw"><div className={`m ${m.me ? 'u' : m.urgent ? 'e' : 'n'}`} dir="auto">{m.x}</div>{!m.me && <Speak text={m.x} />}{m.b?.length > 0 && <div className="row bb">{m.b.map(b => (b.act ? <button key={b.t} className="b s" onClick={() => act(b.act)}>{b.t}</button> : b.to.startsWith('tel:') ? <a key={b.t} className="b k" href={b.to}>{b.t}</a> : <Link key={b.t} className="b s" to={b.to}>{b.t}</Link>))}</div>}</div>)}{wait && <div className="m n dots"><i /><i /><i /></div>}</div>
    <div className="row">{[L('وقتاش نخرج من الدار؟', 'Quand dois-je partir ?', 'When should I leave?'), L('قدّاش باقيلي؟', 'Combien avant mon tour ?', 'How long until my turn?'), L('شنوة نجيب معايا للموعد؟', 'Quels papiers apporter ?', 'Which papers should I bring?')].map(q => <button key={q} className="b s" onClick={() => ask(q)}>{q}</button>)}</div>
    <form className="ask" onSubmit={e => { e.preventDefault(); ask(text); }}>{canListen() && <button type="button" className="b k" aria-pressed={mic} aria-label={L('تكلّم', 'Parler', 'Speak')} onClick={() => listen(ask, setMic, () => setLog(l => [...l, { x: L('الميكروفون غير متاح. اكتب سؤالك.', 'Micro indisponible. Écrivez votre question.', 'No microphone. Type your question.') }]))}><Icon n="mic" /></button>}<input value={text} onChange={e => setText(e.target.value)} placeholder={mic ? L('أسمعك…', 'Je vous écoute…', 'Listening…') : L('اكتب سؤالك', 'Écrivez votre question', 'Type your question')} aria-label={L('سؤالك', 'Votre question', 'Your question')} autoComplete="off" /><button className="b p" aria-label={L('أرسل', 'Envoyer', 'Send')}><Icon n="send" /></button></form></div></section>;
}
