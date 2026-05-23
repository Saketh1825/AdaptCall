require('dotenv').config();
const express = require('express');
const http    = require('http');
const cors    = require('cors');
const { Server } = require('socket.io');

const app = express();
app.use(cors());
app.use(express.json({ limit: '50kb' }));

// ── Stats tracking ──────────────────────────────────────────────────────────
const stats = {
  totalConnections: 0,
  totalRooms: 0,
  messagesRelayed: 0,
  aiRequests: 0,
  startedAt: Date.now(),
};

// ── Simple in-memory rate limiter ────────────────────────────────────────────
const rateLimitMap = new Map();
function rateLimit(windowMs = 60000, max = 10) {
  return (req, res, next) => {
    const ip  = req.ip || req.connection.remoteAddress || 'unknown';
    const now = Date.now();
    const entry = rateLimitMap.get(ip) || { count: 0, resetAt: now + windowMs };
    if (now > entry.resetAt) { entry.count = 0; entry.resetAt = now + windowMs; }
    entry.count++;
    rateLimitMap.set(ip, entry);
    if (entry.count > max) {
      return res.status(429).json({ error: 'Rate limit exceeded. Please wait a minute.' });
    }
    next();
  };
}

// ── Input validation ─────────────────────────────────────────────────────────
function validateMessages(messages) {
  if (!Array.isArray(messages) || messages.length === 0) return false;
  if (messages.length > 500) return false;
  return messages.every(m =>
    typeof m === 'object' && typeof m.t === 'string' && typeof m.speaker === 'string'
  );
}

// ── HTTP Routes ───────────────────────────────────────────────────────────────
app.get('/', (_, res) => {
  res.send(`
    <html><body style="font-family:sans-serif;padding:40px;background:#0f172a;color:#94a3b8">
      <h1 style="color:#38bdf8">AdaptCall Signaling Server ✅</h1>
      <p>Status: Running | Active Rooms: ${rooms.size}</p>
      <p>Uptime: ${Math.round((Date.now() - stats.startedAt) / 1000)}s</p>
    </body></html>
  `);
});

app.get('/api/health', (_, res) => {
  res.json({
    status: 'ok',
    uptime: Math.round((Date.now() - stats.startedAt) / 1000),
    activeRooms: rooms.size,
    totalConnections: stats.totalConnections,
    messagesRelayed: stats.messagesRelayed,
    aiRequests: stats.aiRequests,
  });
});

// ── AI Proxy: Post-call summary ───────────────────────────────────────────────
app.post('/api/ai/summary', rateLimit(60000, 10), async (req, res) => {
  const { messages } = req.body;
  if (!validateMessages(messages)) {
    return res.status(400).json({ error: 'Invalid messages array.' });
  }
  const apiKey = process.env.ANTHROPIC_API_KEY;
  if (!apiKey) {
    return res.status(503).json({ error: 'AI features not configured on this server.' });
  }
  try {
    stats.aiRequests++;
    const transcript = messages
      .map(m => `${m.speaker}: ${m.t}`)
      .join('\n');

    const response = await fetch('https://api.anthropic.com/v1/messages', {
      method: 'POST',
      headers: {
        'x-api-key': apiKey,
        'anthropic-version': '2023-06-01',
        'content-type': 'application/json',
      },
      body: JSON.stringify({
        model: 'claude-haiku-4-5-20251001',
        max_tokens: 400,
        messages: [{
          role: 'user',
          content: `You are summarizing a call transcript. Be concise and factual.\n\nTranscript:\n${transcript}\n\nProvide a 2-3 sentence summary of what was discussed and decided. Do not add anything not in the transcript.`,
        }],
      }),
    });

    if (!response.ok) {
      const err = await response.text();
      console.error('Anthropic API error:', err);
      return res.status(502).json({ error: 'AI service returned an error.' });
    }
    const data = await response.json();
    const summary = data.content?.[0]?.text || '';
    res.json({ summary });
  } catch (err) {
    console.error('AI summary error:', err.message);
    res.status(500).json({ error: 'Failed to generate summary.' });
  }
});

// ── AI Proxy: Action item extraction ─────────────────────────────────────────
app.post('/api/ai/suggest', rateLimit(60000, 10), async (req, res) => {
  const { messages } = req.body;
  if (!validateMessages(messages)) {
    return res.status(400).json({ error: 'Invalid messages array.' });
  }
  const apiKey = process.env.ANTHROPIC_API_KEY;
  if (!apiKey) {
    return res.status(503).json({ error: 'AI features not configured on this server.' });
  }
  try {
    stats.aiRequests++;
    const transcript = messages
      .map(m => `${m.speaker}: ${m.t}`)
      .join('\n');

    const response = await fetch('https://api.anthropic.com/v1/messages', {
      method: 'POST',
      headers: {
        'x-api-key': apiKey,
        'anthropic-version': '2023-06-01',
        'content-type': 'application/json',
      },
      body: JSON.stringify({
        model: 'claude-haiku-4-5-20251001',
        max_tokens: 300,
        messages: [{
          role: 'user',
          content: `Extract action items from this call transcript. Format as a bullet list with owner and task. Only include clear commitments.\n\nTranscript:\n${transcript}\n\nAction Items:`,
        }],
      }),
    });

    if (!response.ok) {
      return res.status(502).json({ error: 'AI service returned an error.' });
    }
    const data = await response.json();
    const suggestions = data.content?.[0]?.text || '';
    res.json({ suggestions });
  } catch (err) {
    console.error('AI suggest error:', err.message);
    res.status(500).json({ error: 'Failed to extract action items.' });
  }
});

