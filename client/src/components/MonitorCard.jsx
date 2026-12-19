import { useState } from 'react';
import { Link } from 'react-router-dom';
import {
  ArrowUpRight,
  Edit3,
  Loader2,
  Pause,
  Play,
  RefreshCw,
  Trash2,
} from 'lucide-react';

/**
 * Formats an ISO timestamp into a concise relative string (e.g., "14s ago", "5m ago").
 *
 * @param {string | null | undefined} isoString
 * @returns {string}
 */
function formatRelativeTime(isoString) {
  if (!isoString) return 'Never checked';
  const date = new Date(isoString);
  if (Number.isNaN(date.getTime())) return 'Unknown';

  const diffSeconds = Math.max(0, Math.floor((Date.now() - date.getTime()) / 1000));
  if (diffSeconds < 5) return 'Just now';
  if (diffSeconds < 60) return `${diffSeconds}s ago`;

  const diffMinutes = Math.floor(diffSeconds / 60);
  if (diffMinutes < 60) return `${diffMinutes}m ago`;

  const diffHours = Math.floor(diffMinutes / 60);
  if (diffHours < 24) return `${diffHours}h ago`;

  const diffDays = Math.floor(diffHours / 24);
  return `${diffDays}d ago`;
}

/**
 * Status visual token mapping.
 */
const STATUS_STYLES = {
  UP: {
    badge: 'border-emerald-500/30 bg-emerald-500/10 text-emerald-300',
    dot: 'bg-emerald-400',
    label: 'UP',
  },
  DOWN: {
    badge: 'border-rose-500/30 bg-rose-500/10 text-rose-300',
    dot: 'bg-rose-400',
    label: 'DOWN',
  },
  PENDING: {
    badge: 'border-amber-500/30 bg-amber-500/10 text-amber-300',
    dot: 'bg-amber-400',
    label: 'PENDING',
  },
};

/**
 * Card representing an individual API monitor with status, latency, and inline actions.
 *
 * @param {Object} props
 * @param {import('../services/api.js').Monitor} props.monitor
 * @param {boolean} [props.isChecking=false]
 * @param {boolean} [props.isToggling=false]
 * @param {boolean} [props.isDeleting=false]
 * @param {(monitor: import('../services/api.js').Monitor) => void} props.onCheckNow
 * @param {(monitor: import('../services/api.js').Monitor) => void} props.onEdit
 * @param {(monitor: import('../services/api.js').Monitor) => void} props.onToggleActive
 * @param {(monitor: import('../services/api.js').Monitor) => Promise<void> | void} props.onDelete
 */
