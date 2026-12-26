import test from 'node:test';
import assert from 'node:assert/strict';
import { travelMin, roadKm, estimate, plan, phaseOf, learnedAvg } from '../shared/estimate.js';
import { alertText, duration, clock, dayOf, atTunis, addDays, isHoliday, LANGS } from '../shared/i18n.js';
import { allergyConflict } from '../shared/catalog.js';

const T = Date.parse('2027-01-11T09:00:00+01:00'), M = 60000, q = (o = {}) => ({ doctors: 1, avg: 10, delay: 0, scale: 1, serving: [{ started: T }], ...o });
test('trajet : plus long en bus qu’en voiture, zéro km = temps fixe', () => { assert.ok(travelMin(10, 'bus') > travelMin(10, 'car')); assert.equal(travelMin(0, 'car'), 6); assert.equal(travelMin(0, 'walk'), 0); });
test('distance : Sousse - Monastir environ 25 km par la route', () => { const d = roadKm({ lat: 35.8256, lng: 10.6084 }, { lat: 35.7643, lng: 10.8113 }); assert.ok(d > 20 && d < 30, d); });
test('estimation : augmente avec la place, diminue avec les médecins', () => { const a = estimate(q(), 2, T).at, b = estimate(q(), 5, T).at, c = estimate(q({ doctors: 2 }), 5, T).at; assert.ok(b > a && c < b); assert.ok(estimate(q(), 5, T).lo < b && estimate(q(), 5, T).hi > b); });
test('départ = début de la fourchette - trajet - marge', () => { const p = plan(q(), 9, { km: 10, mode: 'car', place: 'home' }, 10, T); assert.ok(Math.abs(p.leave - (p.lo - p.trip - 10 * M)) < 1); });
test('file courte : on part maintenant et le tour n’est jamais avant l’arrivée', () => { const p = plan(q({ serving: [] }), 0, { km: 20, mode: 'car', place: 'home' }, 10, T); assert.equal(p.leave, T); assert.ok(p.at >= T + p.trip); assert.equal(phaseOf({ state: 'waiting', place: 'home' }, p, T), 'go'); });
test('phases : rester, se préparer, partir, retard', () => { const ph = d => phaseOf({ state: 'waiting', place: 'home' }, { leave: T + d * M, unit: M }, T); assert.deepEqual([ph(40), ph(10), ph(0), ph(-20)], ['stay', 'ready', 'go', 'late']); });
test('durée apprise : proche du réglage au début, des vraies durées ensuite', () => { assert.equal(learnedAvg(10, []), 10); const l = learnedAvg(10, Array(15).fill(20)); assert.ok(l > 17 && l < 20); assert.equal(learnedAvg(10, [500]), 10); });
test('toutes les alertes existent dans les trois langues', () => { for (const k of ['took', 'ready', 'go', 'late', 'arrived', 'near', 'called', 'missed', 'moved', 'delay', 'rx', 'cancelled', 'rdv7', 'rdv1', 'dose']) for (const l of LANGS) { const s = alertText(l, k, { code: 'C001', service: ['ا', 'b', 'c'], room: '3' }, { min: 5, n: 2, day: '2027-01-12', time: '09:00', prep: 'x', name: 'M' }); assert.ok(s.length > 8 && !/undefined|NaN/.test(s), `${k} ${l}: ${s}`); } });
test('durées et heures tunisiennes', () => { assert.equal(duration('fr', 65), '1 h 05'); assert.equal(duration('ar', 2), 'دقيقتين'); assert.equal(clock(T), '09:00'); assert.equal(dayOf(Date.parse('2027-01-11T23:30:00Z')), '2027-01-12'); assert.equal(atTunis('2027-01-11', 540), T); assert.equal(addDays('2027-01-31', 1), '2027-02-01'); assert.ok(isHoliday('2027-01-14')); });
test('allergies : familles de médicaments', () => { assert.equal(allergyConflict('Amoxicilline 500 mg', ['penicillin']), 'penicillin'); assert.equal(allergyConflict('Paracétamol', ['penicillin']), null); assert.equal(allergyConflict('Ibuprofène', ['nsaid']), 'nsaid'); });
