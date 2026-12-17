// IMA ADPCM: 4 bits per sample, tiny, exact in every browser. 16 kHz voice = 8 KB per second.
const STEP = [7, 8, 9, 10, 11, 12, 13, 14, 16, 17, 19, 21, 23, 25, 28, 31, 34, 37, 41, 45, 50, 55, 60, 66, 73, 80, 88, 97, 107, 118, 130, 143, 157, 173, 190, 209, 230, 253, 279, 307, 337, 371, 408, 449, 494, 544, 598, 658, 724, 796, 876, 963, 1060, 1166, 1282, 1411, 1552, 1707, 1878, 2066, 2272, 2499, 2749, 3024, 3327, 3660, 4026, 4428, 4871, 5358, 5894, 6484, 7132, 7845, 8630, 9493, 10442, 11487, 12635, 13899, 15289, 16818, 18500, 20350, 22385, 24623, 27086, 29794, 32767];
const INDEX = [-1, -1, -1, -1, 2, 4, 6, 8];
const clamp = (v, lo, hi) => (v < lo ? lo : v > hi ? hi : v);

function advance(st, code) {
  const step = STEP[st.i];
  let d = step >> 3;
  if (code & 4) d += step; if (code & 2) d += step >> 1; if (code & 1) d += step >> 2;
  st.p = clamp(st.p + (code & 8 ? -d : d), -32768, 32767);
  st.i = clamp(st.i + INDEX[code & 7], 0, 88);
  return st.p;
}
export function encode(pcm) {
  const out = new Uint8Array(Math.ceil(pcm.length / 2)), st = { p: 0, i: 0 };
  for (let n = 0; n < pcm.length; n++) {
    let d = pcm[n] - st.p, step = STEP[st.i], code = 0;
    if (d < 0) { code = 8; d = -d; }
    if (d >= step) { code |= 4; d -= step; } step >>= 1;
    if (d >= step) { code |= 2; d -= step; } step >>= 1;
    if (d >= step) code |= 1;
    advance(st, code);
    out[n >> 1] |= n & 1 ? code << 4 : code;
  }
  return out;
}
export function decode(bytes) {
  const out = new Int16Array(bytes.length * 2), st = { p: 0, i: 0 };
  for (let n = 0; n < out.length; n++) out[n] = advance(st, (bytes[n >> 1] >> (n & 1 ? 4 : 0)) & 15);
  return out;
}

export const toBase64 = (bytes) => { let s = ''; for (let i = 0; i < bytes.length; i += 8192) s += String.fromCharCode(...bytes.subarray(i, i + 8192)); return btoa(s); };
export const fromBase64 = (s) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));

export function toWav(pcm, rate = 16000) {
  const b = new ArrayBuffer(44 + pcm.length * 2), v = new DataView(b);
  const w = (o, s) => [...s].forEach((c, i) => v.setUint8(o + i, c.charCodeAt(0)));
  w(0, 'RIFF'); v.setUint32(4, 36 + pcm.length * 2, true); w(8, 'WAVEfmt '); v.setUint32(16, 16, true);
  v.setUint16(20, 1, true); v.setUint16(22, 1, true); v.setUint32(24, rate, true); v.setUint32(28, rate * 2, true);
  v.setUint16(32, 2, true); v.setUint16(34, 16, true); w(36, 'data'); v.setUint32(40, pcm.length * 2, true);
  new Int16Array(b, 44).set(pcm);
  return new Blob([b], { type: 'audio/wav' });
}
