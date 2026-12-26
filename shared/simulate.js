// « Et si ? » : simulation d'une matinée, personne par personne, répétée plusieurs fois.
function rng(s) { return () => { s = (s + 0x6d2b79f5) | 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t ^= t + Math.imul(t ^ (t >>> 7), 61 | t); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
/** hours = [{ h, n }] patients attendus par heure ; renvoie l'attente moyenne en salle et celle de 9 patients sur 10. */
export function simulateMorning({ hours, avg, buffer, open, doctors, remote, runs = 150 }) {
  const r = rng(9), hall = [];
  for (let k = 0; k < runs; k++) {
    const free = Array(doctors).fill(open), people = [];
    for (const { h, n } of hours) if (n > 0) { let t = h * 60; for (;;) { t += (-Math.log(1 - r()) * 60) / n; if (t >= h * 60 + 60) break; const far = r() < remote; people.push({ t, far, at: far ? t : Math.max(open - 90, t - 20 - r() * 60) }); } }
    people.sort((a, b) => a.t - b.t);
    for (const p of people) { const j = free.indexOf(Math.min(...free)), start = Math.max(p.t, free[j]); free[j] = start + avg * (0.5 + r()); hall.push(p.far ? Math.min(start - p.t, buffer + r() * 10) : start - p.at); }
  }
  hall.sort((a, b) => a - b); return { avg: hall.length ? hall.reduce((a, b) => a + b, 0) / hall.length : 0, p90: hall[Math.floor(hall.length * 0.9)] || 0 };
}
