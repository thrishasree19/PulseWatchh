import { useCallback, useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import {
  Activity,
  AlertCircle,
  ArrowLeft,
  CheckCircle2,
  Clock,
  Edit3,
  ExternalLink,
  Gauge,
  Loader2,
  Pause,
  Play,
  RefreshCw,
  Trash2,
} from 'lucide-react';
import {
  deleteMonitor,
  getMonitor,
  getMonitorLogs,
  triggerCheck,
  updateMonitor,
} from '../services/api.js';
import LatencyChart from '../components/LatencyChart.jsx';
import CheckHistoryTable from '../components/CheckHistoryTable.jsx';
import MonitorFormModal from '../components/MonitorFormModal.jsx';

const STATUS_BADGE = {
  UP: 'border-emerald-500/30 bg-emerald-500/10 text-emerald-300',
  DOWN: 'border-rose-500/30 bg-rose-500/10 text-rose-300',
  PENDING: 'border-amber-500/30 bg-amber-500/10 text-amber-300',
};

/**
 * Detailed monitor observability view displaying 24h KPIs,
 * latency trend chart, check history table, and inline management controls.
 */
export default function MonitorDetail() {
  const { id } = useParams();
  const navigate = useNavigate();

  const [monitor, setMonitor] = useState(null);
  const [stats24h, setStats24h] = useState({
    totalChecks: 0,
    uptimePercent: null,
    avgLatencyMs: null,
  });
  const [logs, setLogs] = useState([]);
  const [isLoading, setIsLoading] = useState(true);
  const [isChecking, setIsChecking] = useState(false);
  const [isToggling, setIsToggling] = useState(false);
  const [isDeleting, setIsDeleting] = useState(false);
  const [confirmingDelete, setConfirmingDelete] = useState(false);
  const [isEditOpen, setIsEditOpen] = useState(false);
  const [error, setError] = useState('');
  const [announcement, setAnnouncement] = useState('');

  const announce = useCallback((message) => {
    setAnnouncement('');
    requestAnimationFrame(() => {
      setAnnouncement(message);
    });
  }, []);

  const loadMonitorData = useCallback(
    async ({ silent = false } = {}) => {
      if (!id) return;
      if (!silent) setIsLoading(true);
      setError('');

      try {
        const [detailRes, logsRes] = await Promise.all([
          getMonitor(id),
          getMonitorLogs(id, 50),
        ]);
        setMonitor(detailRes.monitor);
        setStats24h(
          detailRes.stats24h || {
            totalChecks: 0,
            uptimePercent: null,
            avgLatencyMs: null,
          }
        );
        setLogs(Array.isArray(logsRes) ? logsRes : []);
      } catch (err) {
        setError(err?.message || 'Unable to load monitor details.');
      } finally {
        setIsLoading(false);
      }
    },
    [id]
  );

  useEffect(() => {
    loadMonitorData({ silent: false });
  }, [loadMonitorData]);

  useEffect(() => {
    const timer = setInterval(() => {
      loadMonitorData({ silent: true });
    }, 30000);
    return () => clearInterval(timer);
  }, [loadMonitorData]);

  const handleCheckNow = async () => {
    if (!monitor) return;
    setIsChecking(true);
    setError('');

    try {
      const { monitor: updatedMonitor, log } = await triggerCheck(monitor._id);
      setMonitor(updatedMonitor);
      await loadMonitorData({ silent: true });
      const latencyText =
        log?.latencyMs !== null && log?.latencyMs !== undefined
          ? ` in ${log.latencyMs} milliseconds`
          : '';
      announce(
        `Check completed for ${updatedMonitor.name}: status ${updatedMonitor.lastStatus}${latencyText}.`
      );
    } catch (err) {
      setError(err?.message || 'Manual check failed.');
      announce('Manual check failed.');
    } finally {
      setIsChecking(false);
    }
  };

  const handleEditSubmit = async (payload) => {
    if (!monitor) return;
    const updated = await updateMonitor(monitor._id, payload);
    setMonitor(updated);
    setIsEditOpen(false);
    await loadMonitorData({ silent: true });
    announce(`Saved changes for ${updated.name}.`);
  };

  const handleToggleActive = async () => {
    if (!monitor) return;
    setIsToggling(true);
    setError('');

    try {
      const updated = await updateMonitor(monitor._id, {
        isActive: !monitor.isActive,
      });
      setMonitor(updated);
      announce(
        `Monitor ${updated.name} ${updated.isActive ? 'resumed' : 'paused'}.`
      );
    } catch (err) {
      setError(err?.message || 'Failed to update monitor state.');
    } finally {
      setIsToggling(false);
    }
  };

  const handleDelete = async () => {
    if (!monitor) return;
    setIsDeleting(true);
    setError('');

    try {
      await deleteMonitor(monitor._id);
      navigate('/', { replace: true });
    } catch (err) {
      setError(err?.message || 'Failed to delete monitor.');
      setIsDeleting(false);
      setConfirmingDelete(false);
    }
  };

  if (isLoading) {
    return (
      <div className="space-y-6" aria-busy="true" aria-label="Loading monitor details">
        <div className="h-10 w-40 animate-pulse rounded-lg bg-slate-900" />
        <div className="h-32 animate-pulse rounded-xl border border-slate-800 bg-slate-900/90" />
        <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
          {[1, 2, 3, 4].map((i) => (
            <div
              key={i}
              className="h-24 animate-pulse rounded-xl border border-slate-800 bg-slate-900/90"
            />
          ))}
        </div>
        <div className="h-72 animate-pulse rounded-xl border border-slate-800 bg-slate-900/90" />
      </div>
    );
  }

  if (!monitor) {
    return (
      <div className="space-y-4">
        <Link
          to="/"
          className="inline-flex min-h-[44px] items-center gap-2 rounded-lg px-2 text-sm font-medium text-slate-300 hover:text-sky-300"
        >
          <ArrowLeft className="h-4 w-4" aria-hidden="true" />
          <span>Back to Dashboard</span>
        </Link>

        <section
          role="alert"
          className="rounded-2xl border border-rose-500/40 bg-rose-950/30 p-8 text-center"
        >
          <AlertCircle className="mx-auto h-10 w-10 text-rose-400" aria-hidden="true" />
          <h1 className="mt-3 text-xl font-semibold text-slate-100">
            Monitor Unavailable
          </h1>
          <p className="mt-1.5 text-sm text-rose-200">
            {error || 'The requested monitor could not be found.'}
          </p>
          <Link
            to="/"
            className="mt-5 inline-flex min-h-[44px] items-center rounded-xl bg-sky-600 px-5 text-sm font-semibold text-white hover:bg-sky-500"
          >
            Return to Dashboard
          </Link>
        </section>
      </div>
    );
  }

  const badgeStyle = STATUS_BADGE[monitor.lastStatus] || STATUS_BADGE.PENDING;

  return (
    <div className="space-y-6">
      <div aria-live="polite" className="visually-hidden">
        {announcement}
      </div>

      {/* Back Navigation */}
      <div>
        <Link
          to="/"
          className="inline-flex min-h-[44px] items-center gap-2 rounded-lg pr-3 text-sm font-medium text-slate-300 transition-colors hover:text-sky-300"
        >
          <ArrowLeft className="h-4 w-4" aria-hidden="true" />
          <span>Back to Dashboard</span>
        </Link>
      </div>

      {error && (
        <div
          role="alert"
          className="flex items-center gap-2.5 rounded-xl border border-rose-500/40 bg-rose-950/40 px-4 py-3 text-sm text-rose-200"
        >
          <AlertCircle className="h-4 w-4 shrink-0 text-rose-400" aria-hidden="true" />
          <span>{error}</span>
        </div>
      )}

      {/* Monitor Header Card */}
      <section className="rounded-xl border border-slate-800 bg-slate-900/95 p-5 sm:p-6">
        <div className="flex flex-col justify-between gap-4 lg:flex-row lg:items-start">
          <div className="min-w-0 space-y-2">
            <div className="flex flex-wrap items-center gap-2.5">
              <h1 className="text-2xl font-bold tracking-tight text-slate-100">
                {monitor.name}
              </h1>
              <span
                className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-xs font-semibold ${badgeStyle}`}
              >
                {monitor.lastStatus}
              </span>
              {!monitor.isActive && (
                <span className="rounded-full border border-slate-700 bg-slate-800 px-2.5 py-0.5 text-xs font-medium text-slate-300">
                  Paused
                </span>
              )}
            </div>

            <a
              href={monitor.url}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex max-w-full items-center gap-1.5 break-all font-mono text-sm text-sky-400 hover:text-sky-300 hover:underline"
            >
              <span>{monitor.url}</span>
              <ExternalLink className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            </a>

            <dl className="flex flex-wrap items-center gap-x-6 gap-y-2 pt-2 text-xs text-slate-400">
              <div className="flex items-center gap-1.5">
                <dt className="text-slate-500">Method:</dt>
                <dd className="font-mono font-semibold text-slate-200">
                  {monitor.method}
                </dd>
              </div>
              <div className="flex items-center gap-1.5">
                <dt className="text-slate-500">Expected Status:</dt>
                <dd className="font-mono font-semibold tabular-nums text-slate-200">
                  {monitor.expectedStatus}
                </dd>
              </div>
              <div className="flex items-center gap-1.5">
                <dt className="text-slate-500">Interval:</dt>
                <dd className="font-mono font-semibold tabular-nums text-slate-200">
                  Every {monitor.intervalMinutes}m
                </dd>
              </div>
              <div className="flex items-center gap-1.5">
                <dt className="text-slate-500">Timeout:</dt>
                <dd className="font-mono font-semibold tabular-nums text-slate-200">
                  {monitor.timeoutMs} ms
                </dd>
              </div>
            </dl>
          </div>

          {/* Action Buttons */}
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={handleCheckNow}
              disabled={isChecking || isDeleting}
              className="inline-flex min-h-[44px] items-center gap-2 rounded-xl bg-sky-600 px-4 text-sm font-semibold text-white transition-colors hover:bg-sky-500 disabled:opacity-60"
            >
              {isChecking ? (
                <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
              ) : (
                <RefreshCw className="h-4 w-4" aria-hidden="true" />
              )}
              <span>{isChecking ? 'Checking…' : 'Check Now'}</span>
            </button>

            <button
              type="button"
              onClick={handleToggleActive}
              disabled={isToggling || isDeleting}
              className="inline-flex min-h-[44px] items-center gap-2 rounded-xl border border-slate-700 bg-slate-800 px-4 text-sm font-medium text-slate-200 transition-colors hover:bg-slate-700 disabled:opacity-60"
            >
              {isToggling ? (
                <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
              ) : monitor.isActive ? (
                <Pause className="h-4 w-4 text-amber-300" aria-hidden="true" />
              ) : (
                <Play className="h-4 w-4 text-emerald-300" aria-hidden="true" />
              )}
              <span>{monitor.isActive ? 'Pause' : 'Resume'}</span>
            </button>

            <button
              type="button"
              onClick={() => setIsEditOpen(true)}
              disabled={isDeleting}
              className="inline-flex min-h-[44px] items-center gap-2 rounded-xl border border-slate-700 bg-slate-800 px-4 text-sm font-medium text-slate-200 transition-colors hover:bg-slate-700 disabled:opacity-60"
            >
              <Edit3 className="h-4 w-4" aria-hidden="true" />
              <span>Edit</span>
            </button>

            {confirmingDelete ? (
              <div
                role="group"
                aria-label="Confirm monitor deletion"
                className="flex items-center gap-2 rounded-xl border border-rose-500/40 bg-rose-950/40 p-1"
              >
                <button
                  type="button"
                  onClick={() => setConfirmingDelete(false)}
                  disabled={isDeleting}
                  className="min-h-[44px] rounded-lg px-3 text-xs font-medium text-slate-200 hover:bg-slate-800"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={handleDelete}
                  disabled={isDeleting}
                  className="inline-flex min-h-[44px] items-center gap-1.5 rounded-lg bg-rose-600 px-3 text-xs font-semibold text-white hover:bg-rose-500 disabled:opacity-60"
                >
                  {isDeleting && (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                  )}
                  <span>Confirm Delete</span>
                </button>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => setConfirmingDelete(true)}
                className="inline-flex min-h-[44px] items-center gap-2 rounded-xl border border-rose-500/30 bg-rose-950/30 px-4 text-sm font-medium text-rose-300 transition-colors hover:bg-rose-950/60"
              >
                <Trash2 className="h-4 w-4" aria-hidden="true" />
                <span>Delete</span>
              </button>
            )}
          </div>
        </div>
      </section>

      {/* 24h KPI Metric Cards */}
      <section
        aria-label="24-hour performance metrics"
        className="grid grid-cols-2 gap-3 lg:grid-cols-4 lg:gap-4"
      >
        <div className="rounded-xl border border-slate-800 bg-slate-900/90 p-4">
          <div className="flex items-center justify-between text-xs font-medium uppercase tracking-wider text-slate-400">
            <span>Current Status</span>
            <Activity className="h-4 w-4 text-sky-400" aria-hidden="true" />
          </div>
          <p className="mt-2 font-mono text-2xl font-semibold text-slate-100">
            {monitor.lastStatus}
          </p>
        </div>

        <div className="rounded-xl border border-slate-800 bg-slate-900/90 p-4">
          <div className="flex items-center justify-between text-xs font-medium uppercase tracking-wider text-slate-400">
            <span>24h Uptime</span>
            <CheckCircle2 className="h-4 w-4 text-emerald-400" aria-hidden="true" />
          </div>
          <p className="mt-2 font-mono text-2xl font-semibold tabular-nums text-slate-100">
            {stats24h.uptimePercent !== null && stats24h.uptimePercent !== undefined
              ? `${stats24h.uptimePercent}%`
              : '—'}
          </p>
        </div>

        <div className="rounded-xl border border-slate-800 bg-slate-900/90 p-4">
          <div className="flex items-center justify-between text-xs font-medium uppercase tracking-wider text-slate-400">
            <span>Avg Latency (24h)</span>
            <Gauge className="h-4 w-4 text-sky-400" aria-hidden="true" />
          </div>
          <p className="mt-2 font-mono text-2xl font-semibold tabular-nums text-slate-100">
            {stats24h.avgLatencyMs !== null && stats24h.avgLatencyMs !== undefined
              ? `${stats24h.avgLatencyMs} ms`
              : '—'}
          </p>
        </div>

        <div className="rounded-xl border border-slate-800 bg-slate-900/90 p-4">
          <div className="flex items-center justify-between text-xs font-medium uppercase tracking-wider text-slate-400">
            <span>Total Checks (24h)</span>
            <Clock className="h-4 w-4 text-amber-400" aria-hidden="true" />
          </div>
          <p className="mt-2 font-mono text-2xl font-semibold tabular-nums text-slate-100">
            {stats24h.totalChecks ?? 0}
          </p>
        </div>
      </section>

      {/* Latency Trend Chart */}
      <LatencyChart logs={logs} isLoading={isLoading} />

      {/* Semantic Responsive Check History Table */}
      <CheckHistoryTable logs={logs} isLoading={isLoading} />

      {/* Edit Monitor Native Modal */}
      <MonitorFormModal
        isOpen={isEditOpen}
        initialMonitor={monitor}
        onClose={() => setIsEditOpen(false)}
        onSubmit={handleEditSubmit}
      />
    </div>
  );
}
