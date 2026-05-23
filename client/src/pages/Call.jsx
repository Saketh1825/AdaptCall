import { useCallback, useEffect, useRef, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { useWebRTC }        from '../hooks/useWebRTC';
import { useSignaling }     from '../hooks/useSignaling';
import { useCallManager }   from '../hooks/useCallManager';
import { useOfflineSync }   from '../hooks/useOfflineSync';
import { useNetworkMonitor } from '../hooks/useNetworkMonitor';
import VideoPanel            from '../components/VideoPanel';
import Timeline              from '../components/Timeline';
import NetworkBar            from '../components/NetworkBar';
import ChatInput             from '../components/ChatInput';
import ModeIndicator         from '../components/ModeIndicator';
import NetworkChaosSimulator from '../components/NetworkChaosSimulator';
import PostCallPanel         from '../components/PostCallPanel';
import CallQualityReport     from '../components/CallQualityReport';

/**
 * Call.jsx — orchestrator only. No business logic lives here.
 * All systems are owned by focused hooks:
 *   useWebRTC       → RTCPeerConnection, ICE, tracks, DataChannel
 *   useSignaling    → Socket.IO event wiring
 *   useCallManager  → messages, ACK protocol, send/receive
 *   useOfflineSync  → online/offline transitions, queue flush
 *   useNetworkMonitor → RTCStats polling, mode suggestions
 */
export default function Call() {
  const { roomId } = useParams();
  const nav        = useNavigate();
  const name       = sessionStorage.getItem('adaptcall_name') || 'Guest';

  // ── UI state ───────────────────────────────────────────────────────────────
  const [mode,        setMode]        = useState('HD_VIDEO');
  const [peerName,    setPeerName]    = useState('');
  const [callStatus,  setCallStatus]  = useState('connecting');
  const [toast,       setToast]       = useState(null);
  const [localStream, setLocalStream] = useState(null);
  const [remoteStream,setRemoteStream]= useState(null);
  const [showReport,  setShowReport]  = useState(false);

  // ── Stable refs ────────────────────────────────────────────────────────────
  const modeRef        = useRef('HD_VIDEO');
  const localStreamRef = useRef(null);
  const dataChannelRef = useRef(null);
  const isCallerRef    = useRef(false);
  const cleanedUpRef   = useRef(false);
  const callStartRef   = useRef(Date.now());

  useEffect(() => { modeRef.current = mode; }, [mode]);

  // ── Toast helper ───────────────────────────────────────────────────────────
  const showToast = useCallback((msg, type = 'info') => {
    setToast({ msg, type });
    setTimeout(() => setToast(null), 5000);
  }, []);

  // ── DataChannel setup ──────────────────────────────────────────────────────
  const setupDataChannel = useCallback((dc) => {
    dataChannelRef.current = dc;
    dc.onopen    = () => { setCallStatus('active'); };
    dc.onmessage = (e) => { try { handleIncoming(JSON.parse(e.data)); } catch { /* malformed packet */ } };
    dc.onclose   = () => { console.log('DataChannel closed'); };
    dc.onerror   = (e) => { console.warn('DataChannel error', e); };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // ── WebRTC hook ────────────────────────────────────────────────────────────
  const {
    pcRef, peerSocketRef,
    createOffer, handleOffer, handleAnswer, handleIceCandidate,
    applyBitrate, closePC,
  } = useWebRTC({
    onTrack:          (stream) => setRemoteStream(stream),
    onDataChannel:    setupDataChannel,
    onIceStateChange: (state) => {
      if (['connected', 'completed'].includes(state)) setCallStatus('active');
    },
  });

  // ── Signaling + call manager (need emitFallback first, so order matters) ──
  // These are wired up inside useSignaling below.
  const emitFallbackRef = useRef(() => {});

  // ── Call manager hook ──────────────────────────────────────────────────────
  const {
    messages, queueCount,
    handleSend, handleIncoming, flushQueue,
    downloadTranscript, clearPendingAcks, refreshQueueCount,
  } = useCallManager({
    roomId, name, dataChannelRef,
    isOnlineRef: { current: navigator.onLine },
    modeRef,
    emitFallback: (...args) => emitFallbackRef.current(...args),
  });

  // ── Network monitor ────────────────────────────────────────────────────────
  const { stats, suggestedMode } = useNetworkMonitor(pcRef.current, mode);

  // ── Offline sync hook ──────────────────────────────────────────────────────
  const { isOnline, isOnlineRef, goOffline, goOnline } = useOfflineSync({
    localStreamRef, modeRef, setMode, flushQueue, showToast, refreshQueueCount,
  });

  // ── Get media + start call ─────────────────────────────────────────────────
  const startCall = useCallback(async (isCaller) => {
    isCallerRef.current = isCaller;
    callStartRef.current = Date.now();
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ video: true, audio: true });
      localStreamRef.current = stream;
      setLocalStream(stream);
    } catch {
      showToast('Camera/mic unavailable — Text Mode activated', 'warn');
      setMode('TEXT'); modeRef.current = 'TEXT';
    }
    if (isCaller) {
      await createOffer(localStreamRef.current, setupDataChannel);
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [createOffer, setupDataChannel, showToast]);

  // ── Mode switch — updates tracks + bitrate ────────────────────────────────
  const handleAcceptSuggestion = useCallback(async (newMode) => {
    const stream = localStreamRef.current;
    if (stream) {
      const videoOn = ['HD_VIDEO', 'LITE'].includes(newMode);
      const audioOn = ['HD_VIDEO', 'LITE', 'AUDIO'].includes(newMode);
      stream.getVideoTracks().forEach(t => { t.enabled = videoOn; });
      stream.getAudioTracks().forEach(t => { t.enabled = audioOn; });
    }
    const bitrateMap = { HD_VIDEO: [500, 128], LITE: [150, 64], AUDIO: [null, 32] };
    if (bitrateMap[newMode]) await applyBitrate(...bitrateMap[newMode]);
    setMode(newMode); modeRef.current = newMode;
  }, [applyBitrate]);

  // ── Cleanup ────────────────────────────────────────────────────────────────
  const cleanup = useCallback(() => {
    if (cleanedUpRef.current) return;
    cleanedUpRef.current = true;
    clearPendingAcks();
    localStreamRef.current?.getTracks().forEach(t => t.stop());
    dataChannelRef.current?.close();
    closePC();
  }, [clearPendingAcks, closePC]);

  // ── Signaling hook (wired last so all handlers are defined) ───────────────
  const { emitFallback, disconnectSocket } = useSignaling({
    roomId, name,
    onRoomPeers: async (peers) => {
      if (peers.length > 0) {
        peerSocketRef.current = peers[0].socketId;
        setPeerName(peers[0].name);
        await startCall(true);
      }
    },
    onPeerJoined: async ({ socketId, name: pName }) => {
      peerSocketRef.current = socketId;
      setPeerName(pName);
      if (!isCallerRef.current && !pcRef.current) await startCall(false);
    },
    onOffer: async ({ from, offer }) => {
      peerSocketRef.current = from;
      await handleOffer(offer, localStreamRef.current, setupDataChannel);
    },
    onAnswer:       ({ answer }) => handleAnswer(answer),
    onIceCandidate: ({ candidate }) => handleIceCandidate(candidate),
    onFallbackMessage: handleIncoming,
    onPeerLeft:  ({ name: pName }) => {
      showToast(`${pName || 'Peer'} left the call`, 'warn');
      setCallStatus('ended');
    },
    onDisconnect: () => {
      setTimeout(() => { if (!navigator.onLine) goOffline(); }, 2500);
    },
    onReconnect: () => { if (!isOnlineRef.current) goOnline(); },
  });

  // Wire emitFallback ref after hook is defined
  useEffect(() => { emitFallbackRef.current = emitFallback; }, [emitFallback]);

  // ── Online/offline listeners + nav guard ──────────────────────────────────
  useEffect(() => {
    if (!sessionStorage.getItem('adaptcall_name')) { nav('/'); return; }
    window.addEventListener('offline', goOffline);
    window.addEventListener('online',  goOnline);
    const poll = setInterval(() => {
      if (!navigator.onLine && isOnlineRef.current)  goOffline();
      if (navigator.onLine  && !isOnlineRef.current) goOnline();
    }, 2000);
    return () => {
      clearInterval(poll);
      window.removeEventListener('offline', goOffline);
      window.removeEventListener('online',  goOnline);
      cleanup();
      disconnectSocket();
    };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // ── Render ─────────────────────────────────────────────────────────────────
  return (
    <div className="min-h-screen flex flex-col bg-slate-950 text-white">
      <NetworkBar
        mode={mode} isOnline={isOnline} queueCount={queueCount}
        stats={stats} suggestedMode={suggestedMode}
        onAcceptSuggestion={handleAcceptSuggestion}
      />

      {toast && (
        <div className={`fixed top-14 right-4 z-50 px-4 py-2.5 rounded-xl border text-sm font-medium shadow-xl
          ${toast.type === 'success' ? 'bg-emerald-900/90 border-emerald-500/50 text-emerald-100' : ''}
          ${toast.type === 'warn'    ? 'bg-amber-900/90  border-amber-500/50  text-amber-100'    : ''}
          ${toast.type === 'info'    ? 'bg-slate-800/90  border-slate-600/50  text-slate-100'     : ''}
        `}>{toast.msg}</div>
      )}

      <div className="flex flex-1 overflow-hidden">
        <div className="flex-1 flex flex-col p-4 gap-3 overflow-y-auto min-w-0">

          {/* Header */}
          <div className="flex items-center justify-between">
            <div>
              <div className="flex items-center gap-2">
                <span className="text-sm font-semibold text-slate-200">
                  {peerName ? `📞 ${peerName}` : '⏳ Waiting for peer…'}
                </span>
                {callStatus === 'active' && (
                  <span className="text-xs bg-emerald-500/20 text-emerald-300 border border-emerald-500/30 px-1.5 py-0.5 rounded-full animate-pulse">● Live</span>
                )}
                {callStatus === 'ended' && (
                  <span className="text-xs bg-red-500/20 text-red-300 border border-red-500/30 px-1.5 py-0.5 rounded-full">✕ Ended</span>
                )}
              </div>
              <p className="text-xs text-slate-500 mt-0.5 font-mono">Room: {roomId}</p>
            </div>
            <button
              onClick={() => { cleanup(); disconnectSocket(); nav('/'); }}
              className="text-xs text-slate-500 hover:text-red-400 border border-slate-700/50 hover:border-red-500/40 px-3 py-1.5 rounded-lg transition-all"
            >✕ Leave</button>
          </div>

          <VideoPanel localStream={localStream} remoteStream={remoteStream} mode={mode} peerName={peerName} />

          <ModeIndicator
            mode={mode} setMode={setMode} pc={pcRef.current}
            localStream={localStreamRef.current}
            onModeApplied={(m) => { modeRef.current = m; }}
          />

          <ChatInput onSend={handleSend} disabled={callStatus === 'ended'} />

          {/* Debug bar + chaos simulator */}
          <div className="flex items-center gap-3 flex-wrap">
            <NetworkChaosSimulator onScenario={(s) => console.log('Chaos:', s.id)} />
            <div className="text-xs text-slate-600 font-mono flex gap-3 flex-wrap ml-auto">
              <span>Mode: {mode}</span>
              <span>Online: {String(isOnline)}</span>
              {stats.rtt        != null && <span>RTT: {stats.rtt}ms</span>}
              {stats.packetLoss != null && <span>Loss: {stats.packetLoss}%</span>}
              <span>Queue: {queueCount}</span>
            </div>
          </div>

          {/* Post-call panels — appear after call ends */}
          {callStatus === 'ended' && (
            <div className="space-y-3">
              <div className="flex gap-2">
                <button
                  onClick={() => setShowReport(r => !r)}
                  className="text-xs px-3 py-1.5 rounded-lg border border-slate-600/40 text-slate-400 hover:text-slate-200 hover:border-slate-500 transition-all"
                >
                  {showReport ? '▲ Hide Report' : '📊 Quality Report'}
                </button>
              </div>
              {showReport && (
                <CallQualityReport messages={messages} stats={stats} callStartMs={callStartRef.current} />
              )}
              <PostCallPanel messages={messages} roomId={roomId} />
            </div>
          )}
        </div>

        <Timeline
          messages={messages} myName={name}
          onDownload={() => {
            if (!downloadTranscript(roomId)) showToast('No messages to download yet', 'info');
          }}
          onEnd={() => { cleanup(); disconnectSocket(); nav('/'); }}
        />
      </div>
    </div>
  );
}
