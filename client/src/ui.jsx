// Briques communes : page, boutons, en-têtes, messages.
import { useEffect, useId, useRef, useState, useSyncExternalStore } from 'react';
import { Link, NavLink, useLocation, useNavigate } from 'react-router-dom';
import qrcode from 'qrcode-generator';
import { L, setLang, useLang, errText } from './lib/lang.js';
import { homeOf, logout, useUser } from './lib/api.js';
import { assist, chime, hush, say, setPrefs, usePrefs } from './lib/voice.js';
import { Icon, Logo, Picto } from './pictos.jsx';

/* ---- messages courts ---- */
let toasts = []; const subs = new Set(), tell = () => subs.forEach(f => f());
export function toast(text, kind = 'ok') { const t = { id: Math.random(), text, kind }; toasts = [...toasts.slice(-1), t]; tell(); assist(text); setTimeout(() => { toasts = toasts.filter(x => x !== t); tell(); }, 6500); }
export const oops = e => toast(errText(e), 'bad');
export function Toasts() { const list = useSyncExternalStore(f => { subs.add(f); return () => subs.delete(f); }, () => toasts); return <div id="toasts" role="status" aria-live="polite">{list.map(t => <div key={t.id} className={`toast ${t.kind}`}><Icon n={t.kind === 'bad' ? 'alert' : t.kind === 'go' ? 'bell' : 'check'} /><p>{t.text}</p></div>)}</div>; }

/* ---- lecture de la page ---- */
let pageText = () => '';
export const readPage = () => say(pageText());
/** Chaque page donne le texte à lire. Avec l'aide vocale, il est lu à l'arrivée. */
export function usePage(title, text, ready = true) {
  const ref = useRef(null), said = useRef(''), lang = useLang(); pageText = () => (typeof text === 'function' ? text() : text) || title;
  useEffect(() => { document.title = `${title} · Dorek`; const k = title + lang; if (ready && said.current !== k) { said.current = k; assist(pageText()); } }, [title, lang, ready]);
  return ref;
}
export const Title = ({ children, className = '' }) => { const r = useRef(null); useEffect(() => { r.current?.focus({ preventScroll: true }); }, []); return <h1 tabIndex={-1} ref={r} className={className}>{children}</h1>; };

/* ---- boutons ---- */
export function Btn({ kind = '', icon, busy, children, to, onClick, small, ...rest }) {
  const [wait, setWait] = useState(false), alive = useRef(true); useEffect(() => { alive.current = true; return () => { alive.current = false; }; }, []);
  const cls = `b ${kind} ${small ? 's' : ''}`, body = <>{icon && <Icon n={icon} />}{children}</>; if (to) return <Link className={cls} to={to} {...rest}>{body}</Link>;
  return <button type="button" className={cls} {...rest} disabled={rest.disabled || busy || wait} onClick={async e => { if (!onClick) return; const r = onClick(e); if (r?.then) { setWait(true); try { await r; } catch (x) { oops(x); } finally { if (alive.current) setWait(false); } } }}>{body}</button>;
}
export const Speak = ({ text, label }) => <button type="button" className="spk" aria-label={label || L('اسمع', 'Écouter', 'Listen')} onClick={e => { e.preventDefault(); e.stopPropagation(); say(typeof text === 'function' ? text() : text); }}><Icon n="sound" /></button>;
/** Un choix illustré, en forme de porte. Appuyer dit son nom si l'aide vocale est activée. */
export const Tile = ({ pic, label, sub, on, onClick, disabled, say: s, ...rest }) => <button type="button" className="tile" aria-pressed={!!on} disabled={disabled} onClick={() => { assist(s || `${label}. ${sub || ''}`); onClick(); }} {...rest}><Picto n={pic} /><b>{label}</b>{sub && <small>{sub}</small>}</button>;
export const Seg = ({ value, options, onChange, label }) => <div className="seg" role="group" aria-label={label}>{options.map(([v, t, i]) => <button type="button" key={v} aria-pressed={v === value} onClick={() => { assist(t); onChange(v); }}>{i && <Icon n={i} />}{t}</button>)}</div>;
export function Field({ label, hint, as: As = 'input', children, ...rest }) { const id = useId(); return <div className="fld"><label htmlFor={id}>{label}<As id={id} aria-describedby={hint ? id + 'h' : undefined} {...rest}>{children}</As></label>{hint && <span id={id + 'h'} className="sm soft">{hint}</span>}</div>; }
export const Check = ({ children, ...rest }) => <label className="in"><input type="checkbox" {...rest} />{children}</label>;
export const Num = ({ children }) => <bdi dir="ltr" className="num">{children}</bdi>;
export const Loading = ({ error, retry }) => <div className="wrap band st" role="status">{error ? <><p>{errText(error)}</p>{retry && <div><Btn onClick={retry} icon="reset">{L('حاول من جديد', 'Réessayer', 'Try again')}</Btn></div>}</> : <div className="dots" aria-label={L('جارٍ التحميل', 'Chargement', 'Loading')}><i /><i /><i /></div>}</div>;
export function QR({ text, label }) { const q = qrcode(0, 'M'); q.addData(text); q.make(); const n = q.getModuleCount(); let d = ''; for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) if (q.isDark(y, x)) d += `M${x} ${y}h1v1h-1z`; return <svg className="qr" viewBox={`-2 -2 ${n + 4} ${n + 4}`} role="img" aria-label={label || 'QR'}><path d={d} fill="#0c1f45" /></svg>; }
export function Modal({ title, onClose, children }) { const r = useRef(null); useEffect(() => { const d = r.current; d.showModal(); return () => d.close(); }, []); return <dialog ref={r} className="modal" onCancel={e => { e.preventDefault(); onClose(); }} onClick={e => e.target === r.current && onClose()}><div className="st"><div className="row sp"><h2>{title}</h2><button className="hb" onClick={onClose} aria-label={L('إغلاق', 'Fermer', 'Close')}><Icon n="x" /></button></div>{children}</div></dialog>; }
/** Demande de confirmation dans la page. */
export function useConfirm() { const [q, set] = useState(null); return [q && <Modal title={q.title} onClose={() => set(null)}><p>{q.text}</p><div className="row"><Btn kind="k" onClick={async () => { await q.run(); set(null); }}>{q.yes}</Btn><Btn onClick={() => set(null)}>{L('رجوع', 'Retour', 'Back')}</Btn></div></Modal>, (title, text, yes, run) => { assist(`${title}. ${text}`); set({ title, text, yes, run }); }]; }

