import { useEffect, useRef } from 'react';
import { intentColor, formatTime } from '../lib/captionCleaner';
import { MODES } from '../constants';

const statusIcon = (status) => {
  switch (status) {
    case 'pending':    return { icon: '⏳', title: 'Sending…', cls: 'text-slate-400 status-pending' };
    case 'delivered':  return { icon: '✅', title: 'Delivered', cls: 'text-emerald-400' };
    case 'synced':     return { icon: '☁️', title: 'Synced after reconnect', cls: 'text-sky-400' };
    case 'failed':     return { icon: '❌', title: 'Failed to deliver', cls: 'text-red-400' };
    default:           return { icon: '●', title: '', cls: 'text-slate-500' };
  }
};

export default function Timeline({ messages, myName, onDownload, onEnd }) {
  const bottomRef = useRef(null);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages]);

  return (
    <div className="w-80 xl:w-96 flex flex-col border-l border-slate-700/50 bg-slate-900/50 flex-shrink-0">
      {/* Header */}
      <div className="px-4 py-3 border-b border-slate-700/50 flex items-center gap-2">
        <span className="text-sm font-semibold text-slate-200">Conversation</span>
        <span className="ml-auto text-xs text-slate-500">{messages.length} messages</span>
      </div>

      {/* Messages */}
      <div className="flex-1 overflow-y-auto px-3 py-3 space-y-2">
        {messages.length === 0 && (
          <div className="text-center text-slate-500 text-sm mt-8">
            <p className="text-2xl mb-2">💬</p>
            <p>No messages yet.</p>
            <p className="text-xs mt-1">Start speaking or type below.</p>
          </div>
        )}

        {messages.map((msg) => {
          const isOwn = msg.speaker === myName;
          const st = statusIcon(msg.status);
          const modeInfo = MODES[msg.mode] || MODES.HD_VIDEO;

          return (
            <div
              key={msg.i}
              className={`msg-in flex flex-col gap-0.5 ${isOwn ? 'items-end' : 'items-start'}`}
            >
              {/* Speaker + time */}
              <div className="flex items-center gap-1.5 text-xs text-slate-500 px-1">
                <span className="font-medium text-slate-400">{isOwn ? 'You' : msg.speaker}</span>
                <span>{formatTime(msg.ts)}</span>
                <span className={`text-xs ${modeInfo.text}`} title={modeInfo.desc}>
                  {modeInfo.icon}
                </span>
              </div>

              {/* Bubble */}
              <div className={`relative max-w-[95%] px-3 py-2 rounded-2xl text-sm leading-relaxed
                ${isOwn
                  ? 'bg-sky-600/30 border border-sky-500/30 text-sky-100 rounded-tr-sm'
                  : 'bg-slate-700/50 border border-slate-600/40 text-slate-200 rounded-tl-sm'
                }`}
              >
                {msg.t}
              </div>

              {/* Meta row */}
              <div className="flex items-center gap-1.5 px-1">
                {/* Intent badge */}
                {msg.intent && msg.intent !== 'statement' && (
                  <span className={`text-xs px-1.5 py-0.5 rounded border ${intentColor(msg.intent)}`}>
                    {msg.intent}
                  </span>
                )}
                {/* Status */}
                {isOwn && (
                  <span className={`text-xs ${st.cls}`} title={st.title}>
                    {st.icon}
                  </span>
                )}
              </div>
            </div>
          );
        })}
        <div ref={bottomRef} />
      </div>

      {/* Footer actions */}
      <div className="px-3 py-3 border-t border-slate-700/50 flex gap-2">
        <button
          onClick={onDownload}
          className="flex-1 bg-slate-700/50 hover:bg-slate-700 border border-slate-600/40 hover:border-slate-500 text-slate-300 text-xs py-2 px-3 rounded-xl transition-all font-medium"
        >
          ⬇ Download
        </button>
        <button
          onClick={onEnd}
          className="flex-1 bg-red-500/20 hover:bg-red-500/30 border border-red-500/30 hover:border-red-400/50 text-red-300 text-xs py-2 px-3 rounded-xl transition-all font-medium"
        >
          ✕ End Call
        </button>
      </div>
    </div>
  );
}
