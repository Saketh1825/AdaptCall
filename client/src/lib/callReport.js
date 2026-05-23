/**
 * callReport.js — generates a post-call quality report.
 *
 * Produces measurable proof that the adaptation system worked.
 * This is what "evaluation" looks like in a real system.
 */

/**
 * Generate a structured quality report from call data.
 *
 * @param {Array}  messages    - all messages from the call
 * @param {Object} finalStats  - last RTCStats snapshot {rtt, packetLoss, quality}
 * @param {number} callStartMs - Date.now() when call started
 * @returns {CallReport}
 */
export function generateCallReport(messages, finalStats, callStartMs) {
  const durationMs = Date.now() - (callStartMs || Date.now());
  const durationSec = Math.round(durationMs / 1000);

  // ── Mode breakdown ─────────────────────────────────────────────────────────
  const modeCounts = {};
  for (const m of messages) {
    modeCounts[m.mode] = (modeCounts[m.mode] || 0) + 1;
  }

  // ── Message delivery stats ────────────────────────────────────────────────
  const total     = messages.filter(m => !m.incoming).length; // sent by us
  const delivered = messages.filter(m => !m.incoming && m.status === 'delivered').length;
  const synced    = messages.filter(m => !m.incoming && m.status === 'synced').length;
  const failed    = messages.filter(m => !m.incoming && m.status === 'failed').length;
  const retried   = messages.filter(m => !m.incoming && m.retries > 0).length;

  // ── Mode distribution (sorted by frequency) ───────────────────────────────
  const modeBreakdown = Object.entries(modeCounts)
    .map(([mode, count]) => ({
      mode,
      count,
      pct: total > 0 ? Math.round((count / messages.length) * 100) : 0,
    }))
    .sort((a, b) => b.count - a.count);

  // ── Quality summary ────────────────────────────────────────────────────────
  const deliveryRate = total > 0
    ? Math.round(((delivered + synced) / total) * 100)
    : 100;

  return {
    durationSec,
    totalMessages:   messages.length,
    sent:            total,
    received:        messages.filter(m => m.incoming).length,
    delivered,
    synced,
    failed,
    retried,
    deliveryRate,
    modeBreakdown,
    finalRtt:        finalStats?.rtt        ?? null,
    finalLoss:       finalStats?.packetLoss ?? null,
    finalQuality:    finalStats?.quality    ?? 'unknown',
    generatedAt:     new Date().toISOString(),
  };
}

/**
 * Format duration in seconds to human-readable string.
 */
export function formatDuration(sec) {
  if (sec < 60) return `${sec}s`;
  const m = Math.floor(sec / 60);
  const s = sec % 60;
  return `${m}m ${s}s`;
}