// ── AI Proxy: Clean/normalize transcript text ─────────────────────────────────
app.post('/api/ai/clean', rateLimit(60000, 10), async (req, res) => {
  const { text } = req.body;
  if (!text || typeof text !== 'string' || text.length > 5000) {
    return res.status(400).json({ error: 'Invalid text input.' });
  }
  const apiKey = process.env.ANTHROPIC_API_KEY;
  if (!apiKey) {
    return res.status(503).json({ error: 'AI features not configured on this server.' });
  }
  try {
    stats.aiRequests++;
    const response = await fetch('https://api.anthropic.com/v1/messages', {
      method: 'POST',
      headers: {
        'x-api-key': apiKey,
        'anthropic-version': '2023-06-01',
        'content-type': 'application/json',
      },
      body: JSON.stringify({
        model: 'claude-haiku-4-5-20251001',
        max_tokens: 200,
        messages: [{
          role: 'user',
          content: `Fix grammar and punctuation in this speech transcript. Keep the meaning exactly the same. Return only the corrected text, nothing else.\n\nText: ${text}`,
        }],
      }),
    });
    if (!response.ok) return res.status(502).json({ error: 'AI service returned an error.' });
    const data = await response.json();
    res.json({ cleaned: data.content?.[0]?.text || text });
  } catch (err) {
    console.error('AI clean error:', err.message);
    res.status(500).json({ error: 'Failed to clean text.' });
  }
});

// ── Socket.IO Setup ───────────────────────────────────────────────────────────
const server = http.createServer(app);
const io = new Server(server, {
  cors: { origin: '*', methods: ['GET', 'POST'] },
  pingTimeout: 60000,
  pingInterval: 25000,
});

// Room store: { roomId: [{ socketId, name, joinedAt }] }
const rooms = new Map();

io.on('connection', (socket) => {
  stats.totalConnections++;
  console.log(`🔌 Connected: ${socket.id}`);

  socket.on('join-room', ({ roomId, name }) => {
    if (!roomId || !name || typeof roomId !== 'string' || typeof name !== 'string') return;
    if (roomId.length > 50 || name.length > 50) return; // input validation
    socket.join(roomId);
    if (!rooms.has(roomId)) { rooms.set(roomId, []); stats.totalRooms++; }
    const peers = rooms.get(roomId);

    socket.to(roomId).emit('peer-joined', { socketId: socket.id, name });
    socket.emit('room-peers', peers);

    peers.push({ socketId: socket.id, name, joinedAt: Date.now() });
    console.log(`👥 "${name}" joined room "${roomId}" (${peers.length} in room)`);
  });

  // ── WebRTC Signaling ────────────────────────────────────────────────────────
  socket.on('offer', ({ to, offer, from }) => {
    if (!to || !offer) return;
    io.to(to).emit('offer', { from: from || socket.id, offer });
  });

  socket.on('answer', ({ to, answer, from }) => {
    if (!to || !answer) return;
    io.to(to).emit('answer', { from: from || socket.id, answer });
  });

  socket.on('ice-candidate', ({ to, candidate, from }) => {
    if (!to) return;
    io.to(to).emit('ice-candidate', { from: from || socket.id, candidate });
  });

  // ── Fallback relay when DataChannel unavailable ──────────────────────────
  socket.on('fallback-message', ({ roomId, packet }) => {
    if (!roomId || !packet) return;
    stats.messagesRelayed++;
    socket.to(roomId).emit('fallback-message', packet);
  });

  // ── Disconnect cleanup ────────────────────────────────────────────────────
  socket.on('disconnect', () => {
    rooms.forEach((peers, roomId) => {
      const idx = peers.findIndex(p => p.socketId === socket.id);
      if (idx === -1) return;
      const [departed] = peers.splice(idx, 1);
      console.log(`❌ "${departed?.name || socket.id}" left room "${roomId}"`);
      if (peers.length === 0) {
        rooms.delete(roomId);
        console.log(`🗑  Room "${roomId}" deleted (empty)`);
      } else {
        socket.to(roomId).emit('peer-left', { socketId: socket.id, name: departed?.name });
      }
    });
    console.log(`🔌 Disconnected: ${socket.id}`);
  });
});

const PORT = process.env.PORT || 5000;
server.listen(PORT, () => {
  console.log(`\n🚀 AdaptCall Signaling Server`);
  console.log(`   http://localhost:${PORT}`);
  console.log(`   AI: ${process.env.ANTHROPIC_API_KEY ? '✅ Enabled' : '⚠️  No API key (set ANTHROPIC_API_KEY)'}`);
  console.log(`   Ready for connections...\n`);
});
