// Le calcul central de Dorek : quand passe mon tour, et quand dois-je partir ?
// Fichier partagé par le serveur, le navigateur et les tests.

export const NOSHOW = 0.06; // part moyenne des personnes absentes à l'appel
export const HOLD_PLACES = 3;
export const MODES = {
  car: { kmh: 32, fixed: 6 }, // fixed = se garer
  bus: { kmh: 20, fixed: 12 }, // fixed = attendre le bus ou le louage
  walk: { kmh: 4.6, fixed: 0 }
};

/** Durée du trajet en minutes. */
export function travelMin(km, mode = 'car') {
  const m = MODES[mode] || MODES.car;
  return m.fixed + (Math.max(0, km) / m.kmh) * 60;
}

/** Distance à vol d'oiseau en km, multipliée par 1,3 pour approcher la route. */
export function roadKm(a, b) {
  const r = Math.PI / 180, dLat = (b.lat - a.lat) * r, dLng = (b.lng - a.lng) * r;
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(a.lat * r) * Math.cos(b.lat * r) * Math.sin(dLng / 2) ** 2;
  return 6371 * 2 * Math.asin(Math.sqrt(h)) * 1.3;
}

/**
 * Heure de passage d'une personne.
 * queue = { doctors, avg, delay, scale, serving: [{ started }], waiting: [{ id }] }
 * scale > 1 accélère le temps : utilisé seulement par l'hôpital de démonstration.
 */
export function estimate(queue, index, now) {
  const unit = 60000 / (queue.scale || 1);
  const doctors = Math.max(1, queue.doctors), avg = queue.avg;
  let work = 0;
  for (const s of queue.serving) work += Math.max(avg * 0.18, avg - (now - s.started) / unit);
  const wait = (work + index * (1 - NOSHOW) * avg) / doctors + (queue.delay || 0);
  const sd = (0.28 * avg * Math.sqrt(index + 1)) / doctors;
  return { ahead: index, at: now + wait * unit, lo: now + Math.max(0, wait - sd) * unit, hi: now + (wait + 1.3 * sd) * unit };
}

/** Ajoute l'heure de départ : début de la fourchette, moins le trajet, moins la marge. */
export function plan(queue, index, ticket, buffer, now) {
  const e = estimate(queue, index, now), unit = 60000 / (queue.scale || 1), trip = travelMin(ticket.km, ticket.mode) * unit, margin = buffer * unit;
  if (ticket.notBefore) for (const k of ['at', 'lo', 'hi']) e[k] = Math.max(e[k], ticket.notBefore);
  let leave = e.lo - trip - margin;
  if (leave < now) leave = ticket.goAt || now;
  if (ticket.place === 'home') { // la place est gardée : le tour ne peut pas passer avant l'arrivée
    const soonest = now + trip;
    e.at = Math.max(e.at, soonest); e.lo = Math.max(e.lo, soonest); e.hi = Math.max(e.hi, soonest + margin);
  }
  return { ...e, trip, margin, leave, unit };
}

/** stay | ready | go | late | road | room | serving | done | absent | cancelled */
export function phaseOf(ticket, p, now) {
  if (ticket.state !== 'waiting') return ticket.state;
  if (ticket.place !== 'home') return ticket.place;
  const left = (p.leave - now) / p.unit;
  return left < -12 ? 'late' : left <= 0 ? 'go' : left <= 15 ? 'ready' : 'stay';
}

/** Durée moyenne apprise : on part du réglage de l'hôpital, puis les vraies durées prennent le dessus. */
export function learnedAvg(configured, durations) {
  const d = durations.filter(x => x > 0.5 && x < configured * 4), weight = 5;
  return (configured * weight + d.reduce((a, b) => a + b, 0)) / (weight + d.length);
}
