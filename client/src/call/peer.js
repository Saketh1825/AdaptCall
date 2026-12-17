/**
 * One WebRTC connection. If it breaks, it is thrown away and a new one is made:
 * simpler and more dependable than repairing a half-dead one.
 * Audio and video slots exist from the start, so a late camera never needs renegotiation.
 */
export class Peer {
  constructor({ ice, sid, offerer, tracks, send, onTrack, onChannels, onState }) {
    Object.assign(this, { sid, send, onState, at: Date.now(), tracks, early: [] });
    const pc = (this.pc = new RTCPeerConnection({ iceServers: ice, bundlePolicy: 'max-bundle' }));
    pc.onicecandidate = (e) => e.candidate && send({ sid, ice: e.candidate.toJSON() });
    pc.onconnectionstatechange = () => onState(pc.connectionState);
    pc.ontrack = (e) => onTrack(e.track);
    const open = (label, id) => pc.createDataChannel(label, { negotiated: true, id, ordered: true });
    onChannels(open('control', 0), open('voice', 1));
    if (offerer) {
      this.audio = pc.addTransceiver('audio', { direction: 'sendrecv' });
      this.video = pc.addTransceiver('video', { direction: 'sendrecv' });
      this.#offer();
    }
  }
  async #offer() {
    await this.#fill();
    await this.pc.setLocalDescription();
    this.send({ sid: this.sid, sdp: this.pc.localDescription.toJSON() });
  }
  async signal({ sdp, ice }) {
    try {
      if (sdp) {
        await this.pc.setRemoteDescription(sdp);
        if (sdp.type === 'offer') {
          [this.audio, this.video] = this.pc.getTransceivers();
          this.audio.direction = this.video.direction = 'sendrecv';
          await this.#fill();
          await this.pc.setLocalDescription();
          this.send({ sid: this.sid, sdp: this.pc.localDescription.toJSON() });
        }
        for (const c of this.early.splice(0)) await this.pc.addIceCandidate(c);
      } else if (ice) {
        if (this.pc.remoteDescription) await this.pc.addIceCandidate(ice); else this.early.push(ice);
      }
    } catch (e) { if (this.pc.signalingState !== 'closed') console.warn('signal:', e.message); }
  }
  #fill() { return Promise.all([this.audio.sender.replaceTrack(this.tracks.audio ?? null), this.video.sender.replaceTrack(this.tracks.video ?? null)]); }
  setTrack(kind, track) { this.tracks = { ...this.tracks, [kind]: track }; return this[kind]?.sender.replaceTrack(track ?? null).catch(() => {}); }

  /** Really lose outgoing sound for a while. */
  dropAudio(ms) {
    const sender = this.audio?.sender;
    if (!sender) return;
    if (!this.cutter) {
      if (!('RTCRtpScriptTransform' in window)) { const track = this.tracks.audio; this.setTrack('audio', null); setTimeout(() => this.setTrack('audio', track), ms); return; }
      this.cutter = new Worker('/cut.js');
      sender.transform = new RTCRtpScriptTransform(this.cutter);
    }
    this.cutter.postMessage(ms);
  }
  async limit({ video, scale }) {
    const set = async (t, change) => { const p = t?.sender.getParameters(); if (!p?.encodings?.length) return; Object.assign(p.encodings[0], change); await t.sender.setParameters(p).catch(() => {}); };
    await set(this.audio, { maxBitrate: 32_000, priority: 'high', networkPriority: 'high' });
    if (video) await set(this.video, { maxBitrate: video, scaleResolutionDownBy: scale });
  }
  async stats() {
    const out = { connected: this.pc.connectionState === 'connected', total: 0, concealed: 0, loss: 0, rtt: 0, kbps: null, delay: 120 };
    for (const s of (await this.pc.getStats()).values()) {
      if (s.type === 'inbound-rtp' && s.kind === 'audio') {
        if (s.totalSamplesReceived !== undefined) { out.total = s.totalSamplesReceived; out.concealed = s.concealedSamples ?? 0; }
        else { out.total = s.packetsReceived + s.packetsLost; out.concealed = s.packetsLost; }
        // The delay right now, not the average since the call began.
        const was = this.buffer ?? { delay: 0, count: 0 }, count = (s.jitterBufferEmittedCount ?? 0) - was.count;
        if (count > 0) this.delayNow = ((s.jitterBufferDelay - was.delay) / count) * 1000;
        this.buffer = { delay: s.jitterBufferDelay ?? 0, count: s.jitterBufferEmittedCount ?? 0 };
        out.delay = this.delayNow ?? 120;
      } else if (s.type === 'remote-inbound-rtp') { out.loss = Math.max(out.loss, s.fractionLost ?? 0); if (s.roundTripTime) out.rtt = s.roundTripTime * 1000; }
      else if (s.type === 'candidate-pair' && s.nominated && s.availableOutgoingBitrate) out.kbps = s.availableOutgoingBitrate / 1000;
    }
    return out;
  }
  get state() { return this.pc.connectionState; }
  close() { this.cutter?.terminate(); this.pc.onconnectionstatechange = null; this.pc.ontrack = null; this.pc.onicecandidate = null; this.pc.close(); }
}
