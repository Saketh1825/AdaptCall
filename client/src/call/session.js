import { io } from 'socket.io-client';
import { Peer } from './peer.js';
import { listen } from './mic.js';
import { ReliableLink } from '../lib/link.js';
import { GapDetector, lost } from '../lib/gaps.js';
import { VoiceRing } from '../lib/ring.js';
import { Utterances, leadIn, tighten } from '../lib/vad.js';
import { encode, decode, toBase64, fromBase64, toWav } from '../lib/adpcm.js';
import { TierPicker } from '../lib/tier.js';
import { findPoints, mergePoint, makePoint, compare, newId } from '../lib/points.js';
import { explain, lines } from '../lib/say.js';
import { saveCard, getCard } from '../lib/cards.js';
import { Transcriber } from '../speech/transcriber.js';

const clock = () => performance.timeOrigin + performance.now();
const POLL = 200;            // how often we check what was really heard
const REPLAY_RATE = 1.25;    // missed speech is played slightly faster, at normal pitch
const SHORT = 750;           // shorter gaps are marked in the text; replayed only if they hit a key point
const MAX_REPLAY = 60_000;
const CHUNK = 9000;

/** A whole call, with no user interface: media, reconnection, recovery, key points. */
export class CallSession {
  #subs = new Set();
  #timers = [];
  #clips = new Map();

