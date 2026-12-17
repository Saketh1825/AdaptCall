// Whisper invents these from breath and noise. They are never instructions.
const INVENTED = /^(?:[\s.,!?…♪-]*|thank(?:s| you)(?: (?:so|very) much)?(?: for watching)?[.!]*|you[.!]*|bye[.!]*|\[.*\]|\(.*\)|♪.*|.*(?:amara\.org|subscribe).*)$/i;
const stutter = (t) => { const w = t.toLowerCase().split(/\s+/); return w.length > 12 && new Set(w).size < w.length / 4; };

const MODELS = { fast: 'onnx-community/whisper-base.en_timestamped', careful: 'onnx-community/whisper-small.en_timestamped' };

/** One queue in front of the speech worker. Patients' answers jump ahead of live captions. */
export class Transcriber {
  constructor(onState) { this.onState = onState; this.jobs = []; this.waiting = new Map(); this.busy = false; this.status = 'off'; }

  load(model = 'fast') {
    if (this.worker) return;
    this.worker = new Worker(new URL('./worker.js', import.meta.url), { type: 'module' });
    this.worker.onmessage = ({ data }) => this.#on(data);
    this.worker.onerror = (e) => this.#on({ type: 'error', message: e.message });
    this.#state('loading', 0);
    this.worker.postMessage({ type: 'load', model: MODELS[model] });
  }
  /** @returns {Promise<{text, words}|null>} null when there was nothing to read */
  read(pcm, urgent = false) {
    if (this.status === 'failed') return Promise.reject(new Error('speech-off'));
    return new Promise((resolve, reject) => {
      const job = { id: crypto.randomUUID(), pcm, resolve, reject };
      if (urgent) this.jobs.unshift(job); else this.jobs.push(job);
      this.#next();
    });
  }
  stop() { this.worker?.terminate(); this.worker = null; this.#fail('stopped'); }

  #state(status, progress) { this.status = status; this.onState?.({ status, progress }); }
  #next() {
    if (this.busy || this.status !== 'ready') return;
    const job = this.jobs.shift();
    if (!job) return;
    this.busy = true; this.waiting.set(job.id, job);
    const audio = Float32Array.from(job.pcm, (v) => v / 32768);
    this.worker.postMessage({ type: 'read', id: job.id, audio }, [audio.buffer]);
  }
  #fail(message) { for (const j of [...this.waiting.values(), ...this.jobs]) j.reject(new Error(message)); this.waiting.clear(); this.jobs = []; this.busy = false; }
  #on(m) {
    if (m.type === 'progress') return this.#state('loading', m.value);
    if (m.type === 'ready') { this.#state('ready', 1); return this.#next(); }
    const job = this.waiting.get(m.id);
    if (m.type === 'error' && !job) { console.error('speech:', m.message); this.#fail(m.message); return this.#state('failed', 0); }
    if (!job) return;
    this.waiting.delete(m.id); this.busy = false;
    if (m.type === 'error') job.reject(new Error(m.message));
    else job.resolve(INVENTED.test(m.text) || stutter(m.text) ? null : { text: m.text, words: m.words });
    this.#next();
  }
}
