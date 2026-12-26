// La porte : fermée quand il n'y a aucune raison de sortir, entrouverte quand il faut se préparer, ouverte quand il faut partir.
import { useEffect, useMemo, useRef } from 'react';
import { L, getLang } from './lib/lang.js';

function studs(){
  const o = [], dot = (x, y, r = 2.7) => o.push(`<circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="${r}"/>`);
  for (let y = 214; y <= 456; y += 11) { dot(142, y); dot(248, y); }
  for (let a = 0; a <= 88; a += 5.6) { const r = 117, t = Math.PI + a * Math.PI / 180; dot(260 + r * Math.cos(t), 200 + r * Math.sin(t)); }
  for (let y = 92; y < 214; y += 11) dot(248, y);
  for (let x = 153; x < 246; x += 10.5) { dot(x, 456); dot(x, 330); dot(x, 214); }
  for (let k = 0; k < 24; k++) { const a = k / 24 * 2 * Math.PI; dot(195 + 32 * Math.cos(a), 272 + 32 * Math.sin(a), 2.4); }
  for (let k = 0; k < 16; k++) { const a = k / 16 * 2 * Math.PI, r = k % 2 ? 10 : 22; dot(195 + r * Math.cos(a), 272 + r * Math.sin(a), 2.4); }
  for (let k = -4; k <= 4; k++) { const d = 44 - Math.abs(k) * 11; dot(195 + k * 9, 393 - d, 2.4); dot(195 + k * 9, 393 + d, 2.4); }
  dot(195, 393, 5);
  for (let k = 0; k < 9; k++) { const a = Math.PI * (1.02 + k / 8 * .5); dot(262 + 74 * Math.cos(a), 204 + 74 * Math.sin(a), 2.4); }
  return o.join('');
}
const LEAF = `<path d="M130 470V200A130 130 0 0 1 260 70V470Z" fill="var(--door)"/><path d="M130 470V200A130 130 0 0 1 260 70V470Z" fill="none" stroke="var(--door-d)" stroke-width="5"/><path d="M137 330H257M137 210H257" stroke="var(--door-d)" stroke-width="2" opacity=".6"/><g fill="#0b1a3a">${studs()}</g><path d="M236 306a10 13 0 1 0 .1 0M236 300v8" fill="none" stroke="#0b1a3a" stroke-width="4.5" stroke-linecap="round"/>`;
function petals(cx, cy, n, sp, seed){ let s = seed, r = () => (s = (s * 16807) % 2147483647) / 2147483647, o = '';
  for (let i = 0; i < n; i++) { const a = r() * 6.28, d = Math.sqrt(r()) * sp, x = cx + d * Math.cos(a) * 1.25, y = cy + d * Math.sin(a) * .8, k = r(); o += `<path transform="translate(${x.toFixed(0)} ${y.toFixed(0)}) rotate(${(r() * 360).toFixed(0)}) scale(${(.7 + r() * .6).toFixed(2)})" d="M0 0C-7-3-7-11 0-13C7-11 7-3 0 0Z" fill="${k < .16 ? '#2f7d4f' : k < .55 ? '#d6246e' : k < .8 ? '#e84f8f' : '#a81455'}"/>`; }
  return o; }
