// Rehearsal only: throws away encoded audio on its way out, exactly as a failing network would. The audio clock keeps running.
let until = 0;
self.onrtctransform = ({ transformer: { readable, writable } }) =>
  readable.pipeThrough(new TransformStream({ transform(frame, out) { if (performance.now() >= until) out.enqueue(frame); } })).pipeTo(writable).catch(() => {});
self.onmessage = ({ data }) => { until = performance.now() + data; };
