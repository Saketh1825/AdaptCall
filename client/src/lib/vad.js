const rms = (pcm) => { let s = 0; for (const v of pcm) s += v * v; return Math.sqrt(s / (pcm.length || 1)); };

/** Splits a live voice into utterances by loudness against an adapting noise floor. */
export class Utterances {
  constructor({ hang = 750, lead = 250, min = 300, max = 12000 } = {}) {
    Object.assign(this, { hang, lead, min, max });
    this.floor = 120; this.cur = null; this.speaking = false;
  }

  push(pcm, t0, t1) {
    const level = rms(pcm), loud = level > Math.max(220, this.floor * 3);
    if (!loud) this.floor = this.floor * 0.95 + level * 0.05;
    else this.floor = Math.min(this.floor * 1.002, 900); // creep up, so steady noise stops counting as speech
    this.speaking = loud;
    if (loud) { this.cur ??= { t0: t0 - this.lead, voiced: 0 }; this.cur.last = t1; this.cur.voiced += t1 - t0; }
    const c = this.cur;
    if (!c || (t1 - c.last < this.hang && t1 - c.t0 < this.max)) return null;
    this.cur = null;
    return c.voiced >= this.min ? { t0: c.t0, t1: Math.min(t1, c.last + 300) } : null;
  }
}

// Louder than the room. Capped, so nonstop talking is never mistaken for background noise.
const speechBar = (sorted) => Math.min(900, Math.max(220, (sorted[Math.floor(sorted.length * 0.1)] || 0) * 2.5));

/**
 * Given the sound just before a gap, how many ms of it to replay so the phrase is whole.
 * "Half ... a tablet" must never reach someone in two pieces.
 */
export function leadIn(pcm, rate = 16000, pause = 160, least = 400) {
  const n = Math.round(rate * 0.02), frames = [];
  for (let end = pcm.length; end - n >= 0; end -= n) frames.push(rms(pcm.subarray(end - n, end))); // newest first
  const sorted = [...frames].sort((a, b) => a - b), bar = speechBar(sorted);
  for (let i = 0, quiet = 0; i < frames.length; i++) {
    quiet = frames[i] > bar ? 0 : quiet + 20;
    if (quiet >= pause && i * 20 >= least) return i * 20;
  }
  return frames.length * 20;
}

/** Keep speech, shorten pauses. Returns the trimmed audio and how much of it is voice. */
export function tighten(pcm, rate = 16000, keep = 240) {
  const n = Math.round(rate * 0.02), frames = [];
  for (let i = 0; i + n <= pcm.length; i += n) frames.push(rms(pcm.subarray(i, i + n)));
  const sorted = [...frames].sort((a, b) => a - b);
  const bar = speechBar(sorted);
  const pad = Math.round(keep / 2 / 20), use = new Uint8Array(frames.length);
  let voiced = 0;
  frames.forEach((f, i) => { if (f > bar) { voiced++; use.fill(1, Math.max(0, i - pad), i + pad + 1); } });
  const out = new Int16Array(use.reduce((a, b) => a + b, 0) * n);
  let o = 0;
  use.forEach((u, i) => { if (u) { out.set(pcm.subarray(i * n, (i + 1) * n), o); o += n; } });
  return { pcm: out, voicedMs: voiced * 20 };
}
