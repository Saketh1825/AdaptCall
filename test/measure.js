// What does the listener really hear when the network cuts an instruction?
// Same call, same cut. "Normal call" = the live sound that arrived. "Oriel" = that plus what was played back.
// Both are recorded on the listener's side and judged by a separate, larger speech model the app does not use.
// Usage: npm run build && npm run measure [cuts per sentence]
import { writeFileSync } from 'node:fs';
import path from 'node:path';
import { env, pipeline } from '@huggingface/transformers';
import { lab, sleep } from './harness.js';
import { readSlots } from '../client/src/lib/points.js';

const LINES = {
  dose: 'Take half a tablet of paracetamol twice a day, after food, for five days.',
  insulin: 'Take two capsules of amoxicillin three times a day for seven days.',
  visit: 'Please come back in two weeks.',
  warning: 'Stop and call me if you feel dizzy.',
  alcohol: 'Do not drink alcohol with this medicine.',
};
const KEYS = ['medicine', 'amount', 'unit', 'times', 'food', 'days', 'backIn', 'acts', 'signs', 'things', 'not'];
const facts = (text) => { const s = readSlots(text); return Object.fromEntries(KEYS.filter((k) => s[k] !== undefined && s[k] !== false && s[k]?.length !== 0).map((k) => [k, String(s[k])])); };

let seed = Number(process.argv[3] ?? 4242);
const random = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 2 ** 32; };
const perLine = Number(process.argv[2] ?? 4);

function record() {
  const ctx = new AudioContext({ sampleRate: 16000 }), call = window.testCall.call, r = (window.rec = { live: [], clips: [] });
  const tap = ctx.createScriptProcessor(1024, 1, 1);
  ctx.createMediaStreamSource(call.speaker.srcObject).connect(tap); tap.connect(ctx.destination);
  tap.onaudioprocess = (e) => r.live.push(...e.inputBuffer.getChannelData(0));
  const play = HTMLMediaElement.prototype.play;
  HTMLMediaElement.prototype.play = function () {
    if (this.src.startsWith('blob:') && !this.tapped) {
      this.tapped = true;
      const got = fetch(this.src).then((x) => x.arrayBuffer()).then((b) => ctx.decodeAudioData(b)).then((b) => [...b.getChannelData(0)]);
      this.addEventListener('ended', async () => r.clips.push(await got)); // only sound that was played to the end counts
    }
    return play.call(this);
  };
}

const l = await lab(), rows = [];
const { host, guest } = await l.call();
await l.ready(host); await sleep(2500); await guest.evaluate(record);

const trial = async (line, cut) => {
  await guest.evaluate(() => { window.rec.live = []; window.rec.clips = []; });
  const gapsBefore = await guest.state('s => s.myGaps.length');
  await sleep(500);
  const said = host.say(line);
  if (cut) { await sleep(cut.at); await host.evaluate((ms) => window.testCall.call.dropVoice(ms), cut.ms); }
  await said; await sleep(1500);
  for (let i = 0; i < 80 && await guest.state('s => !!s.catchup || s.missing || s.myGaps.some((g) => g.state === "missed")'); i++) await sleep(250);
  await sleep(6000); // late replays of very short cuts that hit a key point
  const { live, clips } = await guest.evaluate(() => window.rec), noticed = (await guest.state('s => s.myGaps.length')) > gapsBefore;
  rows.push({ line, cut, noticed, live, clips });
  console.log(`recorded ${rows.length}`);
};

const score = async ({ line, cut, noticed, live, clips }) => {
  const normal = await read(live), back = []; for (const c of clips) back.push(await read(c));
  const want = facts(LINES[line]), a = facts(normal), b = back.map(facts);
  const heard = Object.entries(want).map(([k, v]) => ({ fact: k, normal: a[k] === v, wrong: a[k] !== undefined && a[k] !== v, adapt: a[k] === v || b.some((x) => x[k] === v) }));
  console.log(`${line.padEnd(8)} ${cut ? `cut ${cut.ms} ms at ${cut.at}` : 'no cut'} | heard: ${normal} | played back: ${back.join(' / ') || '-'}`);
  return { line, cut, noticed, normal, back, score: heard };
};
for (const line of Object.keys(LINES)) {
  await trial(line, null);
  for (let i = 0; i < perLine; i++) { const ms = [600, 1000, 2000, 3000][i % 4], long = { dose: 6400, insulin: 5000, visit: 2700, warning: 3000, alcohol: 3200 }[line]; await trial(line, { ms, at: Math.round(random() * Math.max(200, long - ms)) }); }
}
await l.close();

// Judged after the browsers are closed, so the two never compete for memory.
env.cacheDir = path.join(import.meta.dirname, '.cache/models');
const judge = await pipeline('automatic-speech-recognition', 'onnx-community/whisper-small', { dtype: 'q8', session_options: { intraOpNumThreads: 4 } });
const read = async (pcm) => (pcm.length < 3200 ? '' : (await judge(Float32Array.from(pcm), { language: 'en', task: 'transcribe' })).text.trim());
const scored = []; for (const r of rows) scored.push(await score(r));

const cuts = scored.filter((r) => r.cut), calm = scored.filter((r) => !r.cut), all = (rs, k) => rs.flatMap((r) => r.score).filter((s) => s[k]).length, n = (rs) => rs.flatMap((r) => r.score).length;
const whole = (k) => cuts.filter((r) => r.score.every((s) => s[k])).length;
const sum = {
  date: new Date().toISOString(), cuts: cuts.length, controls: calm.length, facts: n(cuts),
  factsHeardNormal: all(cuts, 'normal'), factsHeardOriel: all(cuts, 'adapt'), factsHeardWrongNormal: all(cuts, 'wrong'),
  wholeInstructionNormal: whole('normal'), wholeInstructionOriel: whole('adapt'),
  byCutLength: Object.fromEntries([600, 1000, 2000, 3000].map((ms) => { const r = cuts.filter((x) => x.cut.ms === ms); return [ms, { facts: n(r), normal: all(r, 'normal'), oriel: all(r, 'adapt') }]; })),
  cutsNoticed: cuts.filter((r) => r.noticed).length, falseAlarms: calm.filter((r) => r.noticed).length,
  judgeCeiling: `${all(calm, 'normal')}/${n(calm)} facts read correctly with no cut`,
};
console.log(JSON.stringify(sum, null, 2));
writeFileSync(path.join(import.meta.dirname, 'results.json'), JSON.stringify({ sum, rows: scored }, null, 1));
process.exit();
