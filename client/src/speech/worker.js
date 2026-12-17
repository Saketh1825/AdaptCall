import { pipeline, env } from '@huggingface/transformers';
import mjs from 'onnxruntime-web/ort-wasm-simd-threaded.asyncify.mjs?url';
import wasm from 'onnxruntime-web/ort-wasm-simd-threaded.asyncify.wasm?url';

// Speech is recognised here, on this device. Audio is never uploaded for transcription.
env.allowLocalModels = false;
env.backends.onnx.wasm.wasmPaths = { mjs: new URL(mjs, location.origin).href, wasm: new URL(wasm, location.origin).href };
env.backends.onnx.wasm.numThreads = self.crossOriginIsolated ? Math.min(4, Math.max(1, (navigator.hardwareConcurrency || 2) - 2)) : 1;

let asr;
self.onmessage = async ({ data }) => {
  try {
    if (data.type === 'load') {
      const files = new Map();
      asr = await pipeline('automatic-speech-recognition', data.model, {
        device: 'wasm', dtype: 'q8',
        progress_callback: (p) => {
          if (p.status !== 'progress' || !p.total) return;
          files.set(p.file, p);
          let a = 0, b = 0; for (const f of files.values()) { a += f.loaded; b += f.total; }
          if (b > 5e6) self.postMessage({ type: 'progress', value: a / b });
        },
      });
      await asr(new Float32Array(8000)); // the first run is slow; do it now
      self.postMessage({ type: 'ready' });
    } else {
      const r = await asr(data.audio, { return_timestamps: 'word' });
      self.postMessage({ type: 'result', id: data.id, text: r.text.trim(), words: (r.chunks ?? []).map((c) => ({ text: c.text, from: c.timestamp[0], to: c.timestamp[1] ?? c.timestamp[0] + 0.3 })) });
    }
  } catch (e) { self.postMessage({ type: 'error', id: data.id, message: String(e?.message ?? e) }); }
};
