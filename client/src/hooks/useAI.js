import { useCallback, useState } from 'react';
import { SERVER_URL } from '../constants';

/**
 * useAI — client-side hook for post-call AI features.
 * All actual Anthropic API calls happen on the server (/api/ai/*).
 * The API key NEVER reaches the browser.
 */
export function useAI() {
  const [summary,     setSummary]     = useState('');
  const [actionItems, setActionItems] = useState('');
  const [loading,     setLoading]     = useState({ summary: false, suggest: false });
  const [error,       setError]       = useState('');

  const fetchSummary = useCallback(async (messages) => {
    const msgs = messages.filter(m => m.t && m.speaker);
    if (!msgs.length) return;
    setLoading(l => ({ ...l, summary: true }));
    setError('');
    try {
      const res = await fetch(`${SERVER_URL}/api/ai/summary`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ messages: msgs }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'AI request failed');
      setSummary(data.summary);
    } catch (e) {
      setError(e.message);
    } finally {
      setLoading(l => ({ ...l, summary: false }));
    }
  }, []);

  const fetchActionItems = useCallback(async (messages) => {
    const msgs = messages.filter(m => m.t && m.speaker);
    if (!msgs.length) return;
    setLoading(l => ({ ...l, suggest: true }));
    setError('');
    try {
      const res = await fetch(`${SERVER_URL}/api/ai/suggest`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ messages: msgs }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'AI request failed');
      setActionItems(data.suggestions);
    } catch (e) {
      setError(e.message);
    } finally {
      setLoading(l => ({ ...l, suggest: false }));
    }
  }, []);

  const reset = useCallback(() => {
    setSummary('');
    setActionItems('');
    setError('');
  }, []);

  return { summary, actionItems, loading, error, fetchSummary, fetchActionItems, reset };
}
