// Services proposés à la création d'un hôpital, et vérification simple des allergies.
export const SERVICES = [
  { letter: 'C', icon: 'heart', name: ['طب القلب', 'Cardiologie', 'Cardiology'], avg: 8, doctors: 1, room: '3' },
  { letter: 'O', icon: 'eye', name: ['طب العيون', 'Ophtalmologie', 'Eye care'], avg: 9, doctors: 2, room: '7' },
  { letter: 'P', icon: 'child', name: ['طب الأطفال', 'Pédiatrie', 'Paediatrics'], avg: 7, doctors: 2, room: '5' },
  { letter: 'G', icon: 'steth', name: ['الطب العام', 'Médecine générale', 'General medicine'], avg: 6, doctors: 2, room: '1' },
  { letter: 'R', icon: 'bone', name: ['الأشعة', 'Radiologie', 'Radiology'], avg: 11, doctors: 1, room: '9' },
  { letter: 'F', icon: 'pregnant', name: ['طب النساء', 'Gynécologie', 'Women’s health'], avg: 10, doctors: 1, room: '6' },
  { letter: 'D', icon: 'tooth', name: ['طب الأسنان', 'Dentaire', 'Dentistry'], avg: 15, doctors: 1, room: '8' },
  { letter: 'L', icon: 'lab', name: ['التحاليل', 'Analyses', 'Lab tests'], avg: 4, doctors: 2, room: '2' }
];
export const ICONS = ['heart', 'eye', 'child', 'steth', 'bone', 'pregnant', 'tooth', 'lab'];

export const ALLERGIES = {
  penicillin: { name: ['البنسلين', 'Pénicilline', 'Penicillin'], drugs: ['amoxicill', 'ampicill', 'oxacill', 'penicill', 'pénicill', 'augmentin', 'clamoxyl', 'oracilline', 'piperacill', 'pipéracill'] },
  nsaid: { name: ['الأسبرين ومضادات الالتهاب', 'Aspirine et anti-inflammatoires', 'Aspirin and anti-inflammatories'], drugs: ['aspirin', 'aspégic', 'aspegic', 'kardegic', 'ibuprof', 'diclof', 'ketoprof', 'kétoprof', 'naprox', 'piroxicam', 'celecoxib', 'célécoxib'] },
  sulfa: { name: ['السلفاميد', 'Sulfamides', 'Sulfa drugs'], drugs: ['cotrimoxazole', 'bactrim', 'sulfameth', 'sulfamét', 'sulfadiaz', 'sulfasalaz'] }
};
/** Renvoie le code de l'allergie en conflit avec ce médicament, ou null. Aide simple, ne remplace pas le jugement du médecin. */
export function allergyConflict(drug, allergies = []) {
  const d = String(drug).toLowerCase();
  return allergies.find(a => ALLERGIES[a]?.drugs.some(k => d.includes(k))) || null;
}
