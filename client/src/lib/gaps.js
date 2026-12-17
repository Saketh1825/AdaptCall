/**
 * Finds the moments when the listener could not hear the speaker.
 *
 * It reads what the browser actually *played*: when packets are missing, the decoder invents
 * filler ("concealed") samples. Lots of filler, or no audio at all, means speech was lost.
 * That is more truthful than counting lost packets, most of which nobody notices.
 */
export class GapDetector {
  constructor({ badRatio = 0.35, minGap = 200, joinWithin = 400, settle = 600 } = {}) {
    Object.assign(this, { badRatio, minGap, joinWithin, settle });
    this.prev = null; this.open = null; this.started = false;
  }

  /** @param s {t, connected, total, concealed} cumulative counters. @returns finished gap or null */
  push(s) {
    const p = this.prev;
    this.prev = s;
    if (!p) return null;
    const total = s.total - p.total, concealed = s.concealed - p.concealed;
    const reset = total < 0 || concealed < 0;                 // a new connection starts from zero
    const heard = s.connected && !reset && total > 0 && concealed / total < this.badRatio;
    if (!this.started) { this.started = heard; return null; }  // nothing to miss before the call begins

    if (!heard) {
      this.open ??= { from: p.t, to: s.t };
      this.open.to = s.t;
      return null;
    }
    if (this.open && s.t - this.open.to >= this.settle) {
      const gap = this.open; this.open = null;
      return gap.to - gap.from >= this.minGap ? gap : null;
    }
    return null;
  }

  get missing() { return !!this.open && this.prev.t - this.open.from >= this.minGap && this.prev.t - this.open.to < 300; }
}

const overlap = (a0, a1, b0, b1) => Math.max(0, Math.min(a1, b1) - Math.max(a0, b0));

/** Was at least `part` of [t0,t1] inside one of the gaps? */
export const lost = (t0, t1, gaps, part = 0.4) =>
  gaps.reduce((n, g) => n + overlap(t0, t1, g.from, g.to), 0) >= Math.max(1, (t1 - t0) * part);
