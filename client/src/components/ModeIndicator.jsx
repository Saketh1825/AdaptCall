import { MODES, MODE_ORDER } from '../constants';

/**
 * Apply video/audio bitrate limits via RTCRtpSender.setParameters()
 * This is what actually changes bandwidth on the NETWORK level.
 * null = don't touch that kind's bitrate
 */
async function applyBitrate(pc, videoKbps, audioKbps) {
  if (!pc) return;
  for (const sender of pc.getSenders()) {
    if (!sender.track) continue;
    try {
      const params = sender.getParameters();
      if (!params.encodings?.length) params.encodings = [{}];
      if (sender.track.kind === 'video' && videoKbps !== null) {
        params.encodings[0].maxBitrate = videoKbps * 1000;
      }
      if (sender.track.kind === 'audio' && audioKbps !== null) {
        params.encodings[0].maxBitrate = audioKbps * 1000;
      }
      await sender.setParameters(params);
      console.log(`📊 Bitrate set: ${sender.track.kind} → ${sender.track.kind === 'video' ? videoKbps : audioKbps}kbps`);
    } catch (err) {
      console.warn('setParameters skipped (ok if no connection yet):', err.message);
    }
  }
}

/**
 * Enable or disable a track WITHOUT stopping it.
 * track.stop()  = permanently destroys the track (camera light goes off, can't re-enable)
 * track.enabled = false just mutes/blacks it — can be re-enabled any time
 */
function setTrackEnabled(stream, kind, enabled) {
  if (!stream) return;
  stream.getTracks().forEach(track => {
    if (track.kind === kind) {
      track.enabled = enabled;
      console.log(`🎚 ${kind} track → ${enabled ? 'ON' : 'OFF'}`);
    }
  });
}

const MODE_DESC = {
  HD_VIDEO: 'Full video + audio + chat. ~500kbps. Best quality.',
  LITE:     'Low-res video + audio + chat. ~150kbps. Saves bandwidth.',
  AUDIO:    'Voice only, camera off. ~30kbps. Good for slow connections.',
  TEXT:     'All media paused. Chat only via DataChannel. Near-zero bandwidth.',
  OFFLINE:  'Simulate offline. Messages saved locally and synced when back online.',
};

export default function ModeIndicator({ mode, setMode, pc, localStream, onModeApplied }) {

  const applyMode = async (newMode) => {
    if (newMode === mode) return;
    console.log(`🔄 Mode: ${mode} → ${newMode}`);

    switch (newMode) {
      case 'HD_VIDEO':
        // RE-ENABLE everything — this is the fix for issue #3
        setTrackEnabled(localStream, 'video', true);
        setTrackEnabled(localStream, 'audio', true);
        await applyBitrate(pc, 500, 128);
        break;

      case 'LITE':
        setTrackEnabled(localStream, 'video', true);
        setTrackEnabled(localStream, 'audio', true);
        await applyBitrate(pc, 150, 64);
        break;

      case 'AUDIO':
        // Video OFF, audio ON
        setTrackEnabled(localStream, 'video', false);
        setTrackEnabled(localStream, 'audio', true);
        await applyBitrate(pc, null, 32);
        break;

      case 'TEXT':
        // Both OFF — but tracks still ALIVE (not stopped)
        setTrackEnabled(localStream, 'video', false);
        setTrackEnabled(localStream, 'audio', false);
        break;

      case 'OFFLINE':
        // Both OFF — messages will go to IndexedDB queue
        setTrackEnabled(localStream, 'video', false);
        setTrackEnabled(localStream, 'audio', false);
        break;

      default:
        break;
    }

    setMode(newMode);
    onModeApplied?.(newMode);
  };

  return (
    <div className="bg-slate-900/50 border border-slate-700/40 rounded-2xl p-3">
      <div className="flex items-start justify-between mb-3 gap-2">
        <p className="text-xs font-semibold text-slate-400 uppercase tracking-wider shrink-0">
          Connection Mode
        </p>
        <span className="text-xs text-slate-500 italic text-right leading-tight">
          {MODE_DESC[mode]}
        </span>
      </div>

      {/* Mode buttons */}
      <div className="flex gap-1.5 flex-wrap mb-3">
        {MODE_ORDER.map((m) => {
          const info = MODES[m];
          const isActive = m === mode;
          return (
            <button
              key={m}
              onClick={() => applyMode(m)}
              title={MODE_DESC[m]}
              className={`flex items-center gap-1.5 px-3 py-1.5 rounded-xl border text-xs font-medium transition-all
                ${isActive
                  ? `${info.bg} ${info.border} ${info.text} shadow-inner`
                  : 'bg-slate-800/40 border-slate-700/40 text-slate-500 hover:border-slate-600 hover:text-slate-300'
                }`}
            >
              <span>{info.icon}</span>
              <span>{info.label}</span>
              {isActive && <span className={`w-1.5 h-1.5 rounded-full ${info.dot} animate-pulse`} />}
            </button>
          );
        })}
      </div>

      {/* Feature matrix — visual proof of what each mode does */}
      <div className="grid grid-cols-5 gap-1 text-center">
        {[
          { m: 'HD_VIDEO', video: '🎥',  audio: '🔊', chat: '💬', bw: '500kbps' },
          { m: 'LITE',     video: '📹',  audio: '🔊', chat: '💬', bw: '150kbps' },
          { m: 'AUDIO',    video: '⬛',  audio: '🔊', chat: '💬', bw: '30kbps'  },
          { m: 'TEXT',     video: '⬛',  audio: '🔇', chat: '💬', bw: '~1kbps'  },
          { m: 'OFFLINE',  video: '⬛',  audio: '🔇', chat: '📴', bw: '0kbps'   },
        ].map(({ m, video, audio, chat, bw }) => {
          const isActive = m === mode;
          const info = MODES[m];
          return (
            <div
              key={m}
              onClick={() => applyMode(m)}
              className={`cursor-pointer rounded-lg p-1.5 border text-[10px] leading-snug transition-all
                ${isActive
                  ? `${info.bg} ${info.border} ${info.text}`
                  : 'border-slate-800 text-slate-600 hover:border-slate-700'
                }`}
            >
              <div className="text-sm mb-0.5">{video}</div>
              <div>{audio} {chat}</div>
              <div className="font-mono mt-0.5 opacity-80">{bw}</div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
