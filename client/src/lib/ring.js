/** Remembers the last few minutes of this person's own voice, with the time of every sample. */
export class VoiceRing {
  constructor(rate = 16000, seconds = 600) { this.rate = rate; this.max = rate * seconds; this.blocks = []; this.size = 0; this.end = null; }

  write(pcm, now) {
    const ms = (pcm.length / this.rate) * 1000;
    // Follow the sample clock; re-anchor only if audio really stopped for a while.
    const t0 = this.end !== null && Math.abs(now - ms - this.end) < 250 ? this.end : now - ms;
    this.end = t0 + ms;
    this.blocks.push({ t0, t1: this.end, pcm });
    this.size += pcm.length;
    while (this.size > this.max) this.size -= this.blocks.shift().pcm.length;
    return { t0, t1: this.end };
  }

  slice(from, to) {
    const parts = [];
    for (const b of this.blocks) {
      if (b.t1 <= from || b.t0 >= to) continue;
      const a = Math.max(0, Math.round(((from - b.t0) / 1000) * this.rate));
      const z = Math.min(b.pcm.length, Math.round(((to - b.t0) / 1000) * this.rate));
      if (z > a) parts.push(b.pcm.subarray(a, z));
    }
    return join(parts);
  }
}

export function join(parts) {
  const out = new Int16Array(parts.reduce((n, p) => n + p.length, 0));
  let i = 0;
  for (const p of parts) { out.set(p, i); i += p.length; }
  return out;
}
