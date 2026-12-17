// Runs on the audio thread: turns the microphone into 16 kHz mono blocks of 50 ms.
class Capture extends AudioWorkletProcessor {
  constructor() { super(); this.step = sampleRate / 16000; this.pos = 0; this.sum = 0; this.n = 0; this.out = new Int16Array(800); this.i = 0; }
  process([input]) {
    const ch = input[0];
    if (!ch) return true;
    for (let k = 0; k < ch.length; k++) {
      this.sum += ch[k]; this.n++; this.pos++;
      if (this.pos >= this.step) {
        this.pos -= this.step;
        this.out[this.i++] = Math.max(-1, Math.min(1, this.sum / this.n)) * 32767;
        this.sum = this.n = 0;
        if (this.i === 800) { this.port.postMessage(this.out, [this.out.buffer]); this.out = new Int16Array(800); this.i = 0; }
      }
    }
    return true;
  }
}
registerProcessor('capture', Capture);
