// Lire à voix haute, écouter, sonner et vibrer.
import { useSyncExternalStore } from 'react';
import { getLang } from './lang.js';
import { load, save } from './store.js';

/* ---- préférences d'accès : aide vocale, taille, contraste, calme ---- */
let prefs = { assist: false, size: 1, contrast: false, calm: false, ...load('prefs', {}) };
const subs = new Set();
const apply = () => { const r = document.documentElement; r.style.setProperty('--fs', prefs.size); r.toggleAttribute('data-hc', prefs.contrast); r.toggleAttribute('data-calm', prefs.calm); r.toggleAttribute('data-assist', prefs.assist); };
apply();
export const getPrefs = () => prefs;
export const setPrefs = p => { prefs = { ...prefs, ...p }; save('prefs', prefs); apply(); subs.forEach(f => f()); };
export const usePrefs = () => useSyncExternalStore(f => { subs.add(f); return () => subs.delete(f); }, getPrefs);

/* ---- voix ---- */
let custom = null; // l'aperçu dans Claude fournit sa propre voix
export const useCustomVoice = v => { custom = v; };
let voices = []; const readVoices = () => { try { voices = speechSynthesis.getVoices(); } catch { /* pas de voix */ } };
if ('speechSynthesis' in globalThis) { readVoices(); speechSynthesis.addEventListener?.('voiceschanged', readVoices); }
const bestVoice = l => voices.find(v => v.lang === 'ar-TN' && l === 'ar') || voices.find(v => v.lang.toLowerCase().startsWith(l) && v.localService) || voices.find(v => v.lang.toLowerCase().startsWith(l));
export const hasVoice = () => !!custom || !voices.length || !!bestVoice(getLang());
export function hush() { try { custom?.stop(); speechSynthesis.cancel(); } catch { /* rien à arrêter */ } }
export function say(text, lang = getLang()) {
  const t = String(text || '').replace(/\s+/g, ' ').trim().slice(0, 1500); if (!t) return; hush();
  if (custom) return custom.speak(t, lang);
  try { const u = new SpeechSynthesisUtterance(t), v = bestVoice(lang); if (v) u.voice = v; u.lang = v?.lang || { ar: 'ar-SA', fr: 'fr-FR', en: 'en-GB' }[lang]; u.rate = 0.95; speechSynthesis.speak(u); } catch { /* appareil sans voix */ }
}
/** Lit seulement si l'aide vocale est activée. */
export const assist = text => { if (prefs.assist) say(text); };

/* ---- écoute ---- */
const SR = globalThis.SpeechRecognition || globalThis.webkitSpeechRecognition; let rec = null, blocked = !SR;
export const canListen = () => !blocked;
export function listen(onText, onState = () => {}, onFail = () => {}) {
  if (blocked) return onFail(); if (rec) { rec.stop(); return; } hush(); rec = new SR(); rec.lang = { ar: 'ar-TN', fr: 'fr-FR', en: 'en-US' }[getLang()]; onState(true);
  rec.onresult = e => onText(e.results[0][0].transcript); rec.onerror = e => { if (['not-allowed', 'service-not-allowed', 'audio-capture'].includes(e.error)) { blocked = true; onFail(); } }; rec.onend = () => { rec = null; onState(false); };
  try { rec.start(); } catch { rec = null; onState(false); onFail(); }
}

/* ---- sonnerie : trois notes montantes, reconnaissables sans regarder ---- */
let audio;
/** Vibre seulement si la personne a déjà touché la page (sinon le navigateur refuse). */
export const buzz = p => { try { if (navigator.userActivation?.hasBeenActive !== false) navigator.vibrate?.(p); } catch { /* pas de vibreur */ } };
export function chime(urgent) { try { audio ||= new AudioContext(); audio.resume(); const t = audio.currentTime; [523, 659, 784, ...(urgent ? [784, 1047] : [])].forEach((f, i) => { const o = audio.createOscillator(), g = audio.createGain(); o.frequency.value = f; o.connect(g).connect(audio.destination); g.gain.setValueAtTime(0.0001, t + i * 0.18); g.gain.exponentialRampToValueAtTime(0.25, t + i * 0.18 + 0.02); g.gain.exponentialRampToValueAtTime(0.0001, t + i * 0.18 + 0.34); o.start(t + i * 0.18); o.stop(t + i * 0.18 + 0.36); }); } catch { /* son bloqué */ } buzz(urgent ? [400, 150, 400, 150, 600] : [200]); }
