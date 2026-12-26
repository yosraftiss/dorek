import { useEffect, useState } from 'react';
import { Navigate, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { Picto } from '../pictos.jsx';
import { Btn, Check, Loading, Num, Speak, Tile, Title, oops, usePage } from '../ui.jsx';
import { L, getLang, mins, pick } from '../lib/lang.js';
import { api, useLive, useUser } from '../lib/api.js';
import { assist } from '../lib/voice.js';
import { load, rememberTicket, save } from '../lib/store.js';
import { hhmm } from '../../../shared/i18n.js';
import { roadKm } from '../../../shared/estimate.js';

export function ChooseHospital() {
  const { data, error, reload } = useLive('/hospitals', 0), nav = useNavigate(), t = L('أي مستشفى؟', 'Quel hôpital ?', 'Which hospital?');
  usePage(t, () => `${t} ${(data || []).map(h => pick(h.name)).join('. ')}`, !!data);
  if (!data) return <Loading error={error} retry={reload} />; if (data.length === 1) return <Navigate to={`/take/${data[0].slug}`} replace />;
  return <section className="wrap band st"><Title>{t}</Title><div className="tiles wide">{data.map(h => <Tile key={h.slug} pic="hospital" label={pick(h.name)} sub={`${h.city}${h.open ? '' : ' · ' + L('مغلق', 'fermé', 'closed')}`} onClick={() => nav(`/take/${h.slug}`)} />)}</div></section>;
}

export default function Take() {
  const { slug } = useParams(), [q] = useSearchParams(), nav = useNavigate(), user = useUser(), { data: h, error, reload } = useLive(`/h/${slug}`, 8000);
  const [svc, setSvc] = useState(q.get('s') || ''), [step, setStep] = useState(q.get('s') ? 1 : 0), [km, setKm] = useState(load('km', 10)), [mode, setMode] = useState(load('mode', 'car')), [pri, setPri] = useState(false), [locate, setLocate] = useState(''), [kin, setKin] = useState(''), [family, setFamily] = useState([]);
  useEffect(() => { if (user?.role === 'patient') api.get('/me').then(m => setFamily(m.family)).catch(() => {}); }, [user]);
  const s = h?.services.find(x => x.id === svc), title = step === 0 ? L('أي طبيب تحتاج؟', 'Quel médecin ?', 'Which doctor?') : L('من أين تأتي؟', 'D’où venez-vous ?', 'Where are you coming from?');
  usePage(title, () => (step === 0 ? `${title} ${(h?.services || []).filter(x => x.open).map(x => pick(x.name)).join('. ')}` : `${title} ${L('اختر: قريب، متوسط، أو بعيد. ثم اضغط الزر الأزرق في الأسفل.', 'Choisissez : près, moyen ou loin. Puis appuyez sur le bouton bleu en bas.', 'Choose near, medium or far. Then press the blue button below.')}`), !!h);
  if (!h) return <Loading error={error} retry={reload} />;
  const zones = [[3, 'near', L('قريب', 'Près', 'Near'), L('أقل من 5 كم', 'moins de 5 km', 'under 5 km')], [10, 'mid', L('متوسط', 'Moyen', 'Medium'), L('5 إلى 15 كم', '5 à 15 km', '5 to 15 km')], [25, 'far', L('بعيد', 'Loin', 'Far'), L('أكثر من 15 كم', 'plus de 15 km', 'over 15 km')]];
  const gps = () => { setLocate('wait'); navigator.geolocation.getCurrentPosition(p => { const d = Math.max(0.5, +roadKm({ lat: p.coords.latitude, lng: p.coords.longitude }, h).toFixed(1)); setKm(d); setLocate('ok'); assist(L(`المسافة حوالي ${Math.round(d)} كيلومتر`, `Environ ${Math.round(d)} kilomètres`, `About ${Math.round(d)} kilometres`)); }, () => { setLocate('no'); assist(L('لم نجد موقعك. اختر المسافة.', 'Position introuvable. Choisissez la distance.', 'Location not found. Choose the distance.')); }, { timeout: 12000, maximumAge: 300000 }); };
  const take = async () => { const t = await api.post(`/h/${slug}/tickets`, { service: svc, km, mode, priority: pri, lang: getLang(), family: kin || undefined }); save('km', km); save('mode', mode); save('hospital', slug); rememberTicket(t); nav(`/t/${t.token}`); };
  const canGps = h.lat !== null && 'geolocation' in navigator && !globalThis.__DOREK_API__;
  return <section className="wrap band st take" key={step}><div className="row prog"><button className="b s" onClick={() => (step ? setStep(0) : nav('/'))}>{L('رجوع', 'Retour', 'Back')}</button><span className="pips" aria-label={L(`الخطوة ${step + 1} من 2`, `Étape ${step + 1} sur 2`, `Step ${step + 1} of 2`)}><i className="on" /><i className={step ? 'on' : ''} /></span><span className="soft">{pick(h.name)}</span></div>
    <Title>{title}</Title>
    {!h.open && <div className="warnb"><Picto n="chair" /><p>{L(`المستشفى مغلق الآن. يفتح على ${hhmm(h.openMin)}. يمكنك حجز موعد.`, `L’hôpital est fermé. Il ouvre à ${hhmm(h.openMin)}. Vous pouvez prendre rendez-vous.`, `The hospital is closed. It opens at ${hhmm(h.openMin)}. You can book an appointment.`)}</p><Btn to="/me/appointments">{L('موعد', 'Rendez-vous', 'Appointment')}</Btn></div>}
    {step === 0 ? <><div className="tiles">{h.services.map(x => <Tile key={x.id} pic={x.icon} label={pick(x.name)} on={svc === x.id} disabled={!x.open || !h.open} sub={x.open ? L(`${x.waiting} في الصف`, `${x.waiting} en attente`, `${x.waiting} waiting`) : L('مغلقة', 'fermé', 'closed')} say={`${pick(x.name)}. ${x.open ? L(`الانتظار حوالي ${mins(x.waitMin)}`, `Attente d’environ ${mins(x.waitMin)}`, `Wait of about ${mins(x.waitMin)}`) : ''}`} onClick={() => { setSvc(x.id); setStep(1); scrollTo(0, 0); }} />)}</div>
      <a className="danger" href="tel:190" onClick={() => assist(L('اتصل بالإسعاف 190', 'Appelez le SAMU au 190', 'Call the ambulance on 190'))}><Picto n="danger" /><span><b>{L('خطر؟ اتصل بـ 190', 'Danger ? Appelez le 190', 'Danger? Call 190')}</b><small>{L('ألم في الصدر، صعوبة في التنفّس، نزيف قوي، فقدان الوعي', 'Douleur à la poitrine, difficulté à respirer, forte hémorragie, perte de connaissance', 'Chest pain, trouble breathing, heavy bleeding, loss of consciousness')}</small></span></a></>
    : <>{s && <div className="chosen"><Picto n={s.icon} /><b>{pick(s.name)}</b><span className="soft">{L(`${s.waiting} في الصف`, `${s.waiting} en attente`, `${s.waiting} waiting`)}</span><Speak text={`${pick(s.name)}. ${mins(s.waitMin)}`} /></div>}
      {canGps && <button type="button" className={`gps ${locate}`} onClick={gps} disabled={locate === 'wait'}><Picto n="locate" /><span><b>{locate === 'wait' ? L('لحظة…', 'Un instant…', 'One moment…') : locate === 'ok' ? L('وجدنا موقعك', 'Position trouvée', 'Location found') : locate === 'no' ? L('لم نجد موقعك، اختر من الأسفل', 'Position introuvable, choisissez en dessous', 'Not found, choose below') : L('أنا هنا: احسب المسافة', 'Je suis ici : calculer la distance', 'I’m here: work out the distance')}</b><small>{locate === 'ok' ? <Num>{Math.round(km)} km</Num> : L('موقعك يبقى في هاتفك', 'Votre position reste dans votre téléphone', 'Your location stays on your phone')}</small></span></button>}
      <div className="tiles three">{zones.map(([k, p, t, d]) => <Tile key={p} pic={p} label={t} sub={d} on={locate !== 'ok' && km === k} onClick={() => { setKm(k); setLocate(''); }} />)}</div>
      <h2>{L('كيف تأتي؟', 'Comment venez-vous ?', 'How are you coming?')}</h2><div className="tiles three">{[['car', L('سيارة', 'Voiture', 'Car')], ['bus', L('حافلة أو لواج', 'Bus ou louage', 'Bus or louage')], ['walk', L('على القدمين', 'À pied', 'On foot')]].map(([m, t]) => <Tile key={m} pic={m} label={t} on={mode === m} onClick={() => setMode(m)} />)}</div>
      {family.length > 0 && <><h2>{L('لمن؟', 'Pour qui ?', 'For whom?')}</h2><div className="seg">{[{ id: '', name: L('أنا', 'moi', 'me') }, ...family].map(f => <button key={f.id} aria-pressed={kin === f.id} onClick={() => setKin(f.id)}>{f.name}</button>)}</div></>}
      <div className="care"><Picto n="care" /><Check checked={pri} onChange={e => { setPri(e.target.checked); assist(e.target.checked ? L('طلبت الأولوية', 'Priorité demandée', 'Priority requested') : ''); }}>{L('حمل، إعاقة أو كبير في السن: أحتاج أولوية', 'Grossesse, handicap ou grand âge : j’ai besoin d’une priorité', 'Pregnant, disabled or elderly: I need priority')}</Check></div>
      <Btn kind="p big wide" icon="ticket" onClick={take} disabled={!svc}>{L('خذ التذكرة', 'Prendre le ticket', 'Take the ticket')}</Btn></>}
  </section>;
}
export { oops };