  constructor({ room, hostKey, secret, name, model, stream, config }) {
    Object.assign(this, { room, hostKey, secret, config });
    this.role = hostKey ? 'host' : 'guest';
    this.state = {
      role: this.role, room, name, phase: 'waiting', startedAt: null,
      mic: !!stream.getAudioTracks()[0], cam: !!stream.getVideoTracks()[0], local: stream, remoteVideo: null,
      peer: null, tier: 'full', missing: false, catchup: null,
      captions: [], points: [], myGaps: [], theirGaps: [], ask: null, recording: false,
      speech: { status: 'off', progress: 0 }, online: true,
    };
    this.audio = stream.getAudioTracks()[0]; this.video = stream.getVideoTracks()[0];
    this.ring = new VoiceRing(); this.vad = new Utterances(); this.gaps = new GapDetector(); this.tiers = new TierPicker();
    this.offset = 0; this.bestPing = Infinity; this.heldFrom = this.heldStart = null; this.pushed = new Set();
    this.speaker = new Audio(); this.speaker.autoplay = true;
    this.control = new ReliableLink({ onMessage: (m) => this.#receive(m), onPeerRestart: () => this.#peerRestarted(), onChange: () => {} });
    this.voice = new ReliableLink({ onMessage: (m) => this.#receiveVoice(m), onPeerRestart: () => {}, onChange: () => {} });
    this.model = model;
  }

  // ── State for the interface ────────────────────────────────────────────────
  subscribe = (fn) => { this.#subs.add(fn); return () => this.#subs.delete(fn); };
  get = () => this.state;
  #set(patch) { this.state = { ...this.state, ...(typeof patch === 'function' ? patch(this.state) : patch) }; this.#subs.forEach((f) => f()); }

  async start() {
    // After a reload, pick up where this device left off.
    const old = await getCard(`${this.room}-${this.role}`).catch(() => null);
    if (old) this.#set({ points: old.points.map((p) => ({ heard: 'yes', words: [], ...p, status: 'agreed' })), startedAt: old.startedAt });
    if (this.role === 'host') {
      this.reader = new Transcriber((speech) => this.#set({ speech }));
      this.reader.load(this.model);
    }
    if (this.audio) this.unlisten = await listen(this.audio, (b) => this.#hear(b)).catch((e) => { console.warn('mic:', e); return null; });
    this.socket = io({ transports: ['websocket', 'polling'], reconnectionDelay: 400, reconnectionDelayMax: 2500 });
    this.socket.on('connect', () => this.#join());
    this.socket.on('disconnect', () => this.#set({ online: false }));
    this.socket.on('peer', ({ online, name }) => {
      this.#set((s) => ({ peer: { ...s.peer, ...(name && { name }), here: online } }));
      if (online) this.#hello();
    });
    this.socket.on('left', () => this.#end('left'));
    this.socket.on('replaced', () => this.#end('replaced'));
    this.socket.on('signal', (m) => this.#signal(m));
    this.#timers.push(setInterval(() => this.#tick(), POLL), setInterval(() => this.#second(), 1000));
    this.onLine = () => { if (!this.dropped) this.socket.connect(); };
    addEventListener('online', this.onLine);
  }

  // ── Finding each other ─────────────────────────────────────────────────────
  async #join() {
    const { room, hostKey, secret } = this;
    const r = await this.socket.timeout(8000).emitWithAck('join', { room, hostKey, secret, name: this.state.name }).catch(() => ({ error: 'timeout' }));
    if (r.error === 'timeout') return this.socket.disconnect().connect();
    if (r.error) return this.#end(r.error);
    this.#set((s) => ({ online: true, peer: r.peer ? { ...s.peer, name: r.peer.name, here: r.peer.online } : s.peer }));
    this.#hello();
  }
  get #healthy() { return this.peer?.state === 'connected'; }
  /** "I'm here; here is whether I need a new connection." Only the host ever starts one. */
  #hello() { this.socket.emit('signal', { hello: true, need: !this.#healthy }); }

  #signal(m) {
    if (this.dropped) return;
    if (m.hello) {
      if (this.role === 'guest') { if (m.need) this.#answerHello(); return; }
      const young = this.peer && Date.now() - this.peer.at < 3000 && ['new', 'connecting'].includes(this.peer.state);
      if ((m.need && !young) || !this.peer) this.#connect(newId(), true);
      return;
    }
    if (m.sdp?.type === 'offer' && m.sid !== this.peer?.sid) this.#connect(m.sid, false);
    if (m.sid === this.peer?.sid) this.peer.signal(m);
  }
  #answerHello() { this.socket.emit('signal', { hello: true, need: true }); }

  #connect(sid, offerer) {
    this.peer?.close();
    this.peer = new Peer({
      ice: this.config.iceServers, sid, offerer,
      tracks: { audio: this.audio, video: this.state.cam && this.state.tier !== 'voice' ? this.video : null },
      send: (m) => this.socket.emit('signal', m),
      onTrack: (t) => {
        if (t.kind === 'audio') { this.speaker.srcObject = new MediaStream([t]); this.speaker.play().catch(() => {}); }
        else this.#set({ remoteVideo: new MediaStream([t]) });
      },
      onChannels: (a, b) => { this.control.attach(a); this.voice.attach(b); },
      onState: (st) => this.#peerState(st),
    });
  }
  #peerState(st) {
    clearTimeout(this.fixTimer);
    if (st === 'connected') {
      this.#set((s) => ({ phase: 'live', startedAt: s.startedAt ?? Date.now() }));
      this.#limit();
      this.#introduce();
    } else if (['disconnected', 'failed', 'closed'].includes(st)) {
      if (this.state.phase === 'live') this.#set({ phase: 'reconnecting' });
      this.fixTimer = setTimeout(() => this.#repair(), st === 'disconnected' ? 2000 : 0);
    }
  }
  #repair() {
    if (this.state.phase === 'ended' || this.dropped || this.#healthy || !this.socket.connected) return;
    if (this.role === 'host') this.#connect(newId(), true); else this.#hello();
  }
  #introduce() {
    const { name, mic, cam, tier } = this.state;
    this.control.send({ type: 'me', name, mic, cam, tier });
  }
  #peerRestarted() {
    // They reloaded the page. Bring them back to exactly where the conversation was.
    this.bestPing = Infinity;
    this.#introduce();
    if (this.role !== 'host') return;
    this.control.send({ type: 'catchall', captions: this.state.captions.slice(-60) });
    for (const p of this.state.points.filter((x) => x.status === 'agreed')) { this.#sharePoint(p); this.#shareVoice(p); }
  }

  // ── What was really heard ──────────────────────────────────────────────────
  async #tick() {
    if (this.state.phase === 'waiting' || this.state.phase === 'ended' || this.polling) return;
    this.polling = true;
    const s = this.peer ? await this.peer.stats().catch(() => null) : null;
    this.polling = false;
    const t = clock(), delay = Math.min(s?.delay ?? 120, 1000);
    const gap = this.gaps.push({ t: t - delay, connected: !!s?.connected, total: s?.total ?? 0, concealed: s?.concealed ?? 0 });
    if (s) this.last = s;
    if (this.gaps.missing !== this.state.missing) this.#set({ missing: this.gaps.missing });
    if (gap && this.state.peer?.mic !== false) this.#missed(gap.from + this.offset - 150, gap.to + this.offset + 150);
  }

  /** Ask the speaker for what we missed. Times are on the speaker's clock. */
  #missed(from, to) {
    // Anything lost while live speech is held back will come with the catch-up anyway.
    const held = this.heldStart !== null && from >= this.heldStart - 300, short = to - from < SHORT;
    const gap = { id: newId(), from, to, state: 'missed', held };
    this.#addGap(gap);
    this.control.send({ type: 'gap', gap });
    if (held) return;
    if (short) return this.#closeGap(gap.id, 'text');
    this.control.send({ type: 'need', id: gap.id, from: Math.max(from, to - MAX_REPLAY), to });
  }
  #addGap(gap) { this.#set((s) => ({ myGaps: [...s.myGaps, gap].slice(-200) })); }
  #closeGap(id, state) {
    this.#set((s) => ({ myGaps: s.myGaps.map((g) => (g.id === id ? { ...g, state } : g)) }));
    this.control.send({ type: 'gapstate', id, state });
  }

  /** Someone missed us: send that part of our own voice, with the pauses squeezed out. */
  #serve({ id, from, to, follow }) {
    const { voicedMs } = tighten(this.ring.slice(from, to + (follow ? 0 : 200)));
    if (voicedMs < (follow ? 250 : 160)) return this.control.send({ type: 'nothing', id, to });
    const lead = follow ? 0 : leadIn(this.ring.slice(from - 3000, from));
    this.#sendClip(id, 'replay', tighten(this.ring.slice(from - lead, to + (follow ? 0 : 200))).pcm, { to });
  }
  #sendClip(id, use, pcm, extra = {}) {
    const bytes = encode(pcm), n = Math.ceil(bytes.length / CHUNK);
    for (let i = 0; i < n; i++) this.voice.send({ id, use, i, n, ...(i === 0 && extra), data: toBase64(bytes.subarray(i * CHUNK, (i + 1) * CHUNK)) });
  }
  #receiveVoice(m) {
    const c = this.#clips.get(m.id) ?? { parts: [], got: 0 };
    this.#clips.set(m.id, c);
    if (m.i === 0) Object.assign(c, { to: m.to, use: m.use, push: m.push });
    c.parts[m.i] = fromBase64(m.data); c.got++;
    if (c.got < m.n) return;
    this.#clips.delete(m.id);
    const all = new Uint8Array(c.parts.reduce((a, p) => a + p.length, 0));
    let o = 0; for (const p of c.parts) { all.set(p, o); o += p.length; }
    const pcm = decode(all);
    if (c.use === 'replay') this.#queueReplay({ id: m.id, pcm, push: c.push });
    else if (c.use === 'point') this.#keepVoice(m.id, toWav(pcm));
    else if (c.use === 'answer') this.#answerVoice(m.id, pcm);
  }

  // ── Catching up ────────────────────────────────────────────────────────────
  #queueReplay(clip) {
    if (this.follow?.id === clip.id) return this.#play({ ...clip, gapId: this.follow.gapId, round: this.follow.round });
    if (clip.push) this.#addGap({ id: clip.id, ...clip.push, state: 'missed' });
    if (!this.state.myGaps.some((g) => g.id === clip.id && g.state === 'missed')) return; // skipped in the meantime
    (this.replays ??= []).push(clip);
    if (!this.state.catchup) this.#play(this.replays.shift());
  }
  #play(clip) {
    this.follow = null; clearTimeout(this.followTimer);
    const url = URL.createObjectURL(toWav(clip.pcm)), a = (this.player = new Audio(url));
    a.playbackRate = REPLAY_RATE; a.preservesPitch = true;
    // Live speech is held back while we replay, then fetched too, so nothing is talked over.
    this.heldStart ??= this.heldFrom = clock() + this.offset - Math.min(this.last?.delay ?? 120, 1000);
    this.speaker.muted = true;
    const gapId = clip.gapId ?? clip.id;
    const left = () => Math.round((clip.pcm.length / 16 / REPLAY_RATE - a.currentTime * 1000 / REPLAY_RATE) / 1000);
    this.#set({ catchup: { gapId, seconds: left() } });
    this.control.send({ type: 'catching', on: true });
    a.ontimeupdate = () => this.state.catchup?.gapId === gapId && this.#set({ catchup: { gapId, seconds: Math.max(0, left()) } });
    const done = (state) => { a.onended = a.onerror = a.ontimeupdate = null; URL.revokeObjectURL(url); if (!clip.gapId) this.#closeGap(clip.id, state); this.#afterReplay(clip); };
    this.skipReplay = () => {
      a.onended = a.onerror = a.ontimeupdate = null; a.pause(); URL.revokeObjectURL(url);
      for (const c of [clip, ...(this.replays ?? [])]) if (!c.gapId) this.#closeGap(c.id, 'skipped');
      this.replays = []; this.#live('skipped');
    };
    a.onended = () => done('heard'); a.onerror = () => done('text');
    a.play().catch(() => done('text'));
  }
  #afterReplay(clip) {
    const next = this.replays?.shift();
    if (next) return this.#play(next);
    const round = (clip.round ?? 0) + 1;
    if (round > 8) return this.#live();
    if (!this.#healthy) { this.followTimer = setTimeout(() => this.#afterReplay(clip), 400); return; } // wait for the line
    const from = this.heldFrom, to = clock() + this.offset;
    // Whatever was said during the replay: play it as well, until we are level again.
    this.follow = { id: newId(), gapId: clip.gapId ?? clip.id, round };
    this.heldFrom = to;
    this.control.send({ type: 'need', id: this.follow.id, from, to, follow: true });
    clearTimeout(this.followTimer);
    this.followTimer = setTimeout(() => this.follow && this.#live(), 4000);
  }
  #live(result = 'heard') {
    clearTimeout(this.followTimer);
    for (const g of this.state.myGaps) if (g.held && g.state === 'missed') this.#closeGap(g.id, result);
    this.follow = null; this.heldFrom = this.heldStart = null; this.skipReplay = null;
    this.speaker.muted = false;
    if (this.state.catchup) { this.#set({ catchup: null }); this.control.send({ type: 'catching', on: false }); }
  }

  // ── Messages ───────────────────────────────────────────────────────────────
  #receive(m) {
    const points = (fn) => this.#set((s) => ({ points: s.points.map(fn) }));
    switch (m.type) {
      case 'me': return this.#set((s) => ({ peer: { ...s.peer, here: true, name: m.name, mic: m.mic, cam: m.cam, tier: m.tier } }));
      case 'ping': return this.control.send({ type: 'pong', a: m.a, b: clock() });
      case 'pong': {
        const now = clock(), rtt = now - m.a;
        if (rtt < 2000 && rtt < this.bestPing) { // a ping that waited out a disconnect says nothing about the clock
          this.bestPing = rtt; this.offset = m.b - (m.a + rtt / 2); }
        return;
      }
      case 'caption': return this.#addCaption({ ...m.caption, who: 'them' });
      case 'catchall': return this.#set({ captions: m.captions.map((c) => ({ ...c, who: c.who === 'me' ? 'them' : 'me' })) });
      case 'gap': this.#set((s) => ({ theirGaps: [...s.theirGaps, m.gap].slice(-200) })); return this.#rejudge();
      case 'gapstate': this.#set((s) => ({ theirGaps: s.theirGaps.map((g) => (g.id === m.id ? { ...g, state: m.state } : g)) })); return this.#rejudge();
      case 'need': return this.#serve(m);
      case 'nothing':
        if (this.follow?.id === m.id) return this.#live();
        return this.#closeGap(m.id, 'silence');
      case 'catching': return this.#set((s) => ({ peer: { ...s.peer, catching: m.on } }));
      case 'point': {
        this.#set((s) => ({ points: [...s.points.filter((p) => p.id !== m.point.id), { ...s.points.find((p) => p.id === m.point.id), ...m.point }].sort((a, b) => a.t0 - b.t0) }));
        return this.#saveCard();
      }
      case 'unpoint': this.#set((s) => ({ points: s.points.filter((p) => p.id !== m.id) })); return this.#saveCard();
      case 'ask': return this.#set({ ask: { id: m.id, pointId: m.pointId } });
      case 'answer': return points((p) => (p.id === m.pointId ? { ...p, understood: 'answered', answer: { id: m.id, ...this.#judge(p, m) } } : p));
      case 'end': return this.#end('ended');
    }
  }
  #addCaption(c) { this.#set((s) => ({ captions: [...s.captions.filter((x) => x.id !== c.id), c].sort((a, b) => a.t0 - b.t0).slice(-300) })); }
  sendText(text) {
    const t = clock(), caption = { id: newId(), t0: t, t1: t, text: text.trim().slice(0, 500), typed: true, who: 'me' };
    if (!caption.text) return;
    this.#addCaption(caption); this.control.send({ type: 'caption', caption });
  }

  // ── Listening to ourselves ─────────────────────────────────────────────────
  #hear(pcm) {
    if (!this.state.mic) pcm.fill(0); // muted means muted: nothing is kept
    const { t0, t1 } = this.ring.write(pcm, clock());
    const u = this.vad.push(pcm, t0, t1);
    if (u && this.role === 'host' && this.state.phase !== 'waiting') this.#read(u);
  }
  async #read(u) {
    const r = await this.reader.read(this.ring.slice(u.t0, u.t1)).catch(() => null);
    if (!r || this.state.phase === 'ended') return;
    const words = r.words.map((w) => ({ text: w.text, t0: Math.round(u.t0 + w.from * 1000), t1: Math.round(u.t0 + w.to * 1000) }));
    const caption = { id: newId(), who: 'me', t0: u.t0, t1: u.t1, text: r.text, words };
    this.#addCaption(caption);
    this.control.send({ type: 'caption', caption });
    const found = findPoints(caption);
    for (const p of found) this.#offerPoint(p);
    if (this.config.ai) this.#secondReader(caption, found);
  }

  // ── Key points (the person giving instructions) ────────────────────────────
  #offerPoint(p) {
    this.#set((s) => {
      const prev = s.points.at(-1), merged = mergePoint(prev, p);
      if (p.tail && !merged) return {};
      return { points: merged ? [...s.points.slice(0, -1), merged] : [...s.points, p] };
    });
    this.#rejudge();
  }
  /** Did the listener hear this point? Judged word by word against their gaps. */
  #rejudge() {
    this.#set((s) => ({ points: s.points.map((p) => {
      if (!p.words?.length && p.typed) return p;
      const units = p.words?.length ? p.words : [{ t0: p.t0, t1: p.t1, text: p.quote }];
      const hit = (w, states) => lost(w.t0, w.t1, s.theirGaps.filter((g) => states.includes(g.state)));
      const gone = units.filter((w) => hit(w, ['missed', 'skipped', 'text', 'heard']));
      const open = gone.filter((w) => !hit(w, ['heard']));
      return { ...p, heard: open.length ? 'missed' : gone.length ? 'recovered' : 'yes', lostWords: (open.length ? open : gone).map((w) => w.text).join(' ') };
    }) }));
    // A gap too short to replay just swallowed part of an instruction. That one is worth replaying.
    for (const p of this.state.points) {
      if (p.heard !== 'missed' || this.pushed.has(p.id) || !p.words?.length) continue;
      const tiny = p.words.some((w) => lost(w.t0, w.t1, this.state.theirGaps.filter((g) => g.state === 'text')));
      if (!tiny) continue;
      this.pushed.add(p.id);
      const id = newId(), span = { from: p.t0, to: p.t1 };
      this.#set((s) => ({ theirGaps: [...s.theirGaps, { id, ...span, state: 'missed' }] }));
      this.#sendClip(id, 'replay', tighten(this.ring.slice(p.t0 - 250, p.t1 + 300)).pcm, { push: span });
    }
  }
  async #secondReader(caption, found) {
    if (caption.text.split(' ').length < 4) return;
    const r = await this.#ai('points', { text: caption.text });
    for (const a of r?.points ?? []) {
      const mine = found.find((p) => p.kind === a.kind);
      if (mine) {
        const clash = a.kind === 'medicine' && [['amount', a.amount], ['times', a.timesPerDay], ['days', a.days]].some(([k, v]) => v != null && mine.slots[k] !== undefined && mine.slots[k] !== v);
        if (clash) this.#set((s) => ({ points: s.points.map((p) => (p.quote.includes(mine.quote) && p.status === 'found' ? { ...p, slots: { ...p.slots, flags: [...new Set([...p.slots.flags, 'ai'])] } } : p)) }));
      } else if (!found.length) {
        this.#offerPoint(makePoint({ kind: 'note', note: a.summary, quote: a.quote, slots: null, t0: caption.t0, t1: caption.t1, words: caption.words, ai: true }));
      }
    }
  }
  async #ai(path, body) {
    try {
      const r = await fetch(`/api/ai/${path}`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ room: this.room, hostKey: this.hostKey, ...body }) });
      return r.ok ? await r.json() : null;
    } catch { return null; }
  }

  addPoint(text) {
    const t = clock(), base = { text: text.trim().slice(0, 400), t0: t, t1: t, words: [] };
    if (!base.text) return;
    const found = findPoints(base).filter((p) => !p.tail);
    const made = found.length ? found : [makePoint({ kind: 'note', note: base.text, quote: base.text, slots: null, t0: t, t1: t })];
    this.#set((s) => ({ points: [...s.points, ...made.map((p) => ({ ...p, typed: true }))] }));
  }
  editPoint(id, text) {
    const old = this.state.points.find((p) => p.id === id), clean = text.trim().slice(0, 400);
    if (!old || !clean) return;
    const [f] = findPoints({ text: clean, t0: old.t0, t1: old.t1, words: [] });
    // Their recorded voice no longer matches the corrected words, so it is not attached.
    const next = f && !f.tail ? { ...old, ...f, id } : { ...old, kind: 'note', note: clean, quote: clean, slots: null };
    this.#set((s) => ({ points: s.points.map((p) => (p.id === id ? { ...next, words: old.words, status: 'found', edited: true, understood: 'no', answer: null } : p)) }));
    if (old.status === 'agreed') this.control.send({ type: 'unpoint', id });
  }
  removePoint(id) {
    const p = this.state.points.find((x) => x.id === id);
    this.#set((s) => ({ points: s.points.filter((x) => x.id !== id) }));
    if (p?.status === 'agreed') this.control.send({ type: 'unpoint', id });
    this.#saveCard();
  }
  approvePoint(id) {
    this.#set((s) => ({ points: s.points.map((p) => (p.id === id ? { ...p, status: 'agreed', slots: p.slots && { ...p.slots, flags: [] } } : p)) }));
    const p = this.state.points.find((x) => x.id === id);
    if (!p) return;
    this.#sharePoint(p); this.#shareVoice(p); this.#saveCard();
  }
  #sharePoint({ answer, words, lostWords, ...p }) { this.control.send({ type: 'point', point: p }); } // eslint-disable-line no-unused-vars
  #shareVoice(p) {
    if (p.typed || p.edited || p.ai) return;
    const pcm = this.ring.slice(p.t0 - 250, p.t1 + 350);
    if (pcm.length > 8000 && pcm.length < 16000 * 45) this.#sendClip(p.id, 'point', pcm);
  }
  #keepVoice(id, voice) { this.#set((s) => ({ points: s.points.map((p) => (p.id === id ? { ...p, voice } : p)) })); this.#saveCard(); }

  // ── Checking understanding ─────────────────────────────────────────────────
  askPoint(id) {
    this.#set((s) => ({ points: s.points.map((p) => (p.id === id ? { ...p, understood: 'asked', answer: null } : p)) }));
    this.control.send({ type: 'ask', id: newId(), pointId: id });
  }
  startAnswer() { this.answerFrom = clock(); this.#set({ recording: true }); }
  finishAnswer() {
    const { ask } = this.state;
    this.#set({ recording: false });
    const { pcm, voicedMs } = tighten(this.ring.slice(this.answerFrom, clock()), 16000, 500);
    if (voicedMs < 300) return false;
    this.control.send({ type: 'answer', id: ask.id, pointId: ask.pointId, voice: true });
    this.#sendClip(ask.id, 'answer', pcm);
    this.#set({ ask: null });
    return true;
  }
  typeAnswer(text) { this.#reply({ text: text.trim().slice(0, 500) }); }
  unsure() { this.#reply({ unsure: true }); }
  #reply(body) { const { ask } = this.state; this.control.send({ type: 'answer', id: ask.id, pointId: ask.pointId, ...body }); this.#set({ ask: null, recording: false }); }

  #judge(p, m) {
    if (m.unsure) return { verdict: 'unsure', notes: [] };
    if (m.voice) return { verdict: 'reading', notes: [] };
    const r = compare(p, m.text);
    if (this.config.ai) this.#secondOpinion(p, m.id, m.text, r);
    return { text: m.text, verdict: r.verdict, notes: explain(r) };
  }
  #patchAnswer(id, patch) { this.#set((s) => ({ points: s.points.map((p) => (p.answer?.id === id ? { ...p, answer: { ...p.answer, ...patch } } : p)) })); }
  async #answerVoice(id, pcm) {
    // The answer and its sound travel separately; let the message land first.
    for (let i = 0; i < 20 && !this.state.points.some((p) => p.answer?.id === id); i++) await new Promise((r) => setTimeout(r, 100));
    const p = this.state.points.find((x) => x.answer?.id === id);
    if (!p) return;
    this.#patchAnswer(id, { voice: toWav(pcm) });
    const r = await this.reader.read(pcm, true).catch(() => null);
    if (!r) return this.#patchAnswer(id, { verdict: 'listen', notes: [] });
    const c = compare(p, r.text);
    this.#patchAnswer(id, { text: r.text, verdict: c.verdict, notes: explain(c) });
    if (this.config.ai) this.#secondOpinion(p, id, r.text, c);
  }
  /** Claude may settle an "unclear" or raise a doubt. It can never overrule a mismatch. */
  async #secondOpinion(p, id, text, mine) {
    const r = await this.#ai('check', { instruction: lines(p).join('. ') || p.quote, answer: text });
    if (!r || mine.verdict === 'mismatch') return;
    if (mine.verdict === 'unclear' || r.verdict === 'mismatch') this.#patchAnswer(id, { verdict: r.verdict, notes: [r.reason] });
  }
  settlePoint(id, ok) {
    this.#set((s) => ({ points: s.points.map((p) => (p.id === id ? { ...p, understood: ok ? 'yes' : 'again' } : p)) }));
    const p = this.state.points.find((x) => x.id === id);
    if (p) this.#sharePoint(p);
    this.#saveCard();
  }

  // ── Once a second ──────────────────────────────────────────────────────────
  #second() {
    if (this.state.phase === 'ended') return;
    if (this.control.ready) this.control.send({ type: 'ping', a: clock() });
    const stuck = this.peer && !this.#healthy && Date.now() - this.peer.at > 9000;
    if (stuck && this.state.peer?.here) { this.peer.at = Date.now(); this.#repair(); }
    if (!this.last?.connected) return;
    const tier = this.tiers.next(this.last);
    if (tier.id !== this.state.tier) { this.#set({ tier: tier.id }); this.#limit(); this.#introduce(); }
  }
  #limit() {
    const t = { full: { video: 1_200_000, scale: 1 }, light: { video: 250_000, scale: 2 }, voice: { video: 0, scale: 1 } }[this.state.tier];
    this.peer?.setTrack('video', t.video && this.state.cam ? this.video : null);
    this.peer?.limit(t);
  }

  // ── Controls ───────────────────────────────────────────────────────────────
  setMic(on) { if (!this.audio) return; this.audio.enabled = on; this.#set({ mic: on }); this.#introduce(); }
  setCam(on) { if (!this.video) return; this.video.enabled = on; this.#set({ cam: on }); this.#limit(); this.#introduce(); }

  /** Rehearsals. Both really stop the sound, so detection and recovery are truly exercised. */
  dropVoice(ms) { this.peer?.dropAudio(ms); }
  dropConnection(ms) {
    this.dropped = true;
    this.socket.disconnect(); this.peer?.close(); this.#peerState('closed');
    setTimeout(() => { this.dropped = false; if (this.state.phase !== 'ended') this.socket.connect(); }, ms);
  }

  #saveCard() {
    const { points, peer, role, name, room } = this.state, agreed = points.filter((p) => p.status === 'agreed');
    return saveCard({
      id: `${room}-${role}`, role, from: role === 'guest' ? peer?.name : name, to: role === 'guest' ? name : peer?.name, startedAt: this.state.startedAt,
      points: agreed.map(({ id, kind, slots, note, quote, understood, voice, t0, t1 }) => ({ id, kind, slots, note, quote, understood, voice, t0, t1 })),
    }).catch((e) => console.warn("card:", e));
  }

  async hangUp() {
    if (this.role === 'host') {
      this.control.send({ type: 'end' });
      for (let i = 0; i < 20 && (this.control.pending || this.voice.pending) && this.#healthy; i++) await new Promise((r) => setTimeout(r, 100));
    }
    this.socket?.emit('leave');
    this.#end('ended');
  }
  #end(reason) {
    if (this.state.phase === 'ended') return;
    if (this.state.startedAt) this.#saveCard();
    this.#set({ phase: 'ended', reason, catchup: null, ask: null, endedAt: Date.now() });
    this.destroy();
  }
  destroy() {
    this.#timers.forEach(clearInterval); clearTimeout(this.fixTimer); clearTimeout(this.followTimer);
    removeEventListener('online', this.onLine);
    this.player?.pause(); this.speaker.srcObject = null;
    this.unlisten?.(); this.reader?.stop(); this.peer?.close(); this.socket?.disconnect();
    this.state.local.getTracks().forEach((t) => t.stop());
  }
}
