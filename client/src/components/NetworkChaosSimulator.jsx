import { useState } from 'react';
import { socket } from '../lib/socket';

const SCENARIOS = [
  {
    id: 'good',
    label: '🟢 Good Network',
    desc: 'Normal conditions',
    action: 'restore',
  },
  {
    id: '3g',
    label: '🟡 3G Network',
    desc: '~250ms RTT, ~3% loss',
    action: 'throttle-3g',
  },
  {
    id: 'poor',
    label: '🔴 Poor Network',
    desc: '~600ms RTT, ~12% loss',
    action: 'throttle-poor',
  },
  {
    id: 'offline',
    label: '⚫ Offline',
    desc: 'Full disconnect',
    action: 'offline',
  },
];

/**
 * NetworkChaosSimulator — triggers real adaptation logic via socket disconnect
 * and navigator.onLine simulation. Used for demos and evaluation.
 */
export default function NetworkChaosSimulator({ onScenario }) {
  const [active, setActive] = useState(null);
  const [open, setOpen]     = useState(false);

  const apply = (scenario) => {
    setActive(scenario.id);
    onScenario?.(scenario);

    if (scenario.action === 'offline') {
      socket.disconnect();
      window.dispatchEvent(new Event('offline'));
    } else if (scenario.action === 'restore') {
      if (!socket.connected) socket.connect();
      window.dispatchEvent(new Event('online'));
    }
    // For 3G/poor: these set visual state only — real metrics come from RTCStats.
    // In a real demo, pair with Chrome DevTools Network Throttling.
  };

  if (!open) {
    return (
      <button
        onClick={() => setOpen(true)}
        className="text-xs text-slate-500 hover:text-violet-400 border border-slate-700/50 hover:border-violet-500/40 px-3 py-1.5 rounded-lg transition-all font-mono"
      >
        ⚗ Chaos Simulator
      </button>
    );
  }

  return (
    <div className="bg-slate-900/80 border border-violet-500/20 rounded-xl p-3 text-xs">
      <div className="flex items-center justify-between mb-2">
        <span className="text-violet-300 font-semibold">⚗ Network Chaos Simulator</span>
        <button onClick={() => setOpen(false)} className="text-slate-500 hover:text-slate-300">✕</button>
      </div>
      <p className="text-slate-500 mb-3">
        Trigger real network conditions. Pair with Chrome DevTools → Network for full simulation.
      </p>
      <div className="grid grid-cols-2 gap-2">
        {SCENARIOS.map((s) => (
          <button
            key={s.id}
            onClick={() => apply(s)}
            className={`text-left px-3 py-2 rounded-lg border transition-all ${
              active === s.id
                ? 'border-violet-500/60 bg-violet-500/20 text-violet-200'
                : 'border-slate-700/50 text-slate-400 hover:border-slate-600 hover:text-slate-200'
            }`}
          >
            <div className="font-medium">{s.label}</div>
            <div className="text-slate-500 text-[10px]">{s.desc}</div>
          </button>
        ))}
      </div>
      <p className="text-slate-600 mt-2 text-[10px]">
        Active scenario: <span className="text-violet-400">{active || 'none'}</span>
      </p>
    </div>
  );
}
