import { randomBytes, randomInt, timingSafeEqual } from 'node:crypto';

// No look-alike characters, so a code can be read aloud over the phone.
const ALPHABET = 'abcdefghjkmnpqrstuvwxyz23456789';
const EMPTY_TTL = 60 * 60_000;       // an empty room is forgotten after an hour
const MAX_AGE = 12 * 60 * 60_000;    // no room outlives a working day
const SEAT_HOLD = 2 * 60_000;        // a dropped guest keeps their seat this long

const same = (a, b) => {
  const x = Buffer.from(String(a)), y = Buffer.from(String(b));
  return x.length === y.length && timingSafeEqual(x, y);
};

export class Rooms {
  #rooms = new Map();
  constructor({ now = Date.now, max = 5000 } = {}) { this.now = now; this.max = max; }

  create() {
    this.sweep();
    if (this.#rooms.size >= this.max) return null;
    const id = Array.from({ length: 12 }, () => ALPHABET[randomInt(ALPHABET.length)]).join('');
    const hostKey = randomBytes(24).toString('base64url');
    this.#rooms.set(id, { id, hostKey, createdAt: this.now(), touched: this.now(), seats: { host: null, guest: null } });
    return { room: id, hostKey };
  }

  exists(id) { this.sweep(); return this.#rooms.has(id); }

  /** Claim a seat. `secret` identifies a person across reloads and reconnects. */
  join({ room, hostKey, secret, name, socketId }) {
    this.sweep();
    const r = this.#rooms.get(room);
    if (!r) return { error: 'not-found' };
    const role = hostKey ? 'host' : 'guest';
    if (role === 'host' && !same(hostKey, r.hostKey)) return { error: 'bad-key' };
    const seat = r.seats[role];
    if (role === 'guest' && seat && !same(seat.secret, secret)) {
      const free = !seat.socketId && this.now() - seat.seenAt > SEAT_HOLD;
      if (!free) return { error: 'full' };
    }
    const replaced = seat?.socketId && seat.socketId !== socketId ? seat.socketId : null;
    r.seats[role] = { secret, name, socketId, seenAt: this.now() };
    r.touched = this.now();
    return { role, replaced, peer: this.#view(r, role === 'host' ? 'guest' : 'host') };
  }

  /** The socket on the other side of the call, if this socket really holds a seat. */
  peerOf(room, socketId) {
    const r = this.#rooms.get(room);
    if (!r) return null;
    const role = this.roleOf(room, socketId);
    return role ? r.seats[role === 'host' ? 'guest' : 'host']?.socketId ?? null : null;
  }

  roleOf(room, socketId) {
    const s = this.#rooms.get(room)?.seats;
    return s?.host?.socketId === socketId ? 'host' : s?.guest?.socketId === socketId ? 'guest' : null;
  }

  isHost(room, hostKey) {
    const r = this.#rooms.get(room);
    return !!r && typeof hostKey === 'string' && same(hostKey, r.hostKey);
  }

  drop(room, socketId) {
    const r = this.#rooms.get(room), role = this.roleOf(room, socketId);
    if (!role) return;
    r.seats[role].socketId = null;
    r.seats[role].seenAt = r.touched = this.now();
  }

  sweep() {
    const now = this.now();
    for (const [id, r] of this.#rooms) {
      const live = r.seats.host?.socketId || r.seats.guest?.socketId;
      if (now - r.createdAt > MAX_AGE || (!live && now - r.touched > EMPTY_TTL)) this.#rooms.delete(id);
    }
  }

  get size() { return this.#rooms.size; }
  #view(r, role) { const s = r.seats[role]; return s ? { name: s.name, online: !!s.socketId } : null; }
}
