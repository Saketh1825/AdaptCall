import { normalize } from './language.js';
import { findMedicine } from './medicines.js';

const UNITS = 'tablet|capsule|spoon|drop|puff|unit|ml';
const DAYPARTS = ['morning', 'afternoon', 'evening', 'night'];
const SIGNS = ['dizzy', 'fever', 'vomiting', 'rash', 'bleeding', 'swelling', 'itching', 'diarrhoea', 'faint', 'chest_pain', 'headache', 'breathing', 'pain'];
const THINGS = ['alcohol', 'driving'];
const uniq = (a) => [...new Set(a)];

/** The countable parts of an instruction. Anything not said stays undefined: never guessed. */
export function readSlots(text) {
  const n = normalize(text), out = { flags: [] };
  // "not one tablet, half a tablet": remove what was ruled out before reading what was meant.
  let s = ` ${n} `;
  const ruledOut = new RegExp(`\\bnot (?:take )?[\\d.]+ (?:${UNITS})\\b`, 'g');
  if (new RegExp(`[\\d.]+ (?:${UNITS}) `).test(s.replace(ruledOut, ' '))) s = s.replace(ruledOut, ' ').replace(/\s+/g, ' ');
  const corrected = /\b(?:sorry|i mean|actually|correction)\b/.test(s);
  const pick = (vals, flag) => {
    const u = uniq(vals);
    if (u.length > 1 && !corrected) out.flags.push(flag);
    return corrected ? u.at(-1) : u[0];
  };

  const grid = s.match(/ (0|1|2|0\.5|1\/2)-(0|1|2|0\.5|1\/2)-(0|1|2|0\.5|1\/2) /); // the 1-0-1 a prescription uses
  if (grid) {
    const v = grid.slice(1).map((x) => (x === '1/2' ? 0.5 : +x)), on = v.filter(Boolean);
    out.times = on.length; out.per = 'day';
    out.parts = ['morning', 'afternoon', 'night'].filter((_, i) => v[i]);
    if (uniq(on).length === 1) out.amount = on[0];
    s = s.replace(grid[0], ' ');
  }
  const strength = s.match(/ ([\d.]+) (mg|mcg|g) /);
  if (strength) { out.strength = +strength[1]; out.strengthUnit = strength[2]; }

  const amounts = [...s.matchAll(new RegExp(` ([\\d.]+) (${UNITS})(?= )`, 'g'))];
  if (amounts.length) { out.amount = pick(amounts.map((m) => +m[1]), 'amounts'); out.unit = amounts.at(-1)[2]; }
  else if (out.amount === undefined) {
    const bare = s.match(/ take ([\d.]+)(?! (?:times|day|week|month|hour|mg|mcg|g|daily) ) /)
      || s.match(/ ([\d.]+) (?:in (?:the )?)?(?:morning|night|evening|afternoon|after_food|before_food) /);
    if (bare) out.amount = +bare[1];
  }

  const hours = s.match(/ ([\d.]+) hour /);
  const times = [...s.matchAll(/ ([\d.]+) times(?: (daily|weekly))?(?= )/g)];
  if (times.length) { out.times = pick(times.map((m) => +m[1]), 'times'); out.per = times.at(-1)[2] === 'weekly' ? 'week' : 'day'; }
  else if (hours && 24 % +hours[1] === 0) { out.times = 24 / +hours[1]; out.per = 'day'; }
  else if (/ weekly /.test(s)) { out.times = 1; out.per = 'week'; }

  out.counted = out.times !== undefined; // said as a number, not worked out from "at night"
  const parts = DAYPARTS.filter((p) => s.includes(` ${p} `));
  if (parts.length) out.parts = parts;
  if (out.times === undefined && parts.length) { out.times = parts.length; out.per = 'day'; }
  if (out.times === undefined && / daily /.test(s)) { out.times = 1; out.per = 'day'; }
  const food = ['before_food', 'after_food'].filter((f) => s.includes(` ${f} `));
  if (food.length) { out.food = food[0]; if (food.length > 1) out.flags.push('food'); }

  const span = { day: 1, week: 7, month: 30 };
  for (const m of s.matchAll(/ ([\d.]+) (day|week|month)(?= )/g)) {
    const days = +m[1] * span[m[2]], before = s.slice(0, m.index + 1), after = s.slice(m.index + m[0].length);
    if (/ (?:after|in|within) $/.test(before) || /^ after /.test(after)) out.backIn ??= days;
    else if (out.days !== undefined && out.days !== days && !corrected) out.flags.push('days');
    else out.days = days;
  }
  out.signs = SIGNS.filter((x) => s.includes(` ${x} `));
  out.things = THINGS.filter((x) => s.includes(` ${x} `));
  out.acts = ['stop', 'call', 'hospital'].filter((x) => s.includes(` ${x} `));
  out.not = / not /.test(s); out.if = / (?:if|when) /.test(s); out.take = / take /.test(s); out.back = / come_back /.test(s);
  const med = findMedicine(n);
  if (med) { out.medicine = med.name; if (!med.sure) out.flags.push('name'); }
  return out;
}

function kindOf(x, isQuestion = false) {
  if (isQuestion) return null;
  if ((x.acts.length && (x.signs.length || x.if)) || (x.not && (x.things.length || (x.take && x.medicine)))) return 'warning';
  if (x.back && (x.backIn !== undefined || x.days !== undefined)) return 'followup';
  const schedule = x.times !== undefined || x.parts || x.food || x.days !== undefined;
  if (x.amount !== undefined && (x.unit || schedule)) return 'medicine';
  if ((x.medicine || x.strength) && (x.take || schedule)) return 'medicine';
  if (x.counted && x.take) return 'medicine';
  return null;
}

