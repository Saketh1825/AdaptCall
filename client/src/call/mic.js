/** Feeds this person's own voice to a callback in 50 ms blocks, connected or not. */
export async function listen(track, onBlock) {
  const ctx = new AudioContext();
  await ctx.audioWorklet.addModule('/capture.js');
  const node = new AudioWorkletNode(ctx, 'capture', { numberOfOutputs: 1 });
  node.port.onmessage = (e) => onBlock(e.data);
  const src = ctx.createMediaStreamSource(new MediaStream([track]));
  const mute = new GainNode(ctx, { gain: 0 });
  src.connect(node).connect(mute).connect(ctx.destination);
  if (ctx.state === 'suspended') await ctx.resume().catch(() => {});
  return () => { node.port.onmessage = null; src.disconnect(); ctx.close().catch(() => {}); };
}
