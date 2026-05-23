import { useState } from 'react';
import { useNavigate } from 'react-router-dom';

const ROOM_PATTERN = /^[A-Z0-9]{4,12}$/;

export default function Home() {
  const [name,  setName]  = useState('');
  const [room,  setRoom]  = useState('');
  const [error, setError] = useState('');
  const nav = useNavigate();

  const join = () => {
    if (!name.trim())                     { setError('Please enter your name.'); return; }
    if (!ROOM_PATTERN.test(room.trim()))  { setError('Room code must be 4–12 letters/numbers.'); return; }
    setError('');
    sessionStorage.setItem('adaptcall_name', name.trim());
    nav(`/call/${room.trim()}`);
  };

  const createRoom = () => {
    setRoom(Math.random().toString(36).substring(2, 8).toUpperCase());
  };

  const handleKey = (e) => { if (e.key === 'Enter') join(); };

  return (
    <div
      className="min-h-screen flex items-center justify-center relative overflow-hidden"
      style={{
        background:
          'radial-gradient(ellipse at 20% 50%, rgba(14,165,233,0.08) 0%, transparent 50%), radial-gradient(ellipse at 80% 20%, rgba(99,102,241,0.08) 0%, transparent 50%), #020617',
      }}
    >
      {/* Background grid */}
      <div
        className="absolute inset-0 opacity-5"
        style={{
          backgroundImage:
            'linear-gradient(rgba(148,163,184,0.3) 1px, transparent 1px), linear-gradient(90deg, rgba(148,163,184,0.3) 1px, transparent 1px)',
          backgroundSize: '40px 40px',
        }}
      />

      <div className="relative z-10 w-full max-w-md px-4">
        {/* Hero */}
        <div className="text-center mb-8">
          <div className="inline-flex items-center justify-center w-16 h-16 rounded-2xl bg-sky-500/10 border border-sky-500/20 text-3xl mb-5">
            📡
          </div>
          <h1 className="text-4xl font-bold tracking-tight" style={{ fontFamily: "'Space Grotesk', sans-serif" }}>
            <span className="text-white">Adapt</span>
            <span style={{ background: 'linear-gradient(135deg, #38bdf8, #818cf8)', WebkitBackgroundClip: 'text', WebkitTextFillColor: 'transparent' }}>
              Call
            </span>
          </h1>
          {/* Sharp thesis — not "video calling app" */}
          <p className="text-slate-300 mt-2 text-sm font-medium">
            Communication that works when Zoom fails.
          </p>
          <p className="text-slate-500 mt-1 text-xs max-w-xs mx-auto leading-relaxed">
            Network-adaptive system with guaranteed message delivery, offline queuing, and 5-level degradation.
          </p>
        </div>

        {/* Join card */}
        <div className="bg-slate-900/80 backdrop-blur-xl border border-slate-700/50 rounded-2xl p-6 shadow-2xl shadow-black/40">
          <div className="space-y-3">
            <div>
              <label className="text-xs text-slate-400 font-medium mb-1.5 block">Your Name</label>
              <input
                className="w-full bg-slate-800/60 border border-slate-700/50 focus:border-sky-500/50 focus:outline-none text-slate-200 placeholder-slate-600 rounded-xl px-4 py-2.5 text-sm transition-colors"
                placeholder="e.g. Priya Sharma"
                value={name}
                onChange={e => setName(e.target.value)}
                onKeyDown={handleKey}
                autoFocus
              />
            </div>

            <div>
              <label className="text-xs text-slate-400 font-medium mb-1.5 block">Room Code</label>
              <div className="flex gap-2">
                <input
                  className="flex-1 bg-slate-800/60 border border-slate-700/50 focus:border-sky-500/50 focus:outline-none text-slate-200 placeholder-slate-600 rounded-xl px-4 py-2.5 text-sm transition-colors uppercase tracking-widest font-mono"
                  placeholder="e.g. DEMO01"
                  value={room}
                  onChange={e => setRoom(e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, ''))}
                  onKeyDown={handleKey}
                  maxLength={12}
                />
                <button
                  onClick={createRoom}
                  title="Generate a random room code"
                  className="px-3 bg-slate-700/50 hover:bg-slate-700 border border-slate-600/50 text-slate-400 hover:text-slate-200 rounded-xl text-sm transition-all"
                >🎲</button>
              </div>
              <p className="text-xs text-slate-600 mt-1">4–12 characters. Share with your peer.</p>
            </div>

            {error && (
              <p className="text-xs text-red-400 bg-red-500/10 border border-red-500/20 rounded-lg px-3 py-2">
                ⚠️ {error}
              </p>
            )}

            <button
              onClick={join}
              className="w-full py-3 rounded-xl font-semibold text-sm text-white transition-all mt-1"
              style={{ background: 'linear-gradient(135deg, #0ea5e9, #6366f1)', boxShadow: '0 4px 20px rgba(14,165,233,0.25)' }}
            >
              Join Call →
            </button>
          </div>

          {/* Adaptation ladder */}
          <div className="mt-5 pt-4 border-t border-slate-700/50">
            <p className="text-xs text-slate-500 font-medium mb-3">Adaptive degradation ladder</p>
            <div className="space-y-1.5">
              {[
                { icon: '🎥', bw: '~2 Mbps',   mode: 'HD Video',    cond: 'Excellent network'   },
                { icon: '📹', bw: '~400 Kbps',  mode: 'Lite Video',  cond: 'Good network'        },
                { icon: '🎙️', bw: '~32 Kbps',  mode: 'Audio Only',  cond: 'Poor network'        },
                { icon: '💬', bw: '~1 Kbps',    mode: 'Text + ACK',  cond: 'Very poor network'   },
                { icon: '📴', bw: '0 (queued)', mode: 'Offline Sync',cond: 'No connectivity'     },
              ].map(({ icon, bw, mode, cond }) => (
                <div key={mode} className="flex items-center gap-2 text-xs">
                  <span className="w-5 text-center">{icon}</span>
                  <span className="text-slate-500 flex-1">{cond}</span>
                  <span className="text-slate-400 font-medium">{mode}</span>
                  <span className="text-slate-600 font-mono text-[10px] w-20 text-right">{bw}</span>
                </div>
              ))}
            </div>
          </div>

          {/* System proof badges */}
          <div className="mt-4 flex flex-wrap gap-1.5">
            {[
              '✅ ACK + Retry',
              '📴 Offline Queue',
              '🔄 ICE Restart',
              '🤖 AI Summary',
              '⚗ Chaos Simulator',
            ].map(f => (
              <span key={f} className="text-[10px] bg-slate-800/60 border border-slate-700/50 text-slate-400 px-2 py-1 rounded-full">
                {f}
              </span>
            ))}
          </div>
        </div>

        <p className="text-center text-xs text-slate-600 mt-5">
          AdaptCall · WebRTC + Socket.IO + Anthropic AI · Open source
        </p>
      </div>
    </div>
  );
}
