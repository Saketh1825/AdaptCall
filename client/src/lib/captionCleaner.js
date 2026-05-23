// Text shortcuts to expand
const SHORTCUTS = {
  u: 'you', ur: 'your', r: 'are', tmr: 'tomorrow',
  pls: 'please', plz: 'please', thx: 'thanks', ty: 'thank you',
  cant: "can't", wont: "won't", dont: "don't", isnt: "isn't",
  tho: 'though', btw: 'by the way', ya: 'yeah', yep: 'yes',
  nvm: 'never mind', omw: 'on my way', brb: 'be right back',
  lmk: 'let me know', imo: 'in my opinion', fyi: 'for your information',
  asap: 'as soon as possible', afaik: 'as far as I know',
  iirc: 'if I recall correctly', tbh: 'to be honest',
  k: 'okay', kk: 'okay', rn: 'right now', w: 'with',
};

/**
 * Clean and normalize raw speech/text input.
 */
export const cleanCaption = (raw) => {
  if (!raw || typeof raw !== 'string') return '';

  let text = raw.trim();

  // Collapse multiple spaces
  text = text.replace(/\s+/g, ' ');

  // Expand shortcuts (whole word only)
  text = text
    .split(' ')
    .map(word => {
      const lower = word.toLowerCase().replace(/[^a-z]/g, '');
      return SHORTCUTS[lower] || word;
    })
    .join(' ');

  // Capitalize first letter
  text = text.charAt(0).toUpperCase() + text.slice(1);

  // Add punctuation if missing
  if (text.length > 0 && !/[.?!,;]$/.test(text)) {
    if (/^(what|where|when|why|how|who|which|whose|can|could|will|would|should|is|are|was|were|do|does|did|have|has|had)/i.test(text)) {
      text += '?';
    } else {
      text += '.';
    }
  }

  return text;
};

/**
 * Detect the intent of a message.
 */
export const detectIntent = (text) => {
  if (!text) return 'statement';
  const t = text.toLowerCase();

  if (/\?$/.test(text)) return 'question';
  if (/^(what|where|when|why|how|who|which|can|could|will|would|should|is|are|was|were|do|does|did)/i.test(text)) return 'question';
  if (/^(yes|yeah|yep|ok|okay|sure|alright|got it|correct|right|agreed|exactly|absolutely|definitely|of course)/i.test(t)) return 'confirmation';
  if (/^(no|nope|not really|disagree|wrong|incorrect|that's not|i don't think)/i.test(t)) return 'denial';
  if (/^(help|please help|can you|could you|would you)/i.test(t)) return 'request';

  return 'statement';
};

/**
 * Get a color class for an intent badge.
 */
export const intentColor = (intent) => {
  switch (intent) {
    case 'question': return 'bg-violet-500/20 text-violet-300 border-violet-500/30';
    case 'confirmation': return 'bg-emerald-500/20 text-emerald-300 border-emerald-500/30';
    case 'denial': return 'bg-red-500/20 text-red-300 border-red-500/30';
    case 'request': return 'bg-amber-500/20 text-amber-300 border-amber-500/30';
    default: return 'bg-slate-600/30 text-slate-400 border-slate-500/30';
  }
};

/**
 * Format timestamp for display.
 */
export const formatTime = (unixSeconds) => {
  const d = new Date(unixSeconds * 1000);
  return d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' });
};
