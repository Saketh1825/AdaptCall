import { useRef, useState } from 'react';
import { useSpeech } from '../hooks/useSpeech';

export default function ChatInput({ onSend, disabled }) {
  const [text, setText] = useState('');
  const inputRef = useRef(null);

  const handleFinalSpeech = (transcript) => {
    onSend(transcript);
  };

  const { isSupported, isListening, interimTranscript, start, stop } = useSpeech(handleFinalSpeech);

  const handleSend = () => {
    const val = text.trim();
    if (!val) return;
    onSend(val);
    setText('');
    inputRef.current?.focus();
  };

  const handleKeyDown = (e) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      handleSend();
    }
  };

  const toggleMic = () => {
    if (isListening) stop();
    else start();
  };

  return (
    <div className="mt-3 space-y-2">
      {/* Live speech preview */}
      {(isListening || interimTranscript) && (
        <div className="bg-slate-800/60 border border-sky-500/20 rounded-xl px-3 py-2 text-sm text-slate-400 italic min-h-[36px] transition-all">
          {interimTranscript || (
            <span className="flex items-center gap-2">
              <span className="inline-flex gap-0.5">
                {[0,1,2].map(i => (
                  <span key={i} className="w-1 h-1 bg-sky-400 rounded-full animate-bounce" style={{ animationDelay: `${i * 0.15}s` }} />
                ))}
              </span>
              Listening…
            </span>
          )}
        </div>
      )}

      {/* Not supported notice */}
      {!isSupported && (
        <p className="text-xs text-amber-400/70 px-1">
          ⚠️ Speech recognition not supported in this browser. Use Chrome for voice input.
        </p>
      )}

      {/* Input row */}
      <div className="flex items-end gap-2">
        {/* Mic button */}
        {isSupported && (
          <button
            onClick={toggleMic}
            disabled={disabled}
            title={isListening ? 'Stop microphone' : 'Start microphone'}
            className={`flex-shrink-0 w-10 h-10 rounded-xl border flex items-center justify-center transition-all text-base
              ${isListening
                ? 'bg-red-500/30 border-red-500/50 text-red-300 animate-pulse'
                : 'bg-slate-700/50 border-slate-600/40 text-slate-400 hover:bg-slate-700 hover:text-slate-200'
              }`}
          >
            {isListening ? '🔴' : '🎙️'}
          </button>
        )}

        {/* Text input */}
        <textarea
          ref={inputRef}
          value={text}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={handleKeyDown}
          disabled={disabled}
          placeholder="Type a message… (Enter to send)"
          rows={1}
          className="flex-1 bg-slate-800/60 border border-slate-600/40 focus:border-sky-500/50 focus:outline-none text-slate-200 placeholder-slate-500 rounded-xl px-3 py-2.5 text-sm resize-none transition-all"
          style={{ minHeight: '40px', maxHeight: '120px' }}
          onInput={(e) => {
            e.target.style.height = 'auto';
            e.target.style.height = Math.min(e.target.scrollHeight, 120) + 'px';
          }}
        />

        {/* Send button */}
        <button
          onClick={handleSend}
          disabled={disabled || !text.trim()}
          className="flex-shrink-0 w-10 h-10 rounded-xl bg-sky-600 hover:bg-sky-500 disabled:opacity-30 disabled:cursor-not-allowed border border-sky-500/50 text-white flex items-center justify-center transition-all text-base"
          title="Send message"
        >
          ➤
        </button>
      </div>
    </div>
  );
}