/* ---- en-tête et accès ---- */
export const LangPick = () => { const l = useLang(); return <select className="lg" value={l} onChange={e => setLang(e.target.value)} aria-label={L('اللغة', 'Langue', 'Language')}><option value="ar">العربية</option><option value="fr">Français</option><option value="en">English</option></select>; };
export function Access({ onClose }) {
  const p = usePrefs(), nav = useNavigate();
  return <Modal title={L('سهولة الاستعمال', 'Accessibilité', 'Accessibility')} onClose={onClose}>
    <Check checked={p.assist} onChange={e => { setPrefs({ assist: e.target.checked }); if (e.target.checked) say(L('المساعدة الصوتية تعمل. اضغط على أي شيء لتسمع اسمه.', 'Aide vocale activée. Touchez un élément pour entendre son nom.', 'Voice help is on. Tap anything to hear its name.')); else hush(); }}>{L('مساعدة صوتية: اقرأ لي كل صفحة وكل زر', 'Aide vocale : lire chaque page et chaque bouton', 'Voice help: read me every page and button')}</Check>
    <div className="st"><b>{L('حجم الخط', 'Taille du texte', 'Text size')}</b><Seg value={p.size} onChange={size => setPrefs({ size })} options={[[1, L('عادي', 'Normal', 'Normal')], [1.2, L('كبير', 'Grand', 'Large')], [1.4, L('كبير جدًا', 'Très grand', 'Very large')]]} /></div>
    <Check checked={p.contrast} onChange={e => setPrefs({ contrast: e.target.checked })}>{L('تباين قوي: أبيض وأصفر على أسود', 'Contraste fort : blanc et jaune sur noir', 'High contrast: white and yellow on black')}</Check>
    <Check checked={p.calm} onChange={e => setPrefs({ calm: e.target.checked })}>{L('إيقاف الحركة', 'Arrêter les animations', 'Stop animations')}</Check>
    <Btn kind="p" icon="sound" onClick={() => { onClose(); nav('/voice'); }}>{L('وضع الصوت الكامل (للمكفوفين)', 'Mode tout vocal (non-voyants)', 'Full voice mode (for blind users)')}</Btn></Modal>;
}
export function Header({ staff }) {
  const [acc, setAcc] = useState(false), u = useUser(), nav = useNavigate(); useLang();
  return <><a className="skip" href="/voice" onClick={e => { e.preventDefault(); nav('/voice'); }}>{L('وضع الصوت للمكفوفين', 'Mode vocal pour non-voyants', 'Voice mode for blind users')}</a>
    <header className="top"><Link className="brand" to={staff ? homeOf(u) : '/'}><Logo /><b>{L('دورك', 'Dorek', 'Dorek')}</b></Link>
      <button className="hb listen" onClick={readPage}><Icon n="sound" /><span>{L('اسمع الصفحة', 'Écouter', 'Listen')}</span></button><button className="hb" onClick={() => setAcc(true)} aria-label={L('سهولة الاستعمال', 'Accessibilité', 'Accessibility')}><Icon n="acc" /></button><LangPick />
      {staff && u && <button className="hb" onClick={async () => { await logout(); nav('/login'); }} title={u.name}><Icon n="user" /><span>{L('خروج', 'Sortir', 'Sign out')}</span></button>}</header>{acc && <Access onClose={() => setAcc(false)} />}</>;
}
export function PatientShell({ children }) {
  useLang(); const loc = useLocation(), items = [['/', 'house', L('البداية', 'Accueil', 'Home')], ['/my-ticket', 'ticket', L('تذكرتي', 'Mon ticket', 'My ticket')], ['/me', 'folder', L('صحتي', 'Ma santé', 'My health')], ['/nour', 'nour', L('نور', 'Nour', 'Nour')]], on = p => (p === '/' ? loc.pathname === '/' || loc.pathname.startsWith('/take') : p === '/my-ticket' ? loc.pathname.startsWith('/t/') || loc.pathname === p : loc.pathname.startsWith(p));
  return <><Header /><main>{children}</main><nav className="dock" aria-label={L('الأقسام', 'Rubriques', 'Sections')}>{items.map(([to, p, t]) => <Link key={to} to={to} aria-current={on(to) ? 'page' : undefined}><Picto n={p} /><span>{t}</span></Link>)}</nav></>;
}
export function StaffShell({ children }) {
  useLang(); const u = useUser(), slug = u?.hospital?.slug, tabs = { doctor: [['/doctor', 'steth', L('مرضاي', 'Mes patients', 'My patients')]], reception: [['/desk', 'desk', L('الاستقبال', 'Accueil', 'Front desk')]], admin: [['/admin', 'gear', L('المستشفى', 'Hôpital', 'Hospital')], ['/stats', 'chart', L('لوحة BI', 'Tableau BI', 'BI dashboard')], ['/desk', 'desk', L('الاستقبال', 'Accueil', 'Front desk')]], owner: [['/owner', 'globe', L('كل المستشفيات', 'Tous les hôpitaux', 'All hospitals')]] }[u?.role] || [];
  return <><Header staff /><nav className="main" aria-label={L('الأقسام', 'Rubriques', 'Sections')}><div className="wrap">{tabs.map(([to, i, t]) => <NavLink key={to} to={to}><Icon n={i} />{t}</NavLink>)}{slug && u.role !== 'owner' && <><NavLink to={`/screen/${slug}`}><Icon n="screen" />{L('شاشة القاعة', 'Écran de salle', 'Room screen')}</NavLink>{u.role !== 'doctor' && <NavLink to={`/kiosk/${slug}`}><Icon n="kiosk" />{L('جهاز التذاكر', 'Borne', 'Kiosk')}</NavLink>}</>}<span className="who">{u?.name}{u?.hospital && <> <small>{L(...u.hospital.name)}</small></>}</span></div></nav><main>{children}</main></>;
}
/** Avec l'aide vocale, toucher un bouton ou un lien dit son nom. */
export function AssistListener() { const p = usePrefs(); useEffect(() => { if (!p.assist) return; const f = e => { const b = e.target.closest?.('button,a,label,select'); if (b && !b.classList.contains('tile') && !b.classList.contains('spk') && !b.classList.contains('listen')) say(b.getAttribute('aria-label') || b.innerText); }; document.addEventListener('pointerdown', f, true); return () => document.removeEventListener('pointerdown', f, true); }, [p.assist]); return null; }
export { chime };
export function useNow(ms = 1000) { const [n, set] = useState(Date.now()); useEffect(() => { const t = setInterval(() => set(Date.now()), ms); return () => clearInterval(t); }, [ms]); return n; }
