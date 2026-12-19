import { useMemo } from 'react';
import {
  Area,
  AreaChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { Activity } from 'lucide-react';

/**
 * Formats an ISO timestamp into short HH:MM:SS axis label.
 *
 * @param {string} isoString
 * @returns {string}
 */
function formatAxisTime(isoString) {
  const date = new Date(isoString);
  if (Number.isNaN(date.getTime())) return '';
  return date.toLocaleTimeString([], {
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  });
}

/**
 * Custom accessible dark tooltip for latency data points.
 *
 * @param {Object} props
 */
function LatencyTooltip({ active, payload }) {
  if (!active || !payload || payload.length === 0) return null;
  const point = payload[0]?.payload;
  if (!point) return null;

  const isUp = point.status === 'UP';

  return (
    <div className="rounded-lg border border-slate-700 bg-slate-950/95 px-3.5 py-2.5 text-xs shadow-xl">
      <p className="font-mono text-slate-400">{point.fullTime}</p>
      <div className="mt-1.5 flex items-center justify-between gap-4">
        <span className="font-medium text-slate-300">Latency:</span>
        <span className="font-mono font-semibold tabular-nums text-sky-300">
          {point.latencyMs !== null && point.latencyMs !== undefined
            ? `${point.latencyMs} ms`
            : 'N/A'}
        </span>
      </div>
      <div className="mt-1 flex items-center justify-between gap-4">
        <span className="font-medium text-slate-300">Status:</span>
        <span
          className={`font-mono font-semibold ${
            isUp ? 'text-emerald-400' : 'text-rose-400'
          }`}
        >
          {point.status}
          {point.statusCode ? ` (${point.statusCode})` : ''}
        </span>
      </div>
    </div>
  );
}

/**
 * Chronological latency area chart using Recharts inside an accessible `<figure>`.
 *
 * @param {Object} props
 * @param {import('../services/api.js').CheckLog[]} [props.logs=[]]
 * @param {boolean} [props.isLoading=false]
 */
export default function LatencyChart({ logs = [], isLoading = false }) {
  const { chartData, stats } = useMemo(() => {
    if (!Array.isArray(logs) || logs.length === 0) {
      return { chartData: [], stats: null };
    }

    // Reverse logs without mutating prop so oldest -> newest left -> right
    const chronological = [...logs].reverse().map((log) => ({
      id: log._id,
      timeLabel: formatAxisTime(log.checkedAt),
      fullTime: new Date(log.checkedAt).toLocaleString(),
      latencyMs: typeof log.latencyMs === 'number' ? log.latencyMs : null,
      status: log.status,
      statusCode: log.statusCode,
    }));

    const numericLatencies = chronological
      .map((item) => item.latencyMs)
      .filter((val) => typeof val === 'number');

    if (numericLatencies.length === 0) {
      return { chartData: chronological, stats: null };
    }

    const min = Math.min(...numericLatencies);
    const max = Math.max(...numericLatencies);
    const avg = Math.round(
      numericLatencies.reduce((acc, v) => acc + v, 0) / numericLatencies.length
    );

    return {
      chartData: chronological,
      stats: { min, max, avg, count: chronological.length },
    };
  }, [logs]);

  if (isLoading) {
    return (
      <section className="rounded-xl border border-slate-800 bg-slate-900/90 p-5">
        <div className="h-5 w-44 animate-pulse rounded bg-slate-800" />
        <div className="mt-4 h-64 animate-pulse rounded-lg bg-slate-950/60" />
      </section>
    );
  }

  return (
    <section
      aria-label="Response latency chart"
      className="rounded-xl border border-slate-800 bg-slate-900/90 p-5"
    >
      <figure>
        <div className="mb-4 flex flex-wrap items-baseline justify-between gap-2">
          <div>
            <h2 className="text-base font-semibold text-slate-100">
              Response Latency Trend
            </h2>
            <figcaption className="mt-0.5 text-xs text-slate-400">
              {stats
                ? `Showing ${stats.count} recent checks (min ${stats.min} ms, avg ${stats.avg} ms, max ${stats.max} ms).`
                : 'Chronological latency measurements in milliseconds.'}
            </figcaption>
          </div>
          {stats && (
            <div className="flex items-center gap-4 font-mono text-xs tabular-nums text-slate-300">
              <span>
                Min: <strong className="text-emerald-300">{stats.min}ms</strong>
              </span>
              <span>
                Avg: <strong className="text-sky-300">{stats.avg}ms</strong>
              </span>
              <span>
                Max: <strong className="text-amber-300">{stats.max}ms</strong>
              </span>
            </div>
          )}
        </div>

        {chartData.length === 0 ? (
          <div className="flex h-64 flex-col items-center justify-center rounded-lg border border-dashed border-slate-800 bg-slate-950/50 px-4 text-center">
            <Activity className="h-8 w-8 text-slate-600" aria-hidden="true" />
            <p className="mt-2 text-sm font-medium text-slate-300">
              No latency data recorded yet
            </p>
            <p className="mt-1 text-xs text-slate-500">
              Trigger a manual check or wait for the next scheduled interval to plot response times.
            </p>
          </div>
        ) : (
          <div className="h-64 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart
                data={chartData}
                margin={{ top: 8, right: 12, left: 0, bottom: 4 }}
              >
                <defs>
                  <linearGradient id="pulsewatchLatencyFill" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#38bdf8" stopOpacity={0.35} />
                    <stop offset="95%" stopColor="#38bdf8" stopOpacity={0.02} />
                  </linearGradient>
                </defs>
                <CartesianGrid strokeDasharray="3 3" stroke="#1e293b" vertical={false} />
                <XAxis
                  dataKey="timeLabel"
                  stroke="#64748b"
                  tick={{ fill: '#94a3b8', fontSize: 11 }}
                  tickLine={false}
                  axisLine={{ stroke: '#1e293b' }}
                  minTickGap={28}
                />
                <YAxis
                  stroke="#64748b"
                  tick={{ fill: '#94a3b8', fontSize: 11 }}
                  tickLine={false}
                  axisLine={false}
                  unit="ms"
                  width={54}
                />
                <Tooltip content={<LatencyTooltip />} />
                <Area
                  type="monotone"
                  dataKey="latencyMs"
                  name="Latency (ms)"
                  stroke="#38bdf8"
                  strokeWidth={2}
                  fill="url(#pulsewatchLatencyFill)"
                  connectNulls
                  activeDot={{ r: 5, fill: '#38bdf8', stroke: '#0f172a', strokeWidth: 2 }}
                />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        )}
      </figure>
    </section>
  );
}
