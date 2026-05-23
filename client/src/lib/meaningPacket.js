/**
 * meaningPacket.js — core data unit of AdaptCall.
 *
 * Every message is a "Meaning Packet": a typed, sequence-numbered,
 * idempotent unit that can be stored offline, retried, and deduplicated.
 *
 * Design decisions:
 *   - seq: global sequence counter ensures ordering after offline sync
 *   - i (id): random component prevents ID collision across sessions
 *   - ack: true means the sender expects an ACK, enabling retry logic
 *   - seenIds on receiver = idempotent delivery (safe to send duplicates)
 */

let seq = 0; // session-scoped sequence counter

export const nextSeq = () => ++seq;

/**
 * Build a Meaning Packet.
 *
 * @param {string} speaker  - sender's display name
 * @param {string} text     - message content
 * @param {string} mode     - current call mode (HD_VIDEO | LITE | AUDIO | TEXT | OFFLINE)
 * @param {string} intent   - detected intent (question | confirmation | statement | ...)
 * @returns {MeaningPacket}
 */
export const buildPacket = (speaker, text, mode = 'HD_VIDEO', intent = 'statement') => ({
  i:       `${nextSeq()}_${Date.now().toString(36)}`, // unique ID: seq + timestamp
  seq:     seq,                                        // monotonic sequence number
  s:       speaker.charAt(0).toUpperCase(),            // speaker initial (compact)
  speaker,
  t:       text,
  ts:      Math.floor(Date.now() / 1000),              // unix timestamp (seconds)
  mode,
  intent,
  ack:     true,        // receiver must ACK — enables retry
  status:  'pending',   // pending | delivered | synced | failed
  retries: 0,
});

/**
 * Build an ACK packet.
 * Sent immediately by receiver on every incoming message.
 *
 * @param {string} id   - packet ID being acknowledged
 * @param {number} seq  - sequence number being acknowledged
 */
export const buildAck = (id, seq) => ({
  type: 'ack',
  i:    id,
  seq,
  ts:   Math.floor(Date.now() / 1000),
});
