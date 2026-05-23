import { useMemo } from 'react';
import { generateCallReport, formatDuration } from '../lib/callReport';
import { MODES } from '../constants';

/**
 * CallQualityReport — post-call quality dashboard.
 * Shows measurable proof that the reliability system worked:
 * delivery rate, mode breakdown, ACK stats, network quality.
 */
export default function CallQualityReport({ messages, stats, callStartMs }) {
  const report = useMemo(
    () => generateCallReport(messages, stats, callStartMs),
    [messages, stats, callStartMs]
  );

  const rateColor = report.deliveryRate >= 95
    ? 'text-emerald-400'
    : report.deliveryRate >= 80
    ? 'text-amber-400'
    : 'text-red-400';

  return (
    <div className="bg-slate-900/80 border border-slate-700/40 rounded-xl p-4 text-xs space-y-4">
      <div className="flex items-center justify-between">
        <span className="text-slate-300 font-semibold text-sm">📊 Call Quality Report</span>
        <span className="text-slate-500 font-mono">{formatDuration(report.durationSec)}</span>
      </div>

      {/* Top KPIs */}
      <div className="grid grid-cols-3 gap-2">
        <Stat label="Delivery Rate" value={`${report.deliveryRate}%`} cls={rateColor} />
        <Stat label="Messages" value={report.totalMessages} />
        <Stat label="Retried" value={report.retried} cls={report.retried > 0 ? 'text-amber-400' : 'text-emerald-400'} />
      </div>

      {/* Message breakdown */}
      <div>
        <p className="text-slate-500 mb-2 font-medium uppercase tracking-wider text-[10px]">Message Status</p>
        <div className="grid grid-cols-4 gap-1">
          <MiniStat label="Delivered" value={report.delivered} cls="text-emerald-400" />
          <MiniStat label="Synced"    value={report.synced}    cls="text-sky-400" />
          <MiniStat label="Failed"    value={report.failed}    cls="text-red-400" />
          <MiniStat label="Pending"   value={report.sent - report.delivered - report.synced - report.failed} cls="text-slate-400" />
        </div>
      </div>

      {/* Mode breakdown */}
      {report.modeBreakdown.length > 0 && (
        <div>
          <p className="text-slate-500 mb-2 font-medium uppercase tracking-wider text-[10px]">Mode Usage</p>
          <div className="space-y-1.5">
            {report.modeBreakdown.map(({ mode, count, pct }) => {
              const info = MODES[mode] || MODES.HD_VIDEO;
              return (
                <div key={mode} className="flex items-center gap-2">
                  <span className={`w-16 shrink-0 ${info.text}`}>{info.icon} {info.label}</span>
                  <div className="flex-1 bg-slate-800 rounded-full h-1.5 overflow-hidden">
                    <div
                      className={`h-full rounded-full ${info.dot}`}
                      style={{ width: `${pct}%`, transition: 'width 0.5s ease' }}
                    />
                  </div>
                  <span className="text-slate-500 w-8 text-right">{pct}%</span>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Final network stats */}
      {(report.finalRtt != null || report.finalLoss != null) && (
        <div>
          <p className="text-slate-500 mb-2 font-medium uppercase tracking-wider text-[10px]">Network (at end of call)</p>
          <div className="grid grid-cols-3 gap-2">
            {report.finalRtt  != null && <MiniStat label="RTT"  value={`${report.finalRtt}ms`}  />}
            {report.finalLoss != null && <MiniStat label="Loss" value={`${report.finalLoss}%`}  />}
            <MiniStat
              label="Quality"
              value={report.finalQuality}
              cls={
                report.finalQuality === 'good' ? 'text-emerald-400' :
                report.finalQuality === 'fair' ? 'text-amber-400' : 'text-red-400'
              }
            />
          </div>
        </div>
      )}

      <p className="text-slate-600 text-[10px] font-mono">
        Generated {new Date(report.generatedAt).toLocaleTimeString()}
      </p>
    </div>
  );
}

function Stat({ label, value, cls = 'text-slate-200' }) {
  return (
    <div className="bg-slate-800/60 border border-slate-700/30 rounded-lg px-3 py-2 text-center">
      <div className={`font-bold text-base ${cls}`}>{value}</div>
      <div className="text-slate-500 text-[10px] mt-0.5">{label}</div>
    </div>
  );
}

function MiniStat({ label, value, cls = 'text-slate-300' }) {
  return (
    <div className="bg-slate-800/40 rounded-lg px-2 py-1.5 text-center">
      <div className={`font-semibold ${cls}`}>{value}</div>
      <div className="text-slate-600 text-[10px]">{label}</div>
    </div>
  );
}
