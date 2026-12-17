// Real calls between two Chrome browsers: real WebRTC, real speech recognition, real cuts.
// Usage: npm run build && npm run test:calls [name filter]
import assert from 'node:assert/strict';
import { mkdirSync } from 'node:fs';
import path from 'node:path';
import { lab, sleep } from './harness.js';

const shots = path.join(import.meta.dirname, '.cache/shots');
mkdirSync(shots, { recursive: true });
const shot = (page, name) => page.screenshot({ path: path.join(shots, `${name}.png`) });
const until = async (page, fn, ms = 30_000) => {
  for (const end = Date.now() + ms; Date.now() < end; await sleep(60)) if (await page.state(fn)) return;
  throw new Error(`never happened: ${fn}\n${JSON.stringify(await page.state('s => ({ phase: s.phase, captions: s.captions.map((c) => c.text), points: s.points.map(({ words, ...p }) => p), my: s.myGaps, their: s.theirGaps })'))}`);
};
const point = 's => s.points[0]';

const tests = {
  async 'an instruction is heard, approved, checked, corrected and saved'(l) {
    const { host, guest } = await l.call();
    await l.ready(host); await sleep(1000);
    await host.say('hello'); await host.say('dose');
    await until(host, 's => s.points.length === 1');
    const p = await host.state(point);
    assert.equal(p.slots.amount, 0.5, JSON.stringify(await host.state('s => s.captions.map((c) => c.text)'))); assert.equal(p.slots.times, 2); assert.equal(p.slots.medicine, 'paracetamol', JSON.stringify(await host.state('s => [s.captions.map((c) => c.text), s.points.map((p) => [p.quote, p.slots.flags])]'))); assert.equal(p.heard, 'yes');
    assert.equal(await guest.state('s => s.points.length'), 0, 'nothing is shared before approval');
    await shot(host, '1-host-found');

    await host.getByRole('button', { name: 'Correct, share it' }).click();
    await guest.getByText('½ tablet each time').waitFor();
    await until(guest, 's => !!s.points[0].voice');

    const ask = async (line) => {
      await host.getByRole('button', { name: /Check they understood|Ask again/ }).click();
      await guest.getByRole('button', { name: 'Speak your answer' }).click();
      await sleep(300); await guest.say(line); await sleep(300);
      await guest.getByRole('button', { name: 'Done speaking' }).click();
      await until(host, "s => s.points[0].answer && !['reading'].includes(s.points[0].answer.verdict)");
      return (await host.state(point)).answer;
    };
    await host.getByRole('button', { name: 'Check they understood' }).waitFor();
    const wrong = await ask('wrong');
    await shot(host, '2-host-mismatch');
    assert.equal(wrong.verdict, 'mismatch', wrong.text); assert.match(wrong.notes[0], /You said ½, they said 1/);
    await host.getByRole('button', { name: 'Explain again' }).click();
    const right = await ask('right');
    assert.equal(right.verdict, 'match', right.text);
    await host.getByRole('button', { name: 'They understood' }).click();
    await until(guest, "s => s.points[0].understood === 'yes'");
    await shot(guest, '3-guest');

    await host.getByRole('button', { name: 'End call' }).click();
    await guest.getByRole('heading', { name: 'Call ended' }).waitFor();
    await guest.getByRole('link', { name: 'Open saved card' }).click();
    await guest.waitForFunction(() => navigator.serviceWorker.controller); await sleep(1500);
    await guest.context().setOffline(true);
    await guest.reload();
    await guest.getByText('½ tablet each time').waitFor({ timeout: 8000 });
    await guest.getByRole('button', { name: 'Hear it' }).waitFor();
    await shot(guest, '4-card-offline');
    await guest.context().setOffline(false);
  },

  async 'words lost in a dropout are noticed, played back, and shown to the speaker'(l) {
    const { host, guest } = await l.call();
    await l.ready(host); await sleep(2500);
    const done = host.say('dose');
    await host.evaluate(() => window.testCall.call.dropVoice(2500));
    await until(guest, 's => s.missing', 8000); await shot(guest, '5-guest-missing');
    await done;
    await until(guest, 's => s.catchup', 12_000); await shot(guest, '6-guest-catchup');
    await until(host, "s => s.points[0]?.heard === 'recovered'");
    const p = await host.state(point);
    assert.match(p.lostWords, /half a tablet/i);
    await until(guest, 's => !s.catchup', 15_000);
    assert.equal(await guest.evaluate(() => window.testCall.call.speaker.muted), false, 'live sound is back');
    await shot(host, '7-host-recovered');
  },

  async 'cut after cut, every one is noticed and played back'(l) {
    const { host, guest } = await l.call();
    await l.ready(host); await sleep(2000);
    for (let i = 1; i <= 4; i++) {
      const said = host.say('insulin'); await sleep(700);
      await host.evaluate(() => window.testCall.call.dropVoice(1500)); await said;
      await until(guest, `s => s.myGaps.filter((g) => g.state === 'heard').length >= ${i} && !s.catchup`, 15_000);
      await sleep(1500);
    }
  },

  async 'a full disconnect heals itself and nothing said meanwhile is lost'(l) {
    const { host, guest } = await l.call();
    await l.ready(host); await sleep(2000);
    await guest.evaluate(() => window.testCall.call.dropConnection(8000));
    await sleep(700); await host.say('dose');
    await until(host, "s => s.phase === 'live'", 25_000); await until(guest, "s => s.phase === 'live'", 25_000);
    await until(guest, 's => s.captions.length === 1');
    await until(host, "s => s.points[0]?.heard === 'recovered'", 25_000);
    const g = await guest.state('s => s.myGaps.map(({ from, to, state }) => ({ ms: to - from, state }))');
    assert.ok(g.some((x) => x.ms > 7000 && x.state === 'heard'), JSON.stringify(g));
  },

  async 'reloading the page brings everything back, for either person'(l) {
    const { host, guest } = await l.call();
    await l.ready(host);
    await host.getByLabel('Add a point by typing').fill('Take one tablet at night for 3 days'); await host.keyboard.press('Enter');
    await host.getByRole('button', { name: 'Correct, share it' }).click();
    await guest.getByText('1 tablet each time').waitFor();
    for (const [page, button] of [[guest, 'Join call'], [host, 'Start call']]) {
      await page.reload();
      await page.getByRole('button', { name: button }).click();
      for (const p of [host, guest]) await p.waitForFunction(() => window.testCall.call?.state.phase === 'live', null, { timeout: 25_000 });
      await page.getByText('1 tablet each time').waitFor();
    }
    for (const p of [host, guest]) await p.getByRole('tab', { name: 'Transcript' }).click();
    await host.getByLabel('Type a message').fill('Can you see this?'); await host.keyboard.press('Enter');
    await guest.locator('.lines').getByText('Can you see this?').waitFor();
  },

  async 'someone slow to allow their camera is still seen and heard'(l) {
    const { host, guest } = await l.call({ delay: 4000 });
    await host.waitForFunction(() => document.querySelector('video.remote')?.videoWidth > 0, null, { timeout: 15_000 });
    await guest.waitForFunction(() => document.querySelector('video.remote')?.videoWidth > 0, null, { timeout: 15_000 });
    await sleep(1000);
    assert.ok(await host.evaluate(() => window.testCall.call.last.total > 0));
  },

  async 'a third person is turned away and the call is not disturbed'(l) {
    const { host, guest, link } = await l.call();
    const other = await host.context().newPage();
    await other.goto(link); await other.getByLabel('Your name').fill('Stranger'); await other.getByRole('button', { name: 'Join call' }).click();
    await other.getByText('Someone else is already in this call').waitFor();
    for (const p of [host, guest]) assert.equal(await p.state('s => s.phase'), 'live');
  },

  async 'muted means nothing is heard, written or kept'(l) {
    const { host } = await l.call();
    await l.ready(host); await sleep(800);
    await host.getByRole('button', { name: 'Mute' }).click(); await host.say('dose'); await sleep(4000);
    assert.equal(await host.state('s => s.captions.length'), 0);
    assert.equal(await host.evaluate(() => window.testCall.call.ring.slice(performance.timeOrigin + performance.now() - 6000, Infinity).some((v) => v)), false);
  },
};

let failed = 0;
for (const [name, run] of Object.entries(tests)) {
  if (process.argv[2] && !name.includes(process.argv[2])) continue;
  const l = await lab(), t = Date.now();
  try {
    await run(l);
    assert.deepEqual(l.errors.filter((e) => !/ERR_INTERNET_DISCONNECTED|WebSocket connection/.test(e)), []);
    console.log(`ok      ${name} (${((Date.now() - t) / 1000).toFixed(0)}s)`);
  } catch (e) { failed++; console.log(`FAILED  ${name}\n        ${String(e.message).split('\n').slice(0, 12).join('\n        ')}\n        ${l.errors.slice(0, 5).join('\n        ')}`); }
  await l.close();
}
console.log(failed ? `\n${failed} failed` : '\nAll passed');
process.exit(failed ? 1 : 0);
