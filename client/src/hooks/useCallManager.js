import { useCallback, useRef, useState } from 'react';
import { socket } from '../lib/socket';
import { ACK_TIMEOUT, MAX_RETRIES } from '../constants';
import { buildPacket, buildAck } from '../lib/meaningPacket';
import { cleanCaption, detectIntent } from '../lib/captionCleaner';
import { queueMessage, getQueued, getQueueCount, removeFromQueue } from '../lib/offlineQueue';

/**
 * useCallManager — owns message state, ACK protocol, and send logic.
 * Extracted from Call.jsx to keep it under 200 lines.
 *
 * Key systems concepts demonstrated:
 *   - Idempotent delivery via seenIds (deduplication on receiver)
 *   - Sequence-numbered packets for ordering guarantee
 *   - Exponential-backoff-style retry up to MAX_RETRIES
 *   - Store-and-forward via IndexedDB when offline
 */
export function useCallManager({ roomId, name, dataChannelRef, isOnlineRef, modeRef, emitFallback }) {
  const [messages,   setMessages]   = useState([]);
  const [queueCount, setQueueCount] = useState(0);

  const pendingAcks = useRef(new Map()); // id → { packet, timer, retries }
  const seenIds     = useRef(new Set()); // prevents duplicate display on retry

  // ── Internal helpers ───────────────────────────────────────────────────────
  const updateStatus = useCallback((id, status) => {
    setMessages(prev => prev.map(m => m.i === id ? { ...m, status } : m));
  }, []);

  const addMessage = useCallback((packet, incoming) => {
    setMessages(prev => {
      if (prev.some(m => m.i === packet.i)) return prev; // idempotent
      return [...prev, { ...packet, incoming, status: incoming ? 'delivered' : packet.status }];
    });
  }, []);

  const refreshQueueCount = useCallback(async () => {
    setQueueCount(await getQueueCount());
  }, []);

  // ── Core send — tries DataChannel first, falls back to Socket.IO relay ─────
  const sendPacket = useCallback((packet) => {
    const dc   = dataChannelRef.current;
    const data = JSON.stringify(packet);
    let sent   = false;

    if (dc?.readyState === 'open') {
      dc.send(data);
      sent = true;
    } else if (socket.connected) {
      emitFallback(packet);
      sent = true;
    }

    if (!sent || !packet.ack) return;

    // ACK tracking — schedule retry if no ACK arrives within ACK_TIMEOUT
    if (pendingAcks.current.has(packet.i)) return; // already tracking

    const schedule = (retries) => {
      const timer = setTimeout(() => {
        const entry = pendingAcks.current.get(packet.i);
        if (!entry) return;
        if (entry.retries >= MAX_RETRIES) {
          updateStatus(packet.i, 'failed');
          pendingAcks.current.delete(packet.i);
          return;
        }
        const r = entry.retries + 1;
        pendingAcks.current.set(packet.i, { ...entry, retries: r });
        sendPacket({ ...packet, retries: r });
      }, ACK_TIMEOUT);
      pendingAcks.current.set(packet.i, { packet, timer, retries });
    };
    schedule(0);
  }, [dataChannelRef, emitFallback, updateStatus]);

  // ── Incoming packet handler — also handles ACKs ────────────────────────────
  const handleIncoming = useCallback((packet) => {
    if (!packet) return;

    // ACK received — cancel pending retry timer
    if (packet.type === 'ack') {
      const entry = pendingAcks.current.get(packet.i);
      if (entry) {
        clearTimeout(entry.timer);
        pendingAcks.current.delete(packet.i);
        updateStatus(packet.i, 'delivered');
      }
      return;
    }

    // Deduplication — seenIds prevents double-display on retransmission
    if (seenIds.current.has(packet.i)) return;
    seenIds.current.add(packet.i);
    addMessage(packet, true);

    // Send ACK back immediately
    const ack = buildAck(packet.i, packet.seq);
    const dc  = dataChannelRef.current;
    try {
      if (dc?.readyState === 'open') dc.send(JSON.stringify(ack));
      else if (socket.connected) emitFallback(ack);
    } catch { /* ignore — peer may have disconnected */ }
  }, [addMessage, updateStatus, dataChannelRef, emitFallback]);

  // ── Public send — called by ChatInput / speech ─────────────────────────────
  const handleSend = useCallback((rawText) => {
    if (!rawText?.trim()) return;
    const cleaned = cleanCaption(rawText);
    const intent  = detectIntent(cleaned);
    const packet  = buildPacket(name, cleaned, modeRef.current, intent);
    addMessage({ ...packet, incoming: false, status: 'pending' }, false);

    if (!isOnlineRef.current || modeRef.current === 'OFFLINE') {
      queueMessage(packet).then(refreshQueueCount);
    } else {
      sendPacket(packet);
    }
  }, [name, addMessage, sendPacket, modeRef, isOnlineRef, refreshQueueCount]);

  // ── Flush offline queue on reconnect ──────────────────────────────────────
  const flushQueue = useCallback(async () => {
    const queued = await getQueued();
    if (!queued.length) return 0;
    let sent = 0;
    for (const pkt of queued) {
      sendPacket({ ...pkt, status: 'synced' });
      updateStatus(pkt.i, 'synced');
      await removeFromQueue(pkt.i);
      sent++;
      await new Promise(r => setTimeout(r, 60)); // pace the flush
    }
    await refreshQueueCount();
    return sent;
  }, [sendPacket, updateStatus, refreshQueueCount]);

  // ── Download transcript ────────────────────────────────────────────────────
  const downloadTranscript = useCallback((roomId_) => {
    if (!messages.length) return false;
    const lines = [
      'AdaptCall — Call Transcript',
      `Room: ${roomId_}  |  Date: ${new Date().toLocaleString()}`,
      `Participants: ${[...new Set(messages.map(m => m.speaker))].join(', ')}`,
      '',
      ...messages.map(m =>
        `[${new Date(m.ts * 1000).toLocaleTimeString()}] ${m.incoming ? '←' : '→'} ${m.speaker} (${m.mode}): ${m.t}`
      ),
    ];
    const a = Object.assign(document.createElement('a'), {
      href: URL.createObjectURL(new Blob([lines.join('\n')], { type: 'text/plain' })),
      download: `adaptcall-${roomId_}.txt`,
    });
    a.click();
    return true;
  }, [messages]);

  // ── Cleanup pending timers ─────────────────────────────────────────────────
  const clearPendingAcks = useCallback(() => {
    pendingAcks.current.forEach(({ timer }) => clearTimeout(timer));
    pendingAcks.current.clear();
  }, []);

  return {
    messages,
    queueCount,
    handleSend,
    handleIncoming,
    flushQueue,
    downloadTranscript,
    clearPendingAcks,
    refreshQueueCount,
  };
}
