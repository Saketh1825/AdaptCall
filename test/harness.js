import { once } from 'node:events';
import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { chromium } from 'playwright-core';
import { createApp } from '../server/app.js';

const here = import.meta.dirname;
export const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const wav = (n) => readFileSync(path.join(here, 'audio', `${n}.wav`)).toString('base64');

/** Replaces the camera and microphone with ones a test can speak through. Everything after that is real. */
function fakeDevices() {
  if (!navigator.mediaDevices) return; // the blank first page
  window.testCall = {};
  let ctx, out;
  navigator.mediaDevices.getUserMedia = async (want) => {
    await new Promise((r) => setTimeout(r, window.gumDelay ?? 0));
    if (!ctx) {
      ctx = new AudioContext(); out = ctx.createMediaStreamDestination();
      // Like a real room: never perfectly silent.
      const hush = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate), d = hush.getChannelData(0), n = ctx.createBufferSource();
      for (let i = 0; i < d.length; i++) d[i] = (Math.random() - 0.5) * 0.002;
      n.buffer = hush; n.loop = true; n.connect(out); n.start();
    }
    const s = new MediaStream();
    if (want.audio) s.addTrack(out.stream.getAudioTracks()[0]);
    if (want.video) {
      const c = Object.assign(document.createElement('canvas'), { width: 640, height: 480 }), g = c.getContext('2d'); let n = 0;
      setInterval(() => { g.fillStyle = `hsl(${n++ % 360} 40% 40%)`; g.fillRect(0, 0, 640, 480); g.fillStyle = '#fff'; g.font = '60px sans-serif'; g.fillText(String(n), 260, 260); }, 66);
      s.addTrack(c.captureStream(15).getVideoTracks()[0]);
    }
    return s;
  };
  window.speak = async (b64) => {
    const buf = await ctx.decodeAudioData(Uint8Array.from(atob(b64), (c) => c.charCodeAt(0)).buffer), src = ctx.createBufferSource();
    src.buffer = buf; src.connect(out); src.start();
    return new Promise((r) => (src.onended = () => r(buf.duration)));
  };
}

export async function lab({ headed = false, env = {} } = {}) {
  if (!existsSync(path.join(here, '../client/dist/index.html'))) throw new Error('Run "npm run build" first.');
  const { server, io } = createApp({ env, log: { error() {} } });
  server.listen(5099); await once(server, 'listening');
  const url = `http://localhost:${server.address().port}`;
  // A kept profile holds the speech model, so it is downloaded only once.
  const launch = (name) => chromium.launchPersistentContext(path.join(here, '.cache', name), { channel: 'chrome', headless: !headed, viewport: name === 'guest' ? { width: 390, height: 844 } : { width: 1360, height: 820 }, args: ['--autoplay-policy=no-user-gesture-required', '--disable-renderer-backgrounding', '--disable-background-timer-throttling', '--disable-backgrounding-occluded-windows'] });
  const contexts = [], errors = [];
  const person = async (name) => {
    const ctx = await launch(name); contexts.push(ctx);
    await ctx.addInitScript(fakeDevices);
    const watch = (p) => { p.on('pageerror', (e) => errors.push(`${name}: ${e.message}`)); p.on('console', (m) => m.type() === 'error' && errors.push(`${name}: ${m.text()}`)); };
    ctx.on('page', watch);
    const page = await ctx.newPage();
    page.say = (n) => page.evaluate((b) => window.speak(b), wav(n)).catch(() => {});
    page.state = (f, ...a) => page.evaluate(`(${f})(window.testCall.call.state, ${JSON.stringify(a)})`);
    return page;
  };
  return {
    url, errors, person,
    async call({ delay = 0 } = {}) {
      const host = await person('host'), guest = await person('guest');
      await host.goto(url); await host.getByRole('button', { name: 'Start call' }).click();
      await host.getByLabel('Your name').fill('Dr Asha'); await host.getByRole('button', { name: 'Start call' }).click();
      const link = await host.getByLabel('Call link').inputValue();
      await guest.addInitScript((d) => { window.gumDelay = d; }, delay);
      await guest.goto(link);
      await guest.getByLabel('Your name').fill('Ravi'); await guest.getByRole('button', { name: 'Join call' }).click();
      for (const p of [host, guest]) await p.waitForFunction(() => window.testCall.call?.state.phase === 'live', null, { timeout: 30_000 });
      return { host, guest, link };
    },
    ready: (host) => host.waitForFunction(() => ['ready', 'failed'].includes(window.testCall.call.state.speech.status), null, { timeout: 400_000 }),
    async close() { for (const c of contexts) await c.close().catch(() => {}); io.close(); server.close(); },
  };
}