export default function MonitorCard({
  monitor,
  isChecking = false,
  isToggling = false,
  isDeleting = false,
  onCheckNow,
  onEdit,
  onToggleActive,
  onDelete,
}) {
  const [confirmingDelete, setConfirmingDelete] = useState(false);

  const statusMeta = STATUS_STYLES[monitor.lastStatus] || STATUS_STYLES.PENDING;
  const formattedAbsoluteTime = monitor.lastCheckedAt
    ? new Date(monitor.lastCheckedAt).toLocaleString()
    : 'Not checked yet';

  const handleConfirmDelete = async () => {
    await onDelete(monitor);
    setConfirmingDelete(false);
  };

  return (
    <article
      className={`flex flex-col justify-between rounded-xl border bg-slate-900/95 p-5 shadow-sm transition-colors ${
        monitor.lastStatus === 'DOWN' && monitor.isActive
          ? 'border-rose-500/40'
          : 'border-slate-800 hover:border-slate-700'
      }`}
    >
      <div>
        {/* Header: Name + Status */}
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-2">
              <h2 className="truncate text-base font-semibold text-slate-100">
                <Link
                  to={`/monitors/${monitor._id}`}
                  className="inline-flex items-center gap-1 rounded hover:text-sky-400"
                >
                  <span className="truncate">{monitor.name}</span>
                  <ArrowUpRight className="h-4 w-4 shrink-0 text-slate-500" aria-hidden="true" />
                </Link>
              </h2>
            </div>
            <p
              className="mt-1 truncate font-mono text-xs text-slate-400"
              title={monitor.url}
            >
              {monitor.url}
            </p>
          </div>

          <div className="flex shrink-0 flex-col items-end gap-1.5">
            <span
              className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-xs font-semibold tracking-wide ${statusMeta.badge}`}
            >
              <span
                className={`h-2 w-2 rounded-full ${statusMeta.dot} ${
                  monitor.lastStatus === 'UP' && monitor.isActive ? 'animate-pulse' : ''
                }`}
                aria-hidden="true"
              />
              {statusMeta.label}
            </span>
            {!monitor.isActive && (
              <span className="rounded border border-slate-700 bg-slate-800 px-2 py-0.5 text-[11px] font-medium text-slate-400">
                Paused
              </span>
            )}
          </div>
        </div>

        {/* Metrics Grid */}
        <dl className="mt-4 grid grid-cols-3 gap-2 rounded-lg border border-slate-800/80 bg-slate-950/60 p-3">
          <div>
            <dt className="text-[11px] font-medium uppercase tracking-wider text-slate-500">
              Method
            </dt>
            <dd className="mt-0.5 font-mono text-xs font-semibold text-slate-200">
              {monitor.method} · {monitor.expectedStatus}
            </dd>
          </div>
          <div>
            <dt className="text-[11px] font-medium uppercase tracking-wider text-slate-500">
              Latency
            </dt>
            <dd className="mt-0.5 font-mono text-xs font-semibold tabular-nums text-slate-200">
              {monitor.lastLatencyMs !== null && monitor.lastLatencyMs !== undefined
                ? `${monitor.lastLatencyMs} ms`
                : '—'}
            </dd>
          </div>
          <div>
            <dt className="text-[11px] font-medium uppercase tracking-wider text-slate-500">
              Interval
            </dt>
            <dd className="mt-0.5 font-mono text-xs font-semibold tabular-nums text-slate-200">
              Every {monitor.intervalMinutes}m
            </dd>
          </div>
        </dl>
      </div>

      {/* Footer: Last Checked & Actions */}
      <div className="mt-4 border-t border-slate-800/80 pt-3">
        <div className="mb-3 flex items-center justify-between text-xs text-slate-400">
          <span>Last checked</span>
          <time
            dateTime={monitor.lastCheckedAt || undefined}
            title={formattedAbsoluteTime}
            className="font-mono tabular-nums text-slate-300"
          >
            {formatRelativeTime(monitor.lastCheckedAt)}
          </time>
        </div>

        {confirmingDelete ? (
          <div
            role="group"
            aria-label={`Confirm deletion of ${monitor.name}`}
            className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-rose-500/30 bg-rose-950/30 p-2"
          >
            <span className="text-xs font-medium text-rose-200">Delete monitor?</span>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setConfirmingDelete(false)}
                disabled={isDeleting}
                className="min-h-[44px] rounded-lg border border-slate-700 bg-slate-800 px-3 text-xs font-medium text-slate-200 transition-colors hover:bg-slate-700 disabled:opacity-50"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleConfirmDelete}
                disabled={isDeleting}
                className="inline-flex min-h-[44px] items-center gap-1.5 rounded-lg bg-rose-600 px-3 text-xs font-semibold text-white transition-colors hover:bg-rose-500 disabled:opacity-50"
              >
                {isDeleting && <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />}
                Confirm
              </button>
            </div>
          </div>
        ) : (
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => onCheckNow(monitor)}
              disabled={isChecking || isDeleting}
              aria-label={`Check ${monitor.name} now`}
              className="inline-flex min-h-[44px] flex-1 items-center justify-center gap-1.5 rounded-lg border border-sky-500/30 bg-sky-500/10 px-3 text-xs font-semibold text-sky-300 transition-colors hover:bg-sky-500/20 disabled:cursor-not-allowed disabled:opacity-50"
            >
              {isChecking ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
              ) : (
                <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
              )}
              <span>{isChecking ? 'Checking…' : 'Check Now'}</span>
            </button>

            <button
              type="button"
              onClick={() => onToggleActive(monitor)}
              disabled={isToggling || isDeleting}
              aria-label={monitor.isActive ? `Pause ${monitor.name}` : `Resume ${monitor.name}`}
              title={monitor.isActive ? 'Pause scheduled checks' : 'Resume scheduled checks'}
              className="inline-flex min-h-[44px] min-w-[44px] items-center justify-center gap-1 rounded-lg border border-slate-700 bg-slate-800/80 px-3 text-xs font-medium text-slate-200 transition-colors hover:border-slate-600 hover:bg-slate-800 disabled:opacity-50"
            >
              {isToggling ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
              ) : monitor.isActive ? (
                <Pause className="h-3.5 w-3.5 text-amber-300" aria-hidden="true" />
              ) : (
                <Play className="h-3.5 w-3.5 text-emerald-300" aria-hidden="true" />
              )}
              <span className="sr-only sm:not-sr-only">
                {monitor.isActive ? 'Pause' : 'Resume'}
              </span>
            </button>

            <button
              type="button"
              onClick={() => onEdit(monitor)}
              disabled={isDeleting}
              aria-label={`Edit ${monitor.name}`}
              title="Edit monitor"
              className="inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-lg border border-slate-700 bg-slate-800/80 px-3 text-xs font-medium text-slate-200 transition-colors hover:border-slate-600 hover:bg-slate-800 disabled:opacity-50"
            >
              <Edit3 className="h-4 w-4" aria-hidden="true" />
            </button>

            <button
              type="button"
              onClick={() => setConfirmingDelete(true)}
              disabled={isDeleting}
              aria-label={`Delete ${monitor.name}`}
              title="Delete monitor"
              className="inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-lg border border-slate-700 bg-slate-800/80 px-3 text-xs font-medium text-rose-300 transition-colors hover:border-rose-500/40 hover:bg-rose-950/50 disabled:opacity-50"
            >
              <Trash2 className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>
        )}
      </div>
    </article>
  );
}