const LEAD = "stop|call|do not|don't|never|avoid|come|if|go to";
const CUT = new RegExp(`(?<=[.!?])\\s+|,?\\s+(?:and|but)\\s+(?=(?:please |then )?(?:${LEAD})\\s)|,\\s+(?=if\\s)`, 'giu');

/** Break speech into clauses, but never split one instruction in half. */
function clauses(text) {
  const out = [];
  let start = 0;
  const push = (end) => { const t = text.slice(start, end); if (t.trim()) out.push({ text: t.trim(), from: start, to: end }); };
  for (const m of text.matchAll(CUT)) {
    const sentenceEnd = /^\s+$/.test(m[0]);
    if (!sentenceEnd && !['medicine', 'followup'].includes(kindOf(readSlots(text.slice(start, m.index))))) continue;
    push(m.index);
    start = m.index + m[0].length;
  }
  push(text.length);
  return out;
}

let uid = 0;
export const newId = () => `${Date.now().toString(36)}${(uid++).toString(36)}${Math.random().toString(36).slice(2, 5)}`;

export const makePoint = (p) => ({ id: newId(), words: [], status: 'found', heard: 'yes', understood: 'no', ...p });

/** Find the instructions in one utterance {text, t0, t1, words: [{text, t0, t1}]}. */
export function findPoints(u) {
  const marks = [];
  let at = 0;
  for (const w of u.words ?? []) {
    const t = w.text.trim(), i = t ? u.text.indexOf(t, at) : -1;
    if (i >= 0) { marks.push({ text: t, t0: w.t0, t1: w.t1, i }); at = i + t.length; }
  }
  return clauses(u.text).flatMap((c) => {
    const slots = readSlots(c.text), kind = kindOf(slots, /\?\s*$/.test(c.text));
    // "...for five days", said after a breath: only useful as the end of the previous instruction.
    const tail = !kind && !/\?\s*$/.test(c.text) && c.text.split(/\s+/).length <= 8 && (slots.days ?? slots.food ?? slots.parts ?? (slots.counted || undefined)) !== undefined;
    if (!kind && !tail) return [];
    const words = marks.filter((w) => w.i >= c.from && w.i < c.to).map(({ text, t0, t1 }) => ({ text, t0, t1 }));
    return [makePoint({ kind: kind ?? 'medicine', ...(tail && { tail }), slots, quote: c.text, words, t0: words[0]?.t0 ?? u.t0, t1: words.at(-1)?.t1 ?? u.t1 })];
  });
}

const SLOTS = ['medicine', 'strength', 'amount', 'times', 'parts', 'food', 'days'];

/** "Take paracetamol." then "Half a tablet, twice a day." is one instruction. Conflicts are never merged. */
export function mergePoint(prev, next, within = 20000) {
  if (!prev || prev.status !== 'found' || prev.kind !== 'medicine' || next.kind !== 'medicine' || next.t0 - prev.t1 > (next.tail ? 5000 : within)) return null;
  const a = prev.slots, b = next.slots;
  if (SLOTS.some((k) => a[k] !== undefined && b[k] !== undefined && JSON.stringify(a[k]) !== JSON.stringify(b[k]))) return null;
  const slots = { ...a, ...Object.fromEntries(Object.entries(b).filter(([, v]) => v !== undefined)), flags: uniq([...a.flags, ...b.flags]) };
  for (const k of ['signs', 'things', 'acts']) slots[k] = uniq([...a[k], ...b[k]]);
  return { ...prev, slots, quote: `${prev.quote} ${next.quote}`, words: [...prev.words, ...next.words], t1: next.t1 };
}

/**
 * Compare what someone said back with the instruction. It can only advise:
 * a person always makes the final call, and doubt is reported as doubt.
 */
export function compare(point, answer) {
  const e = point.slots ?? { acts: [], things: [], flags: [] }, g = readSlots(answer), rows = [];
  const row = (slot, want, got, ok = want === got) => {
    if (want !== undefined) rows.push({ slot, want, got, state: got === undefined ? 'missing' : ok ? 'ok' : 'wrong' });
  };
  if (point.kind === 'medicine') {
    row('amount', e.amount, g.amount);
    row('times', e.times, g.times, e.times === g.times && (e.per ?? 'day') === (g.per ?? 'day'));
    if (e.parts) row('parts', e.parts.join(), g.parts?.join(), !!g.parts && e.parts.join() === g.parts.join());
    row('food', e.food, g.food);
    row('days', e.days, g.days ?? g.backIn);
  } else if (point.kind === 'followup') {
    row('backIn', e.backIn ?? e.days, g.backIn ?? g.days);
  } else if (point.kind === 'warning') {
    for (const a of e.acts) row('act', a, g.acts.includes(a) ? a : g.acts[0], g.acts.includes(a));
    for (const x of e.things) row('thing', x, g.things.includes(x) ? x : undefined);
    if (e.not && e.things.length) row('not', true, g.not ? true : g.things.length ? false : undefined);
  }
  const count = (st) => rows.filter((r) => r.state === st).length;
  let verdict = !rows.length || count('missing') === rows.length ? 'unclear' : count('wrong') ? 'mismatch' : count('missing') ? 'partial' : 'match';
  // Two different numbers, or a "not" beside a dose, needs human ears.
  if (verdict !== 'mismatch' && (g.flags.some((f) => f !== 'name') || (g.not && !e.not))) verdict = 'unclear';
  return { verdict, rows };
}
