import { useEffect, useState } from 'react';
import { MODES } from '../constants';

export default function NetworkBar({ mode, isOnline, queueCount, stats, suggestedMode, onAcceptSuggestion }) {
  const [showSuggestion, setShowSuggestion] = useState(false);

  useEffect(() => {
    if (suggestedMode && suggestedMode !== mode) {
      setShowSuggestion(true);
    } else {
      setShowSuggestion(false);
    }
  }, [suggestedMode, mode]);

  const modeInfo = MODES[mode] || MODES.HD_VIDEO;

  const qualityColor = {
    good: 'text-emerald-400',
    fair: 'text-amber-400',
    poor: 'text-red-400',
  }[stats?.quality || 'good'];

  return (
    <div className="flex items-center gap-3 px-4 py-2 bg-slate-900/80 border-b border-slate-700/50 backdrop-blur-sm text-sm flex-wrap">
      {/* Mode pill */}
      <div className={`flex items-center gap-1.5 px-3 py-1 rounded-full border font-medium ${modeInfo.bg} ${modeInfo.border} ${modeInfo.text}`}>
        <span className="relative flex h-2 w-2">
          <span className={`absolute inline-flex h-full w-full rounded-full opacity-60 animate-ping ${modeInfo.dot}`} />
          <span className={`relative inline-flex rounded-full h-2 w-2 ${modeInfo.dot}`} />
        </span>
        {modeInfo.label}
      </div>

      {/* Network stats */}
      {stats?.rtt != null && (
        <span className={`text-xs ${qualityColor} font-mono`}>
          {stats.rtt}ms RTT
          {stats.packetLoss != null && ` · ${stats.packetLoss}% loss`}
        </span>
      )}

      {/* Offline queue badge */}
      {queueCount > 0 && (
        <span className="text-xs bg-red-500/20 text-red-300 border border-red-500/30 px-2 py-0.5 rounded-full animate-pulse">
          {queueCount} queued
        </span>
      )}

      {/* Connection status */}
      <span className={`text-xs ml-auto ${isOnline ? 'text-emerald-400' : 'text-red-400'}`}>
        {isOnline ? '● Connected' : '● Offline'}
      </span>

      {/* Auto-suggestion banner */}
      {showSuggestion && (
        <div className="w-full flex items-center gap-2 bg-amber-500/10 border border-amber-500/30 rounded-lg px-3 py-1.5 text-xs text-amber-300 mt-1">
          <span>⚡ Network quality changed — switch to <strong>{MODES[suggestedMode]?.label}</strong>?</span>
          <button
            onClick={() => { onAcceptSuggestion(suggestedMode); setShowSuggestion(false); }}
            className="ml-auto bg-amber-500/20 hover:bg-amber-500/30 border border-amber-500/40 text-amber-200 px-2 py-0.5 rounded text-xs font-medium"
          >
            Apply
          </button>
          <button
            onClick={() => setShowSuggestion(false)}
            className="text-amber-400/60 hover:text-amber-300 text-xs px-1"
          >
            ✕
          </button>
        </div>
      )}
    </div>
  );
}
