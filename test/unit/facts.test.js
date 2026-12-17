import test from 'node:test';
import assert from 'node:assert/strict';
import { findPoints, compare, mergePoint } from '../../client/src/lib/points.js';
import { lines, question, explain } from '../../client/src/lib/say.js';

const say = (text, t0 = 0) => findPoints({ text, t0, t1: t0 + 3000, words: [] });
const pick = (s, keys) => Object.fromEntries(keys.map((k) => [k, s[k]]));

const DOSES = [
  ['Take half a tablet twice a day after food for five days.', { amount: 0.5, times: 2, food: 'after_food', days: 5 }],
  ['Please take one tablet of paracetamol 500 mg three times a day.', { amount: 1, times: 3, strength: 500, medicine: 'paracetamol' }],
  ['You need to take two capsules every eight hours for a week.', { amount: 2, times: 3, days: 7 }],
  ['Take one and a half tablets at night before meals.', { amount: 1.5, times: 1, food: 'before_food' }],
  ['Take 10ml in the morning and at night for 3 days.', { amount: 10, unit: 'ml', times: 2, days: 3 }],
  ['Crocin 1-0-1 after food for 5 days', { amount: 1, times: 2, medicine: 'crocin', days: 5 }],
  ['Not one tablet, half a tablet, once a day.', { amount: 0.5, times: 1 }],
  ['Take one tablet, sorry, half a tablet, twice daily.', { amount: 0.5, times: 2 }],
  ['Take one tablet once a week.', { amount: 1, times: 1, per: 'week' }],
];
for (const [text, want] of DOSES) test(`reads: ${text}`, () => {
  const [p] = say(text);
  assert.equal(p?.kind, 'medicine');
  assert.deepEqual(pick(p.slots, Object.keys(want)), want);
});

test('one sentence can hold a medicine and a warning', () => {
  const p = say('Take half a tablet twice a day, and stop if you feel dizzy.');
  assert.deepEqual(p.map((x) => x.kind), ['medicine', 'warning']);
  assert.deepEqual(p[1].slots.signs, ['dizzy']);
  assert.deepEqual(p[1].slots.acts, ['stop']);
});

test('a two-step warning stays whole', () => {
  const p = say('If you get a rash, stop and call me.');
  assert.equal(p.length, 1);
  assert.deepEqual(p[0].slots.acts, ['stop', 'call']);
});

test('avoidance and follow-up', () => {
  assert.deepEqual(say('Do not drink alcohol with this.')[0].slots.things, ['alcohol']);
  assert.equal(say('Come back in two weeks.')[0].slots.backIn, 14);
});

test('small talk, history and questions are not instructions', () => {
  for (const t of ['Hello, how are you feeling today?', 'Are you taking one tablet twice a day?', 'I have two children.', 'It has been raining for three days.', 'Okay, see you.', 'You have a fever.', 'Do you get a headache?', 'I called the hospital yesterday.', 'I have a question for you.', 'I have looked at all of your results this morning.', 'I have two meetings in the morning.'])
    assert.equal(say(t).filter((p) => !p.tail).length, 0, t);
});

test('doubtful names and amounts are flagged, not trusted', () => {
  const [p] = say('Take one paracetomal tablet twice a day.');
  assert.equal(p.slots.medicine, 'paracetamol');
  assert.ok(p.slots.flags.includes('name'));
  assert.ok(say('Take one tablet or two tablets a day.')[0].slots.flags.includes('amounts'));
});

test('a name and its dose join; conflicting doses never do', () => {
  const [a] = say('Take paracetamol 500 mg.'), [b] = say('Half a tablet twice a day.', 5000), [c] = say('Take two tablets twice a day.', 9000);
  const m = mergePoint(a, b);
  assert.equal(m.slots.medicine, 'paracetamol');
  assert.equal(m.slots.amount, 0.5);
  assert.equal(mergePoint(m, c), null);
});

test('a pause in the middle does not lose the end of the instruction', () => {
  const [a] = say('Take half a tablet twice a day, after food.'), [b] = say('for five days.', 4000), [late] = say('for five days.', 30000);
  assert.equal(mergePoint(a, b).slots.days, 5);
  assert.equal(mergePoint(a, late), null);
});

const [P] = say('Take half a tablet twice a day after food for five days.');
const ANSWERS = [
  ['Half a tablet, two times a day, after eating, five days', 'match'],
  ['I will take half in the morning and half at night after food for 5 days', 'match'],
  ['One tablet twice a day after food for five days', 'mismatch'],
  ['Half a tablet before food twice a day for five days', 'mismatch'],
  ['Half a tablet three times a day after food five days', 'mismatch'],
  ['Half a tablet twice a day', 'partial'],
  ['Okay doctor, thank you', 'unclear'],
  ['', 'unclear'],
  ['Not half a tablet twice a day after food for five days', 'unclear'],
];
for (const [a, v] of ANSWERS) test(`says back "${a}" -> ${v}`, () => assert.equal(compare(P, a).verdict, v));

test('warnings are compared by meaning', () => {
  const [w] = say('Stop if you feel dizzy.');
  assert.equal(compare(w, 'I will stop the tablets').verdict, 'match');
  assert.equal(compare(w, 'I will go to hospital').verdict, 'mismatch');
  assert.equal(compare(w, 'I will not stop').verdict, 'unclear');
  const [n] = say('Do not drink alcohol.');
  assert.equal(compare(n, 'I can drink alcohol').verdict, 'mismatch');
});

test('instructions read plainly, and questions do not leak the answer', () => {
  assert.deepEqual(lines(P), ['½ tablet each time', 'Twice a day', 'After food', 'For 5 days']);
  assert.deepEqual(explain(compare(P, 'One tablet twice a day after food')), ['You said ½, they said 1', 'Did not say for how many days']);
});
