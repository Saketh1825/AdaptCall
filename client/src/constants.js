export const SERVER_URL = import.meta.env.VITE_SERVER_URL || 'http://localhost:5000';

export const STUN_SERVERS = [
  { urls: 'stun:stun.l.google.com:19302' },
  { urls: 'stun:stun1.l.google.com:19302' },
  { urls: 'stun:stun2.l.google.com:19302' },
];

export const ACK_TIMEOUT = 4000;   // ms before retrying an unack'd message
export const MAX_RETRIES = 4;      // max retry attempts

export const MODES = {
  HD_VIDEO: {
    label: 'HD Video',
    icon: '🎥',
    color: 'green',
    bg: 'bg-emerald-500/20',
    border: 'border-emerald-500/40',
    text: 'text-emerald-400',
    dot: 'bg-emerald-400',
    desc: 'Full video + audio'
  },
  LITE: {
    label: 'Lite Video',
    icon: '📹',
    color: 'blue',
    bg: 'bg-sky-500/20',
    border: 'border-sky-500/40',
    text: 'text-sky-400',
    dot: 'bg-sky-400',
    desc: 'Low-res video'
  },
  AUDIO: {
    label: 'Audio Only',
    icon: '🎙️',
    color: 'yellow',
    bg: 'bg-amber-500/20',
    border: 'border-amber-500/40',
    text: 'text-amber-400',
    dot: 'bg-amber-400',
    desc: 'Voice only'
  },
  TEXT: {
    label: 'Text Mode',
    icon: '💬',
    color: 'orange',
    bg: 'bg-orange-500/20',
    border: 'border-orange-500/40',
    text: 'text-orange-400',
    dot: 'bg-orange-400',
    desc: 'Chat only'
  },
  OFFLINE: {
    label: 'Offline',
    icon: '📴',
    color: 'red',
    bg: 'bg-red-500/20',
    border: 'border-red-500/40',
    text: 'text-red-400',
    dot: 'bg-red-400',
    desc: 'Messages queued'
  }
};

export const MODE_ORDER = ['HD_VIDEO', 'LITE', 'AUDIO', 'TEXT', 'OFFLINE'];
