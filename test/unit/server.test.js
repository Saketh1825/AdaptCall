import test from 'node:test';
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { io } from 'socket.io-client';
import { createApp } from '../../server/app.js';
import { Rooms } from '../../server/rooms.js';
import { createAi } from '../../server/ai.js';
import { iceServers } from '../../server/ice.js';

const open = [];
test.afterEach(() => { for (const f of open.splice(0)) f(); });

async function boot(opts = {}) {
  const { server, io: srv } = createApp({ env: {}, log: { error() {} }, ...opts });
  server.listen(0); await once(server, 'listening');
  const url = `http://localhost:${server.address().port}`, socks = [];
  const connect = async () => { const s = io(url, { transports: ['websocket'], forceNew: true }); socks.push(s); await once(s, 'connect'); return s; };
  const join = (s, m) => s.timeout(2000).emitWithAck('join', m);
  const room = async () => (await fetch(`${url}/api/rooms`, { method: 'POST' })).json();
  open.push(() => { socks.forEach((s) => s.close()); srv.close(); });
  return { url, connect, join, room };
}

test('garbage from a client never takes the server down', async () => {
  const a = await boot(), s = await a.connect();
  for (const junk of [undefined, null, 1, 'x', [], {}]) { s.emit('join', junk); s.emit('join', junk, () => {}); s.emit('signal', junk); s.emit('leave', junk); }
  await new Promise((r) => setTimeout(r, 150));
  assert.equal((await fetch(`${a.url}/api/health`)).status, 200);
});

test('a room holds two people, and a stranger cannot get in or signal', async () => {
  const a = await boot(), { room, hostKey } = await a.room();
  const [h, g, x] = [await a.connect(), await a.connect(), await a.connect()];
  assert.equal((await a.join(h, { room, hostKey, secret: 'h', name: 'Dr' })).role, 'host');
  assert.equal((await a.join(x, { room, hostKey: 'wrong', secret: 'x', name: 'X' })).error, 'bad-key');
  assert.equal((await a.join(g, { room, secret: 'g', name: 'P' })).role, 'guest');
  assert.equal((await a.join(x, { room, secret: 'x', name: 'X' })).error, 'full');
  let leaked = 0; h.on('signal', () => leaked++);
  x.emit('signal', { sdp: 1 }); g.emit('signal', { sdp: 2 });
  await once(h, 'signal'); await new Promise((r) => setTimeout(r, 100));
  assert.equal(leaked, 1);
});

test('someone who drops can come back to the same seat', async () => {
  const a = await boot(), { room, hostKey } = await a.room();
  const h = await a.connect(), g = await a.connect();
  await a.join(h, { room, hostKey, secret: 'h', name: 'Dr' });
  const arrived = once(h, 'peer'); await a.join(g, { room, secret: 'g', name: 'P' }); await arrived;
  const gone = once(h, 'peer'); g.close();
  assert.equal((await gone)[0].online, false);
  const back = once(h, 'peer'), g2 = await a.connect();
  assert.equal((await a.join(g2, { room, secret: 'g', name: 'P' })).role, 'guest');
  assert.equal((await back)[0].online, true);
});

test('seats are held, then released; rooms expire', () => {
  let t = 0; const r = new Rooms({ now: () => t }), { room } = r.create();
  r.join({ room, secret: 'a', name: 'A', socketId: '1' }); r.drop(room, '1');
  assert.equal(r.join({ room, secret: 'b', name: 'B', socketId: '2' }).error, 'full');
  t = 3 * 60_000; assert.equal(r.join({ room, secret: 'b', name: 'B', socketId: '2' }).role, 'guest');
  r.drop(room, '2'); t += 2 * 3600_000; assert.equal(r.exists(room), false);
});

test('AI routes need the host key and report being off', async () => {
  const off = await boot(), ok = await boot({ ai: { enabled: true, points: async () => [], check: async () => ({ verdict: 'match', reason: '' }) } });
  const post = (u, b) => fetch(`${u}/api/ai/points`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(b) });
  assert.equal((await post(off.url, {})).status, 503);
  assert.equal((await post(ok.url, { text: 'hi' })).status, 403);
  const r = await ok.room();
  assert.equal((await post(ok.url, { ...r, text: 'hi' })).status, 200);
  assert.equal((await post(ok.url, { ...r, text: 'x'.repeat(5000) })).status, 400);
});

test('Claude output that quotes words nobody said is dropped', async () => {
  const reply = { points: [{ kind: 'medicine', quote: 'half a tablet', amount: 0.5 }, { kind: 'medicine', quote: 'two tablets', amount: 2 }] };
  let sent; const ai = createAi({}, { beta: { messages: { create: async (q) => { sent = q; return { stop_reason: 'end_turn', content: [{ type: 'text', text: JSON.stringify(reply) }] }; } } } });
  const points = await ai.points('Take half a tablet, please.');
  assert.deepEqual(points.map((p) => p.amount), [0.5]);
  assert.equal(sent.output_config.format.type, 'json_schema');
  assert.equal(createAi({ ANTHROPIC_API_KEY: 'sk-ant-your-key-here' }).enabled, false);
});

test('TURN credentials are signed and expire', () => {
  assert.equal(iceServers({}).length, 1);
  const [, turn] = iceServers({ TURN_URLS: 'turn:x:3478', TURN_SECRET: 's' }, 0);
  assert.equal(turn.username, '43200:oriel'); assert.ok(turn.credential.length > 20);
});
