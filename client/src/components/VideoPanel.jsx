import { useEffect, useRef } from 'react';

export default function VideoPanel({ localStream, remoteStream, mode, peerName }) {
  const localVideoRef  = useRef(null);
  const remoteVideoRef = useRef(null);

  // Re-attach srcObject whenever stream reference changes
  // IMPORTANT: video elements always stay in DOM — only CSS shows/hides them
  // This prevents the "black screen on mode switch" bug where new DOM elements
  // lose their srcObject because useEffect only ran on the old element
  useEffect(() => {
    if (localVideoRef.current) {
      if (localStream && localVideoRef.current.srcObject !== localStream) {
        localVideoRef.current.srcObject = localStream;
      }
    }
  }, [localStream]);

  useEffect(() => {
    if (remoteVideoRef.current) {
      if (remoteStream && remoteVideoRef.current.srcObject !== remoteStream) {
        remoteVideoRef.current.srcObject = remoteStream;
      }
    }
  }, [remoteStream]);

  const showVideo  = mode === 'HD_VIDEO' || mode === 'LITE';
  const showAudio  = mode === 'AUDIO';
  const showText   = mode === 'TEXT';
  const showOffline = mode === 'OFFLINE';

  return (
    <div
      className="relative w-full rounded-2xl overflow-hidden bg-slate-900 border border-slate-700/50"
      style={{ aspectRatio: '16/9', maxHeight: '420px' }}
    >
      {/* ── Remote video — ALWAYS in DOM, hidden via CSS when not needed ── */}
      <video
        ref={remoteVideoRef}
        autoPlay
        playsInline
        className="absolute inset-0 w-full h-full object-cover"
        style={{ display: showVideo ? 'block' : 'none' }}
      />

      {/* ── Placeholders when video is off ── */}
      {(showAudio || showText || showOffline) && (
        <div className="absolute inset-0 flex flex-col items-center justify-center gap-3">
          {showAudio && (
            <>
              <div className="flex items-end gap-1 h-16">
                {[...Array(14)].map((_, i) => (
                  <div
                    key={i}
                    className="w-1.5 bg-sky-400/80 rounded-full"
                    style={{
                      height: `${18 + Math.sin(i * 0.9) * 14}px`,
                      animation: `pulse ${0.5 + i * 0.07}s ease-in-out infinite alternate`,
                    }}
                  />
                ))}
              </div>
              <p className="text-slate-400 text-sm font-medium">
                🎙️ {peerName || 'Peer'} — Audio Only
              </p>
            </>
          )}

          {showText && (
            <>
              <div className="w-20 h-20 rounded-full bg-slate-800 border border-slate-600/40 flex items-center justify-center text-4xl">
                💬
              </div>
              <p className="text-slate-400 text-sm font-medium">Text Mode — Media Paused</p>
              <p className="text-slate-600 text-xs">Chat still works below ↓</p>
            </>
          )}

          {showOffline && (
            <>
              <div className="w-20 h-20 rounded-full bg-red-900/20 border border-red-500/20 flex items-center justify-center text-4xl">
                📴
              </div>
              <p className="text-red-400 text-sm font-medium">Offline — Messages Queued</p>
              <p className="text-slate-600 text-xs">Will sync when connection returns</p>
            </>
          )}
        </div>
      )}

      {/* ── Waiting for remote stream ── */}
      {showVideo && !remoteStream && (
        <div className="absolute inset-0 flex flex-col items-center justify-center bg-slate-900">
          <div className="w-16 h-16 rounded-full bg-slate-700 flex items-center justify-center text-2xl mb-3 font-bold text-slate-300">
            {peerName ? peerName.charAt(0).toUpperCase() : '?'}
          </div>
          <p className="text-slate-400 text-sm">Waiting for {peerName || 'peer'}…</p>
          <div className="flex gap-1 mt-4">
            {[0, 1, 2].map(i => (
              <div
                key={i}
                className="w-2 h-2 bg-sky-400 rounded-full"
                style={{ animation: `pulse 1s ease-in-out ${i * 0.2}s infinite` }}
              />
            ))}
          </div>
        </div>
      )}

      {/* ── Local video PiP — ALWAYS in DOM, hidden via CSS ── */}
      <div
        className="absolute bottom-3 right-3 w-28 h-20 rounded-xl overflow-hidden border-2 border-slate-600/60 shadow-2xl"
        style={{ display: showVideo && localStream ? 'block' : 'none' }}
      >
        <video
          ref={localVideoRef}
          autoPlay
          playsInline
          muted
          className="w-full h-full object-cover scale-x-[-1]"
        />
        <div className="absolute bottom-1 left-1 bg-black/60 rounded px-1 py-0.5 text-xs text-white/80">
          You
        </div>
      </div>

      {/* ── Audio-only self indicator ── */}
      {showAudio && localStream && (
        <div className="absolute bottom-3 right-3 bg-slate-800/80 border border-slate-600/40 rounded-xl px-3 py-2 text-xs text-slate-400">
          🎙️ Your mic is on
        </div>
      )}

      {/* ── Mode badge ── */}
      <div className="absolute top-3 left-3">
        <span className={`text-xs px-2 py-1 rounded-lg font-medium backdrop-blur-sm border
          ${mode === 'HD_VIDEO'  ? 'bg-emerald-500/20 text-emerald-300 border-emerald-500/30' : ''}
          ${mode === 'LITE'      ? 'bg-sky-500/20     text-sky-300     border-sky-500/30'     : ''}
          ${mode === 'AUDIO'     ? 'bg-amber-500/20   text-amber-300   border-amber-500/30'   : ''}
          ${mode === 'TEXT'      ? 'bg-orange-500/20  text-orange-300  border-orange-500/30'  : ''}
          ${mode === 'OFFLINE'   ? 'bg-red-500/20     text-red-300     border-red-500/30'     : ''}
        `}>
          {mode === 'HD_VIDEO' && '🎥 HD'}
          {mode === 'LITE'     && '📹 Lite'}
          {mode === 'AUDIO'    && '🎙️ Audio'}
          {mode === 'TEXT'     && '💬 Text'}
          {mode === 'OFFLINE'  && '📴 Offline'}
        </span>
      </div>
    </div>
  );
}