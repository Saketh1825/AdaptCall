/** Turns everyday English into a small fixed vocabulary, so "twice a day" and "two times daily" compare as equal. */
const NUM = { one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, eleven: 11, twelve: 12, fourteen: 14, fifteen: 15, twenty: 20, thirty: 30 };

const EN = [
  [/\b(?:on an empty stomach|(?:before|prior to) (?:eating|food|(?:a |your |the |each |every )?(?:meals?|breakfast|lunch|dinner)))\b/g, 'before_food'],
  [/\b(?:(?:after|with) (?:eating|food|(?:a |your |the |each |every )?(?:meals?|breakfast|lunch|dinner)))\b/g, 'after_food'],
  [/\b(?:before (?:bed|sleep|sleeping|going to (?:bed|sleep))|at (?:bedtime|night)|bedtime|tonight|nights?)\b/g, 'night'],
  [/\b(?:this|yesterday) (?:morning|afternoon|evening)\b/g, 'earlier'], [/\bmornings?\b/g, 'morning'], [/\b(?:afternoons?|noon|midday)\b/g, 'afternoon'], [/\bevenings?\b/g, 'evening'],
  [/\bchest pains?\b/g, 'chest_pain'], [/\bhead ?aches?\b/g, 'headache'], [/\b(?:short(?:ness)? of breath|breathless\w*|breath(?:e|ing)?)\b/g, 'breathing'],
  [/\b(?:dizz\w+|light ?headed\w*|giddy|giddiness)\b/g, 'dizzy'], [/\bfevers?\b/g, 'fever'], [/\b(?:vomit\w*|throw(?:ing)? up)\b/g, 'vomiting'], [/\brash(?:es)?\b/g, 'rash'],
  [/\b(?:bleed\w*|blood)\b/g, 'bleeding'], [/\b(?:swell\w*|swollen)\b/g, 'swelling'], [/\bitch\w*\b/g, 'itching'], [/\b(?:diarrh?o?ea|loose motions?)\b/g, 'diarrhoea'],
  [/\bfaint\w*\b/g, 'faint'], [/\bpains?\b/g, 'pain'],
  [/\b(?:alcohol|beer|wine|drinking)\b/g, 'alcohol'], [/\bdriv(?:e|ing)\b/g, 'driving'],
  [/\b(?:hospital|emergency|ambulance)\b/g, 'hospital'], [/\b(?:call|phone|ring|contact)\b/g, 'call'], [/\bstop(?:ping)?\b/g, 'stop'],
  [/\b(?:do not|don'?t|never|avoid|must not|should not|shouldn'?t|no|not)\b/g, 'not'],
  [/\b(?:come back|see me|visit me|come and see|follow[- ]?up|next appointment|return)\b/g, 'come_back'],
  [/\b(?:one|1) and a half\b/g, '1.5'], [/\b(?:two|2) and a half\b/g, '2.5'],
  [/\bhalf (?:of )?(?:an? |the |1 |one )?(?=tab|pill|caps|spoon|teasp|tables)/g, '0.5 '], [/\bhalf\b/g, '0.5'], [/(?<= )1\/2(?= )/g, '0.5'],
  [/\ban? (?=tablet|pill|capsule|spoon|teaspoon|tablespoon|puff|drop)/g, '1 '], [/\b(for|in|after) an? (?=week|month)/g, '$1 1 '],
  [/\b(?:tablets?|pills?)\b/g, 'tablet'], [/\bcapsules?\b/g, 'capsule'], [/\b(?:tea|table)?spoon(?:ful)?s?\b/g, 'spoon'], [/\bdrops?\b/g, 'drop'], [/\bpuffs?\b/g, 'puff'], [/\bunits?\b/g, 'unit'],
  [/\b(?:milligrams?|mgs?)\b/g, 'mg'], [/\b(?:micrograms?|mcg)\b/g, 'mcg'], [/\b(?:millilit(?:er|re)s?|mls?)\b/g, 'ml'],
  [/\bonce\b/g, '1 times'], [/\btwice\b/g, '2 times'], [/\bthrice\b/g, '3 times'], [/\btime\b/g, 'times'],
  [/\b(?:(?:a|per|each|every) day|daily|everyday)\b/g, 'daily'], [/\b(?:(?:a|per|each|every) week|weekly)\b/g, 'weekly'],
  [/\bdays\b/g, 'day'], [/\bweeks\b/g, 'week'], [/\bmonths\b/g, 'month'], [/\b(?:hours|hourly|hrs?)\b/g, 'hour'],
  [/\b(?:taking|takes?|swallow|apply)\b/g, 'take'],
];

export function normalize(text) {
  let s = ` ${String(text).toLowerCase().normalize('NFC')} `.replace(/[’‘]/g, "'").replace(/½/g, ' 1/2 ');
  s = s.replace(/(\d)[-–]?(?=(?:mg|mcg|ml|day|week|hour|month)\b)/g, '$1 ');
  s = s.replace(/[^\p{L}\p{M}\p{N}'./\s-]/gu, ' ').replace(/\.(?!\d)/g, ' ').replace(/\s+/g, ' ');
  for (const [re, to] of EN.slice(0, EN.findIndex(([, to]) => to === '2.5') + 1)) s = s.replace(re, to); // "one and a half" before "one"
  s = s.replace(new RegExp(`\\b(${Object.keys(NUM).join('|')})\\b`, 'g'), (w) => NUM[w]);
  for (const [re, to] of EN) s = s.replace(re, to);
  return s.replace(/\s+/g, ' ').trim();
}
