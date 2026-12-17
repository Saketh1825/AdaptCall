import test from 'node:test';
import assert from 'node:assert/strict';
import { GapDetector, lost } from '../../client/src/lib/gaps.js';
import { VoiceRing } from '../../client/src/lib/ring.js';
import { Utterances, leadIn, tighten } from '../../client/src/lib/vad.js';
import { encode, decode, toBase64, fromBase64 } from '../../client/src/lib/adpcm.js';
import { ReliableLink } from '../../client/src/lib/link.js';
import { TierPicker } from '../../client/src/lib/tier.js';

const tone = (ms, amp = 8000) => Int16Array.from({ length: ms * 16 }, (_, i) => amp * Math.sin(i / 6));
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

test('finds a dropout, a disconnect and a rebuilt connection, and ignores small losses', () => {
  const run = (bad) => {
    const d = new GapDetector(), out = []; let total = 0, conc = 0;
    for (let t = 0; t <= 10000; t += 200) {
      const b = bad(t); if (b.reset) { total = 0; conc = 0; }
      if (!b.off) { total += 9600; conc += 9600 * (b.c ?? 0.01); }
      const g = d.push({ t, connected: !b.off, total, concealed: conc }); if (g) out.push(g);
    }
    return out;
  };
  assert.deepEqual(run(() => ({})), []);
  assert.deepEqual(run(() => ({ c: 0.1 })), []);
  const [a] = run((t) => (t > 3000 && t <= 4000 ? { c: 1 } : {}));
  assert.ok(Math.abs(a.from - 3000) <= 200 && Math.abs(a.to - 4000) <= 200);
  const b = run((t) => (t > 3000 && t < 6000 ? { off: true } : t === 6000 ? { reset: true } : {}));
  assert.equal(b.length, 1); assert.ok(b[0].to >= 6000);
});

test('words are lost only when a real part of them fell in a gap', () => {
  const g = [{ from: 1000, to: 2000 }];
  assert.equal(lost(1100, 1400, g), true); assert.equal(lost(900, 1050, g), false); assert.equal(lost(2000, 2300, g), false);
});

test('the voice ring returns exactly the asked time and forgets old audio', () => {
  const r = new VoiceRing(16000, 2);
  for (let i = 0; i < 60; i++) r.write(new Int16Array(800).fill(i), 1050 + i * 50);
  assert.equal(r.slice(2000, 2500).length, 8000 - 0); assert.equal(r.slice(2000, 2500)[0], 20 - 0);
  assert.equal(r.slice(1000, 1200).length, 0);
});

test('speech is split at pauses; pauses are squeezed out of replays', () => {
  const v = new Utterances(), got = []; let t = 0;
  const feed = (pcm) => { for (let i = 0; i + 800 <= pcm.length; i += 800) { const u = v.push(pcm.subarray(i, i + 800), t, (t += 50)); if (u) got.push(u); } };
  feed(tone(1000, 30)); feed(tone(1500)); feed(tone(1000, 30)); feed(tone(800)); feed(tone(1000, 30));
  assert.equal(got.length, 2); assert.ok(got[0].t0 < 1000 && got[0].t1 >= 2500);
  const all = new Int16Array(16 * 5000); all.set(tone(500), 0); all.set(tone(500), 16 * 4000);
  const x = tighten(all); assert.ok(x.pcm.length / 16 < 1700); assert.ok(Math.abs(x.voicedMs - 1000) < 80);
  assert.equal(tighten(new Int16Array(16000)).voicedMs, 0);
});

test('compressed voice comes back close to the original', () => {
  const a = tone(500), b = decode(fromBase64(toBase64(encode(a))));
  let err = 0, sig = 0; a.forEach((v, i) => { err += (v - b[i]) ** 2; sig += v * v; });
  assert.ok(10 * Math.log10(sig / err) > 20);
});

/** Two fake data channels joined by a wire that can be cut. */
function wire() {
  const mk = () => ({ readyState: 'connecting', bufferedAmount: 0, send(d) { if (this.readyState !== 'open') throw Error('closed'); if (!w.cut) queueMicrotask(() => this.other.onmessage?.({ data: d })); } });
  const a = mk(), b = mk(), w = { a, b, cut: false, open() { a.readyState = b.readyState = 'open'; a.onopen?.(); b.onopen?.(); }, close() { a.readyState = b.readyState = 'closed'; a.onclose?.(); b.onclose?.(); } };
  a.other = b; b.other = a; return w;
}
test('messages cross many random disconnects once each, in order', async () => {
  const got = [], A = new ReliableLink({ onMessage() {} }), B = new ReliableLink({ onMessage: (m) => got.push(m) });
  let n = 0;
  for (let round = 0; round < 25; round++) {
    const w = wire(); A.attach(w.a); B.attach(w.b); w.open();
    for (let i = 0; i < 4; i++) A.send(n++);
    await sleep(round % 3); w.cut = true;          // these leave but never arrive
    for (let i = 0; i < 3; i++) A.send(n++);
    await sleep(1); w.close(); A.send(n++);        // and these are written while offline
  }
  const w = wire(); A.attach(w.a); B.attach(w.b); w.open(); await sleep(120);
  assert.deepEqual(got, [...Array(n).keys()]); assert.equal(A.pending, 0);
});
test('if the other person reloads, the sender is told to start fresh', async () => {
  let fresh = 0; const got = [];
  const A = new ReliableLink({ onMessage() {}, onPeerRestart: () => { fresh++; A.send('snapshot'); } });
  let w = wire(); A.attach(w.a); new ReliableLink({ onMessage() {} }).attach(w.b); w.open(); A.send('old'); await sleep(80); w.close();
  w = wire(); A.attach(w.a); new ReliableLink({ onMessage: (m) => got.push(m) }).attach(w.b); w.open(); await sleep(80);
  assert.equal(fresh, 1); assert.deepEqual(got, ['snapshot']); assert.equal(A.pending, 0);
});

test('video steps down quickly, returns slowly, and does not flap', () => {
  const p = new TierPicker(), bad = { loss: 0.2, rtt: 100, kbps: 2000 }, ok = { loss: 0, rtt: 50, kbps: 2000 };
  p.next(bad); assert.equal(p.next(bad).id, 'light'); p.next(bad); assert.equal(p.next(bad).id, 'voice');
  for (let i = 0; i < 9; i++) assert.equal(p.next(ok).id, 'voice');
  assert.equal(p.next(ok).id, 'light');
});

test('playback starts where the phrase started, not in the middle of it', () => {
  const ms = (n, loud) => Int16Array.from({ length: n * 16 }, (_, i) => (loud ? 6000 * Math.sin(i / 4) : 0)), put = (...p) => Int16Array.from(p.flatMap((x) => [...x]));
  const lead = leadIn(put(ms(1000, true), ms(400, false), ms(1200, true))); // talk, pause, then the phrase that was cut
  assert.ok(lead >= 1200 && lead <= 1600, String(lead));
  assert.equal(leadIn(put(ms(3000, true))), 3000);
});

test('someone who talks without a pause still counts as talking', () => {
  assert.ok(tighten(Int16Array.from({ length: 16000 }, (_, i) => 6000 * Math.sin(i / 4))).voicedMs > 900);
});
