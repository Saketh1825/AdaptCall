const NAMES = 'paracetamol,acetaminophen,crocin,dolo,ibuprofen,aspirin,diclofenac,naproxen,amoxicillin,azithromycin,ciprofloxacin,doxycycline,cefixime,metronidazole,metformin,glimepiride,insulin,amlodipine,telmisartan,losartan,ramipril,metoprolol,atenolol,atorvastatin,rosuvastatin,clopidogrel,warfarin,furosemide,spironolactone,digoxin,omeprazole,pantoprazole,ranitidine,famotidine,domperidone,ondansetron,cetirizine,levocetirizine,montelukast,salbutamol,prednisolone,dexamethasone,levothyroxine,thyroxine,gabapentin,pregabalin,sertraline,fluoxetine,escitalopram,alprazolam,clonazepam,albendazole,hydroxychloroquine,folic acid,vitamin d,calcium,iron'.split(',');

function distance(a, b) {
  let row = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const next = [i];
    for (let j = 1; j <= b.length; j++) next[j] = Math.min(row[j] + 1, next[j - 1] + 1, row[j - 1] + (a[i - 1] !== b[j - 1] ? 1 : 0));
    row = next;
  }
  return row[b.length];
}

/** @returns {{name, sure}|null} `sure` is false when speech recognition only came close to a known name. */
export function findMedicine(normal) {
  const exact = NAMES.find((n) => ` ${normal} `.includes(` ${n} `));
  if (exact) return { name: exact, sure: true };
  const words = normal.split(' ');
  let best = null;
  for (let i = 0; i < words.length; i++) {
    for (const heard of [words[i], words[i] + (words[i + 1] ?? '')]) { // "para cetamol" is one word too
      if (heard.length < 6) continue;
      for (const n of NAMES) {
        if (n.length < 7) continue;
        const d = distance(heard, n);
        if (d <= (n.length > 9 ? 3 : 2) && (!best || d < best.d)) best = { n, d };
      }
    }
  }
  return best && { name: best.n, sure: false };
}
