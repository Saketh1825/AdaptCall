import { useCallback, useRef } from 'react';
import { socket } from '../lib/socket';
import { STUN_SERVERS } from '../constants';

/**
 * useWebRTC — owns the RTCPeerConnection lifecycle.
 * Handles: ICE negotiation, media tracks, DataChannel setup.
 * Returns builders so Call.jsx can wire them up without knowing internals.
 */
export function useWebRTC({ onTrack, onDataChannel, onIceStateChange }) {
  const pcRef          = useRef(null);
  const peerSocketRef  = useRef(null);

  // ── Apply video/audio bitrate via sender parameters ────────────────────────
  const applyBitrate = useCallback(async (videoKbps, audioKbps) => {
    const pc = pcRef.current;
    if (!pc) return;
    for (const sender of pc.getSenders()) {
      if (!sender.track) continue;
      try {
        const params = sender.getParameters();
        if (!params.encodings?.length) params.encodings = [{}];
        if (sender.track.kind === 'video' && videoKbps != null)
          params.encodings[0].maxBitrate = videoKbps * 1000;
        if (sender.track.kind === 'audio' && audioKbps != null)
          params.encodings[0].maxBitrate = audioKbps * 1000;
        await sender.setParameters(params);
      } catch (err) {
        console.warn('setParameters skipped:', err.message);
      }
    }
  }, []);

  // ── Build a fresh RTCPeerConnection ────────────────────────────────────────
  const buildPC = useCallback((setupDataChannel) => {
    const pc = new RTCPeerConnection({ iceServers: STUN_SERVERS, iceCandidatePoolSize: 10 });

    pc.onicecandidate = ({ candidate }) => {
      if (candidate && peerSocketRef.current)
        socket.emit('ice-candidate', { to: peerSocketRef.current, candidate, from: socket.id });
    };

    pc.oniceconnectionstatechange = () => {
      onIceStateChange?.(pc.iceConnectionState);
    };

    pc.ontrack = ({ streams }) => {
      if (streams?.[0]) onTrack?.(streams[0]);
    };

    pc.ondatachannel = (e) => {
      onDataChannel?.(e.channel);
    };

    pcRef.current = pc;
    return pc;
  }, [onTrack, onDataChannel, onIceStateChange]);

  // ── Caller: create offer ───────────────────────────────────────────────────
  const createOffer = useCallback(async (localStream, setupDataChannel) => {
    const pc = buildPC(setupDataChannel);
    localStream?.getTracks().forEach(t => pc.addTrack(t, localStream));

    const dc = pc.createDataChannel('meaning', { ordered: true });
    setupDataChannel(dc);

    const offer = await pc.createOffer({ offerToReceiveAudio: true, offerToReceiveVideo: true });
    await pc.setLocalDescription(offer);
    socket.emit('offer', { to: peerSocketRef.current, offer, from: socket.id });
    return pc;
  }, [buildPC]);

  // ── Callee: handle incoming offer ─────────────────────────────────────────
  const handleOffer = useCallback(async (offer, localStream, setupDataChannel) => {
    const pc = pcRef.current || buildPC(setupDataChannel);
    localStream?.getTracks().forEach(t => {
      if (!pc.getSenders().find(s => s.track === t)) pc.addTrack(t, localStream);
    });
    try {
      await pc.setRemoteDescription(new RTCSessionDescription(offer));
      const answer = await pc.createAnswer();
      await pc.setLocalDescription(answer);
      socket.emit('answer', { to: peerSocketRef.current, answer, from: socket.id });
    } catch (e) { console.error('Offer handling error:', e); }
  }, [buildPC]);

  // ── Handle incoming answer ─────────────────────────────────────────────────
  const handleAnswer = useCallback(async (answer) => {
    try {
      if (pcRef.current) await pcRef.current.setRemoteDescription(new RTCSessionDescription(answer));
    } catch (e) { console.error('Answer error:', e); }
  }, []);

  // ── Handle ICE candidate ───────────────────────────────────────────────────
  const handleIceCandidate = useCallback(async (candidate) => {
    try {
      if (pcRef.current && candidate) await pcRef.current.addIceCandidate(new RTCIceCandidate(candidate));
    } catch { /* ignore stale candidates */ }
  }, []);

  // ── Cleanup ────────────────────────────────────────────────────────────────
  const closePC = useCallback(() => {
    pcRef.current?.close();
    pcRef.current = null;
  }, []);

  return {
    pcRef,
    peerSocketRef,
    createOffer,
    handleOffer,
    handleAnswer,
    handleIceCandidate,
    applyBitrate,
    closePC,
  };
}
