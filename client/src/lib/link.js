/**
 * Messages that survive anything: each is numbered, kept until the other side confirms it,
 * and sent again after a reconnect. Nothing is shown twice and nothing arrives out of order.
 */
export class ReliableLink {
  constructor({ onMessage, onPeerRestart, onChange }) {
    this.me = Math.random().toString(36).slice(2, 12);
    this.cb = { onMessage, onPeerRestart, onChange };
    this.outbox = []; this.seq = 0; this.seen = 0; this.peer = null; this.dc = null; this.ready = false; this.sinceAck = 0;
  }

  attach(dc) {
    this.dc = dc; this.ready = false;
    const hello = () => dc === this.dc && this.#raw({ k: 'hi', me: this.me, peer: this.peer, rx: this.seen });
    dc.onmessage = (e) => { if (dc === this.dc) this.#read(e.data); };
    dc.onclose = () => { if (dc === this.dc) { this.ready = false; this.cb.onChange?.(); } };
    dc.bufferedAmountLowThreshold = 64 * 1024;
    dc.onbufferedamountlow = () => dc === this.dc && this.#pump();
    if (dc.readyState === 'open') hello(); else dc.onopen = hello;
  }

  send(body) { const m = { k: 'm', n: ++this.seq, body }; this.outbox.push(m); this.#pump(); this.cb.onChange?.(); }
  /** Forget everything unsent, for when the other side has restarted and gets a fresh snapshot. */
  clear() { this.outbox = []; this.seq = 0; this.next = 1; }
  get pending() { return this.outbox.length; }

  #raw(m) { if (this.dc?.readyState !== 'open') return false; try { this.dc.send(JSON.stringify(m)); return true; } catch { return false; } }
  #pump() {
    if (!this.ready) return;
    for (const m of this.outbox) {
      if (m.n < this.next) continue;
      if (this.dc.bufferedAmount > 256 * 1024 || !this.#raw(m)) return;
      this.next = m.n + 1;
    }
  }
  #confirm(n) { this.outbox = this.outbox.filter((m) => m.n > n); this.cb.onChange?.(); }

  #read(data) {
    let m; try { m = JSON.parse(data); } catch { return; }
    if (m?.k === 'hi') {
      const restarted = this.peer && this.peer !== m.me;
      if (this.peer !== m.me) { this.peer = m.me; this.seen = 0; }
      const knowsMe = m.peer === this.me;
      if (restarted) { this.clear(); this.cb.onPeerRestart?.(); }
      else this.#confirm(knowsMe ? m.rx : 0);
      this.next = knowsMe ? m.rx + 1 : 1;
      this.ready = true;
      this.#pump(); this.cb.onChange?.();
    } else if (m?.k === 'ack') this.#confirm(m.rx);
    else if (m?.k === 'm') {
      if (m.n === this.seen + 1) { this.seen = m.n; try { this.cb.onMessage(m.body); } catch (e) { console.error(e); } }
      clearTimeout(this.ackTimer);
      if (++this.sinceAck >= 16) this.#ack(); else this.ackTimer = setTimeout(() => this.#ack(), 60);
    }
  }
  #ack() { this.sinceAck = 0; this.#raw({ k: 'ack', rx: this.seen }); }
}
