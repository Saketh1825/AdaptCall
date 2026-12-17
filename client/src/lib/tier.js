/** Steps video down fast and back up slowly, so voice always gets the bandwidth first. */
const TIERS = [
  { id: 'full', video: 1_200_000, scale: 1 },
  { id: 'light', video: 250_000, scale: 2 },
  { id: 'voice', video: 0, scale: 1 },
];
export class TierPicker {
  constructor({ downAfter = 2, upAfter = 10 } = {}) { this.i = 0; this.bad = 0; this.good = 0; Object.assign(this, { downAfter, upAfter }); }
  /** Called once a second. @param s {loss 0..1, rtt ms, kbps available or null} */
  next({ loss, rtt, kbps }) {
    const need = [350, 90, 0][this.i];
    const poor = loss > 0.08 || rtt > 900 || (kbps != null && kbps < need);
    const room = [0, 600, 160][this.i];
    // While video is off the estimate barely moves, so low loss is enough to try again.
    const fine = loss < 0.02 && rtt < 450 && (this.i === 2 || kbps == null || kbps > room);
    this.bad = poor ? this.bad + 1 : 0;
    this.good = fine ? this.good + 1 : 0;
    if (this.bad >= this.downAfter && this.i < TIERS.length - 1) { this.i++; this.bad = this.good = 0; }
    else if (this.good >= this.upAfter && this.i > 0) { this.i--; this.good = 0; }
    return TIERS[this.i];
  }
}
