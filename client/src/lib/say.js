// Plain sentences built from the facts of an instruction.
const num = (n) => ({ 0.5: '½', 1.5: '1½', 2.5: '2½' })[n] ?? String(n);
const SIGN = { dizzy: 'you feel dizzy', fever: 'you get a fever', vomiting: 'you vomit', rash: 'you get a rash', bleeding: 'you bleed', swelling: 'you have swelling', itching: 'you itch', diarrhoea: 'you have loose motions', faint: 'you faint', chest_pain: 'you have chest pain', headache: 'you get a headache', breathing: 'you have trouble breathing', pain: 'you have pain' };
const THING = { alcohol: 'Do not drink alcohol', driving: 'Do not drive' };
const ACT = { stop: 'stop taking it', call: 'call us', hospital: 'go to hospital' };
const TITLE = { medicine: 'Medicine', warning: 'Warning', followup: 'Next visit', note: 'Remember' };
const cap = (s) => s.charAt(0).toUpperCase() + s.slice(1);
const often = (n) => (n === 1 ? 'once' : n === 2 ? 'twice' : `${n} times`);
const days = (n) => `${n} day${n === 1 ? '' : 's'}`;

export function title(p) {
  const s = p.slots ?? {};
  if (p.kind !== 'medicine') return TITLE[p.kind];
  return (s.medicine ? cap(s.medicine) : TITLE.medicine) + (s.strength ? ` ${s.strength} ${s.strengthUnit}` : '');
}

/** The facts as short separate lines, easy to read and to check. */
export function lines(p) {
  const s = p.slots ?? {}, out = [];
  if (p.kind === 'medicine') {
    if (s.amount !== undefined) out.push(`${num(s.amount)} ${s.unit ?? 'tablet'}${s.amount > 1 && s.unit !== 'ml' ? 's' : ''} each time`);
    if (s.times !== undefined) out.push(`${cap(often(s.times))} a ${s.per === 'week' ? 'week' : 'day'}`);
    if (s.parts) out.push(cap(s.parts.join(' and ')));
    if (s.food) out.push(s.food === 'after_food' ? 'After food' : 'Before food');
    if (s.days !== undefined) out.push(`For ${days(s.days)}`);
  } else if (p.kind === 'followup') out.push(`Come back in ${days(s.backIn ?? s.days)}`);
  else if (p.kind === 'warning') {
    for (const x of s.things ?? []) out.push(THING[x]);
    if (s.acts?.length && s.signs?.length) out.push(`If ${s.signs.map((x) => SIGN[x]).join(' or ')}, ${s.acts.map((a) => ACT[a]).join(' and ')}`);
    if (!out.length) out.push(p.quote);
  }
  if (p.note) out.push(p.note);
  return out;
}

/** Asks without giving the answer away. */
export function question(p) {
  const s = p.slots ?? {};
  if (p.kind === 'medicine') {
    const ask = [s.amount !== undefined && 'how much', s.times !== undefined && 'how often', s.food && 'before or after food', s.days !== undefined && 'for how many days'].filter(Boolean);
    const list = ask.length > 1 ? `${ask.slice(0, -1).join(', ')} and ${ask.at(-1)}` : ask[0];
    return `How will you take ${s.medicine ? cap(s.medicine) : 'this medicine'}?${list ? ` Say ${list}.` : ''}`;
  }
  if (p.kind === 'followup') return 'When should you come back?';
  if (p.kind === 'warning') return s.signs?.length ? `What will you do if ${s.signs.map((x) => SIGN[x]).join(' or ')}?` : 'What should you avoid?';
  return 'What did you understand? Say it in your own words.';
}

const LABEL = { amount: 'the amount', times: 'how often', parts: 'the time of day', food: 'before or after food', days: 'for how many days', backIn: 'when to return', act: 'what to do', thing: 'what to avoid', not: 'that it must be avoided' };
function nice(slot, v) {
  if (slot === 'times') return often(v);
  if (slot === 'days' || slot === 'backIn') return days(v);
  if (slot === 'amount') return num(v);
  if (slot === 'parts') return v.split(',').join(' and ');
  if (slot === 'act') return ACT[v];
  return String(v).replace('_', ' ');
}
/** Explains a comparison to the person who gave the instruction. */
export function explain({ rows }) {
  return rows.filter((r) => r.state !== 'ok').map((r) => (r.state === 'missing' || r.slot === 'not' ? `Did not say ${LABEL[r.slot]}` : `You said ${nice(r.slot, r.want)}, they said ${nice(r.slot, r.got)}`));
}
