import http from 'node:http';
import path from 'node:path';
import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import express from 'express';
import { Server } from 'socket.io';
import { Rooms } from './rooms.js';
import { limiter } from './limit.js';
import { iceServers } from './ice.js';
import { createAi } from './ai.js';

const DIST = path.join(path.dirname(fileURLToPath(import.meta.url)), '../client/dist');
const str = (v, max) => (typeof v === 'string' && v.length > 0 && v.length <= max ? v : null);

const CSP = [
  "default-src 'self'",
  "script-src 'self' 'wasm-unsafe-eval' blob:",
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob:",
  "media-src 'self' blob:",
  "worker-src 'self' blob:",
  // The speech model is downloaded once from Hugging Face, then cached on the device.
  "connect-src 'self' blob: ws: wss: https://huggingface.co https://*.huggingface.co https://*.hf.co",
  "object-src 'none'", "base-uri 'self'", "frame-ancestors 'none'",
].join('; ');

export function createApp({ env = process.env, rooms = new Rooms(), ai = createAi(env), log = console } = {}) {
  const app = express();
  app.disable('x-powered-by');
  if (env.TRUST_PROXY) app.set('trust proxy', Number(env.TRUST_PROXY) || 1);

  app.use((req, res, next) => {
    res.set({
      'Content-Security-Policy': CSP,
      'Cross-Origin-Opener-Policy': 'same-origin',     // these two unlock multi-threaded
      'Cross-Origin-Embedder-Policy': 'require-corp',  // speech recognition in the browser
      'X-Content-Type-Options': 'nosniff',
      'Referrer-Policy': 'no-referrer',                // room links are secrets
      'Permissions-Policy': 'camera=(self), microphone=(self), geolocation=()',
    });
    next();
  });
  app.use(express.json({ limit: '16kb' }));

  const canCreate = limiter(20, 60_000), canAsk = limiter(60, 60_000), canRead = limiter(240, 60_000);
  app.use('/api', (req, res, next) => (canRead(req.ip) ? next() : res.status(429).json({ error: 'slow-down' })));

  app.get('/api/health', (_, res) => res.json({ ok: true, rooms: rooms.size, ai: ai.enabled }));
  app.post('/api/rooms', (req, res) => {
    if (!canCreate(req.ip)) return res.status(429).json({ error: 'slow-down' });
    const room = rooms.create();
    return room ? res.status(201).json(room) : res.status(503).json({ error: 'busy' });
  });
  app.get('/api/config', (req, res) => {
    // TURN relays cost money: only hand out credentials for a real room.
    if (!rooms.exists(String(req.query.room))) return res.status(404).json({ error: 'not-found' });
    res.set('Cache-Control', 'no-store').json({ iceServers: iceServers(env), ai: ai.enabled });
  });

  const aiRoute = (run) => async (req, res) => {
    const { room, hostKey } = req.body ?? {};
    if (!ai.enabled) return res.status(503).json({ error: 'ai-off' });
    if (!rooms.isHost(room, hostKey)) return res.status(403).json({ error: 'forbidden' });
    if (!canAsk(room)) return res.status(429).json({ error: 'slow-down' });
    try {
      const out = await run(req.body);
      return out ? res.json(out) : res.status(400).json({ error: 'bad-input' });
    } catch (e) {
      log.error('ai:', e.message);
      return res.status(502).json({ error: 'ai-failed' });
    }
  };
  app.post('/api/ai/points', aiRoute(async (b) => str(b.text, 2000) && { points: await ai.points(b.text) }));
  app.post('/api/ai/check', aiRoute(async (b) => str(b.instruction, 600) && str(b.answer, 1000) && ai.check(b.instruction, b.answer)));
  app.use('/api', (_, res) => res.status(404).json({ error: 'not-found' }));

  if (existsSync(DIST)) {
    app.use(express.static(DIST, {
      index: false,
      setHeaders: (res, file) => res.set('Cache-Control', /[\\/]assets[\\/]/.test(file) ? 'public, max-age=31536000, immutable' : 'no-cache'),
    }));
    app.get(/^(?!\/assets\/)[^.]*$/, (_, res) => res.set('Cache-Control', 'no-cache').sendFile(path.join(DIST, 'index.html')));
  }
  // eslint-disable-next-line no-unused-vars
  app.use((err, req, res, next) => res.status(err.status || 500).json({ error: err.status ? 'bad-request' : 'server-error' }));

  const server = http.createServer(app);
  const io = new Server(server, { maxHttpBufferSize: 128 * 1024, pingInterval: 5000, pingTimeout: 6000, serveClient: false });

  io.on('connection', (socket) => {
    let room = null;
    const canSignal = limiter(300, 10_000);
    const tell = (event, data) => { const to = rooms.peerOf(room, socket.id); if (to) io.to(to).emit(event, data); };

    // The server only introduces two people. Speech, text and key points go directly between them.
    socket.on('join', (msg, ack) => {
      if (typeof ack !== 'function') return;
      const m = msg && typeof msg === 'object' ? msg : {};
      const id = str(m.room, 40), secret = str(m.secret, 80), name = str(m.name, 60);
      if (!id || !secret || !name || room) return ack({ error: 'bad-request' });
      const out = rooms.join({ room: id, hostKey: str(m.hostKey, 80), secret, name, socketId: socket.id });
      if (out.error) return ack(out);
      room = id;
      if (out.replaced) io.to(out.replaced).emit('replaced');
      ack({ role: out.role, peer: out.peer });
      tell('peer', { name, online: true });
    });
    socket.on('signal', (data) => {
      if (room && data && typeof data === 'object' && canSignal('s')) tell('signal', data);
    });
    socket.on('leave', () => { if (room) { tell('left', {}); rooms.drop(room, socket.id); room = null; } });
    socket.on('disconnect', () => { if (room) { tell('peer', { online: false }); rooms.drop(room, socket.id); } });
  });

  return { server, io, rooms };
}