const TILE = `<pattern id="zel" width="44" height="44" patternUnits="userSpaceOnUse"><rect width="44" height="44" fill="var(--tile)"/><path d="M22 3l5.6 13.4L41 22l-13.4 5.6L22 41l-5.6-13.4L3 22l13.4-5.6Z" fill="var(--door)"/><circle cx="22" cy="22" r="4.6" fill="var(--tile)"/><path d="M0 0h9L0 9ZM44 0v9l-9-9ZM0 44v-9l9 9ZM44 44h-9l9-9Z" fill="#d6246e"/><path d="M0 0H44V44H0Z" fill="none" stroke="var(--door)" stroke-opacity=".35"/></pattern>`;
function draw(lang){
  return `<svg class="scene" viewBox="0 0 520 540" preserveAspectRatio="xMidYMid meet" role="img" aria-labelledby="scT">
  <title id="scT">${L('باب المنزل: يُفتح عندما يحين وقت الخروج إلى المستشفى', 'La porte de la maison : elle s’ouvre quand il est temps de partir à l’hôpital', 'The front door: it opens when it is time to leave for the hospital')}</title>
  <defs>${TILE}<linearGradient id="sky" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#5aa9ff"/><stop offset="1" stop-color="#d8f0ff"/></linearGradient>
  <linearGradient id="spill" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#fff3c4" stop-opacity=".95"/><stop offset="1" stop-color="#fff3c4" stop-opacity="0"/></linearGradient>
  <clipPath id="arc"><path d="M130 470V200A130 130 0 0 1 390 200V470Z"/></clipPath></defs>
  <g transform="${lang === 'ar' ? '' : 'translate(-1056 0)'}"><rect y="-700" width="1576" height="1300" fill="var(--wall)"/>
  <rect y="352" width="1576" height="118" fill="url(#zel)"/><rect y="346" width="1576" height="8" fill="var(--door)"/>
  <rect y="470" width="1576" height="800" fill="var(--floor)"/><rect y="470" width="1576" height="7" fill="#0b1a3a" opacity=".14"/></g><g class="inn" transform="${lang === 'ar' ? 'translate(-1576 0)' : 'translate(520 0)'}"><rect y="-700" width="1576" height="1300" fill="var(--wall)"/>
  <rect y="352" width="1576" height="118" fill="url(#zel)"/><rect y="346" width="1576" height="8" fill="var(--door)"/>
  <rect y="470" width="1576" height="800" fill="var(--floor)"/><rect y="470" width="1576" height="7" fill="#0b1a3a" opacity=".14"/></g>
  <path d="M112 470V200A148 148 0 0 1 408 200V470H390V200A130 130 0 0 0 130 200V470Z" fill="#ead9a8"/><path d="M408 470V200A148 148 0 0 0 260 52V70A130 130 0 0 1 390 200V470Z" fill="#d2bb7d"/>
  <g clip-path="url(#arc)">
    <rect x="130" y="70" width="260" height="400" fill="url(#sky)"/><circle cx="330" cy="128" r="22" fill="#fff6d0"/>
    <path d="M130 318H390V340H130Z" fill="#2c7fd0"/><path d="M130 336H390V470H130Z" fill="#e9dfc4"/>
    <g class="hosp"><path d="M206 246H314V346H206Z" fill="#fff"/><path d="M290 246H314V346H290Z" fill="#cfe0f5"/><path d="M236 246V226A24 20 0 0 1 284 226V246Z" fill="#fff"/><rect x="246" y="222" width="28" height="28" rx="3" fill="#d6246e"/><path d="M253 228V244M267 228V244M253 236H267" stroke="#fff" stroke-width="4"/>
      <g fill="#1250b8"><path d="M250 346V322A10 10 0 0 1 270 322V346Z"/><path d="M216 280V272A7 7 0 0 1 230 272V280ZM216 306V298A7 7 0 0 1 230 298V306ZM290 280V272A7 7 0 0 1 304 272V280ZM290 306V298A7 7 0 0 1 304 298V306Z"/></g></g>
    <path d="M250 346H270L352 470H168Z" fill="#8a94a8"/><path d="M260 352V362M260 374V390M260 406V430M260 446V470" stroke="#fff" stroke-width="4"/>
    <path d="M130 200L196 262V400L130 470Z" fill="#fff"/><path d="M130 200L196 262V276L130 218Z" fill="#dbe6f5"/><path d="M150 330A12 18 0 0 1 174 324V384L150 406Z" fill="#1250b8"/>
    <path d="M390 180L326 258V396L390 470Z" fill="#dfe9f7"/><path d="M346 320A10 16 0 0 1 366 326V402L346 382Z" fill="#0d3f94"/>
    ${petals(352, 214, 90, 46, 77)}${petals(380, 268, 50, 26, 31)}
  </g>
  <path class="spill" d="M136 470H384L470 540H50Z" fill="url(#spill)"/>
  <g class="leaf lf">${LEAF}</g><g class="leaf rt"><g transform="translate(520 0) scale(-1 1)">${LEAF}</g></g>
  <g><circle cx="62" cy="170" r="43" fill="#0b1a3a"/><circle cx="62" cy="170" r="37" fill="#fff"/><path id="ckArc" fill="none" stroke="#d6246e" stroke-width="7"/>${Array.from({ length:12 }, (_, i) => { const a = i * Math.PI / 6; return `<circle cx="${(62 + 29 * Math.sin(a)).toFixed(1)}" cy="${(170 - 29 * Math.cos(a)).toFixed(1)}" r="${i % 3 ? 1.5 : 2.6}" fill="#0b1a3a"/>`; }).join('')}
    <path id="ckH" d="M62 170V152" stroke="#0b1a3a" stroke-width="5" stroke-linecap="round"/><path id="ckM" d="M62 170V143" stroke="#1250b8" stroke-width="3.4" stroke-linecap="round"/><circle cx="62" cy="170" r="4" fill="#0b1a3a"/></g>
  <g class="pin" transform="rotate(3 458 180)"><path d="M424 138H492V214l-5.7 6-5.7-6-5.7 6-5.7-6-5.6 6-5.7-6-5.7 6-5.7-6-5.6 6-5.7-6-5.7 6-5.7-6Z" fill="#fff" stroke="#0b1a3a" stroke-opacity=".2"/><circle cx="458" cy="140" r="5.5" fill="#d6246e"/><text id="scTk" x="458" y="178" text-anchor="middle" font-size="22" font-weight="700" fill="#0c1f45" direction="ltr"></text><text id="scBf" x="458" y="199" text-anchor="middle" font-size="13" fill="#0c1f45"></text></g>
  </svg>`;
}

/** open : 0 fermée, 0.32 entrouverte, 1 ouverte. leave : heure de départ, montrée en rose sur l'horloge. */
export default function Door({ open = 0, now = Date.now(), leave = null, code = '', note = '', unit = 60000 }) {
  const ref = useRef(null), lang = getLang(), html = useMemo(() => ({ __html: draw(lang) }), [lang]);
  useEffect(() => {
    const el = ref.current, $ = id => el.querySelector('#' + id), d = new Date(now), min = d.getMinutes() + d.getSeconds() / 60, h = (d.getHours() % 12) + min / 60;
    el.firstElementChild.style.setProperty('--o', open);
    $('ckH').setAttribute('transform', `rotate(${(h * 30).toFixed(1)} 62 170)`); $('ckM').setAttribute('transform', `rotate(${(min * 6).toFixed(1)} 62 170)`);
    const left = leave ? (leave - now) / unit : 0; let path = '';
    if (left > 0.3 && left < 59) { const a = min * 6, b = a + left * 6, pt = g => [62 + 40 * Math.sin((g * Math.PI) / 180), 170 - 40 * Math.cos((g * Math.PI) / 180)].map(v => v.toFixed(1)).join(' '); path = `M${pt(a)}A40 40 0 ${left > 30 ? 1 : 0} 1 ${pt(b)}`; }
    $('ckArc').setAttribute('d', path); $('scTk').textContent = code; $('scBf').textContent = note; el.querySelector('.pin').style.display = code ? '' : 'none';
  });
  return <div ref={ref} className="door-wrap" dangerouslySetInnerHTML={html} />;
}
