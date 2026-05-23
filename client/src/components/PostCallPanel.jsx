import { useAI } from '../hooks/useAI';

/**
 * PostCallPanel — AI-powered post-call insights.
 * Uses useAI hook which proxies all requests through the server.
 * ANTHROPIC_API_KEY never touches the browser.
 */
export default function PostCallPanel({ messages, roomId }) {
  const { summary, actionItems, loading, error, fetchSummary, fetchActionItems } = useAI();
  const textMessages = messages.filter(m => m.t && m.speaker);

  if (!textMessages.length) return null;

  return (
    <div className="bg-slate-900/80 border border-sky-500/20 rounded-xl p-4 text-sm">
      <div className="flex items-center gap-2 mb-3">
        <span className="text-sky-300 font-semibold">🤖 AI Post-Call Report</span>
        <span className="text-slate-500 text-xs">· {textMessages.length} messages · server-side AI</span>
      </div>

      {error && (
        <div className="text-red-400 text-xs mb-2 bg-red-500/10 border border-red-500/20 px-3 py-2 rounded-lg">
          {error}
        </div>
      )}

      <div className="flex gap-2 mb-3">
        <button
          onClick={() => fetchSummary(textMessages)}
          disabled={loading.summary}
          className="text-xs px-3 py-1.5 rounded-lg border border-sky-500/30 text-sky-300 hover:bg-sky-500/10 disabled:opacity-40 transition-all"
        >
          {loading.summary ? '⏳ Generating…' : '📝 Summary'}
        </button>
        <button
          onClick={() => fetchActionItems(textMessages)}
          disabled={loading.suggest}
          className="text-xs px-3 py-1.5 rounded-lg border border-violet-500/30 text-violet-300 hover:bg-violet-500/10 disabled:opacity-40 transition-all"
        >
          {loading.suggest ? '⏳ Extracting…' : '✅ Action Items'}
        </button>
      </div>

      {summary && (
        <div className="mb-3">
          <div className="text-slate-400 text-xs font-medium mb-1">Summary</div>
          <div className="text-slate-200 text-xs bg-slate-800/60 rounded-lg px-3 py-2 leading-relaxed border border-slate-700/40">
            {summary}
          </div>
        </div>
      )}

      {actionItems && (
        <div>
          <div className="text-slate-400 text-xs font-medium mb-1">Action Items</div>
          <div className="text-slate-200 text-xs bg-slate-800/60 rounded-lg px-3 py-2 leading-relaxed border border-slate-700/40 whitespace-pre-line">
            {actionItems}
          </div>
        </div>
      )}
    </div>
  );
}
