import { useCallback, useEffect, useRef, useState } from 'react';
import { MODE_ORDER } from '../constants';

const POLL_INTERVAL  = 2500;   // poll every 2.5s
const UPGRADE_HOLD   = 8000;   // 8s of good conditions before upgrading

// Thresholds tuned for 3G (not just Slow 3G)
const POOR_RTT       = 250;    // ms  — 3G often hits 150-300ms
const POOR_LOSS      = 3;      // %   — anything above 3% is poor
const GOOD_RTT       = 150;    // ms  — below this = good
const GOOD_LOSS      = 1;      // %   — below this = good

export function useNetworkMonitor(pc, currentMode) {
  const [stats, setStats] = useState({
    rtt: null, packetLoss: null, jitter: null,
    bytesSent: null, bytesReceived: null, quality: 'good',
  });
  const [suggestedMode, setSuggestedMode] = useState(null);

  const goodSinceRef    = useRef(null);
  const currentModeRef  = useRef(currentMode);
  const intervalRef     = useRef(null);

  useEffect(() => { currentModeRef.current = currentMode; }, [currentMode]);

  const poll = useCallback(async () => {
    if (!pc || pc.connectionState === 'closed') return;
    try {
      const report = await pc.getStats();
      let rtt = null, packetLoss = null, jitter = null;
      let bytesSent = null, bytesReceived = null;

      report.forEach(stat => {
        // RTT + bytes from active candidate pair
        if (stat.type === 'candidate-pair' && stat.state === 'succeeded') {
          if (stat.currentRoundTripTime != null)
            rtt = Math.round(stat.currentRoundTripTime * 1000);
          if (stat.bytesSent != null)     bytesSent     = stat.bytesSent;
          if (stat.bytesReceived != null) bytesReceived = stat.bytesReceived;
        }
        // Packet loss + jitter from inbound video stream
        if (stat.type === 'inbound-rtp') {
          if (stat.packetsLost != null && stat.packetsReceived != null) {
            const total = stat.packetsLost + stat.packetsReceived;
            if (total > 0) packetLoss = Math.round((stat.packetsLost / total) * 100);
          }
          if (stat.jitter != null) jitter = Math.round(stat.jitter * 1000);
        }
      });

      // Classify quality using 3G-appropriate thresholds
      let quality = 'good';
      const rttPoor  = rtt  != null && rtt  > POOR_RTT;
      const lossPoor = packetLoss != null && packetLoss > POOR_LOSS;
      const rttGood  = rtt  == null || rtt  < GOOD_RTT;
      const lossGood = packetLoss == null || packetLoss < GOOD_LOSS;

      if (rttPoor || lossPoor) quality = 'poor';
      else if (!rttGood || !lossGood) quality = 'fair';

      setStats({ rtt, packetLoss, jitter, bytesSent, bytesReceived, quality });

      // Mode suggestion logic
      const mode    = currentModeRef.current;
      const modeIdx = MODE_ORDER.indexOf(mode);

      if (quality === 'poor' && modeIdx < MODE_ORDER.length - 2) {
        // Suggest going one rung down (not to OFFLINE automatically)
        setSuggestedMode(MODE_ORDER[modeIdx + 1]);
        goodSinceRef.current = null;
      } else if (quality === 'good') {
        if (!goodSinceRef.current) goodSinceRef.current = Date.now();
        const held = Date.now() - goodSinceRef.current;
        if (held > UPGRADE_HOLD && modeIdx > 0) {
          // Suggest going one rung up
          setSuggestedMode(MODE_ORDER[modeIdx - 1]);
        } else {
          setSuggestedMode(null);
        }
      } else {
        // Fair — no suggestion, reset good timer
        setSuggestedMode(null);
        goodSinceRef.current = null;
      }
    } catch {
      // pc not ready yet — ignore
    }
  }, [pc]);

  useEffect(() => {
    if (!pc) return;
    intervalRef.current = setInterval(poll, POLL_INTERVAL);
    return () => clearInterval(intervalRef.current);
  }, [pc, poll]);

  return { stats, suggestedMode };
}