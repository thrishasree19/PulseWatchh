import { useCallback, useEffect, useState } from 'react';
import {
  AlertCircle,
  Plus,
  Radio,
  RefreshCw,
  ServerCrash,
} from 'lucide-react';
import {
  createMonitor,
  deleteMonitor,
  listMonitors,
  triggerCheck,
  updateMonitor,
} from '../services/api.js';
import SummaryBar from '../components/SummaryBar.jsx';
import MonitorCard from '../components/MonitorCard.jsx';
import MonitorFormModal from '../components/MonitorFormModal.jsx';

const STATUS_FILTERS = [
  { value: 'ALL', label: 'All' },
  { value: 'UP', label: 'UP' },
  { value: 'DOWN', label: 'DOWN' },
  { value: 'PENDING', label: 'PENDING' },
];

const AUTO_REFRESH_MS = 30000;

/**
 * Primary PulseWatch observability dashboard page.
 * Displays aggregate KPI summary, status filter controls, auto-refresh,
 * monitor grid, and create/edit modal.
 */
export default function Dashboard() {
  const [monitors, setMonitors] = useState([]);
  const [summary, setSummary] = useState({
    total: 0,
    up: 0,
    down: 0,
    pending: 0,
  });
  const [statusFilter, setStatusFilter] = useState('ALL');
  const [isLoading, setIsLoading] = useState(true);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [autoRefreshEnabled, setAutoRefreshEnabled] = useState(true);
  const [lastUpdatedAt, setLastUpdatedAt] = useState(null);
  const [error, setError] = useState('');
  const [announcement, setAnnouncement] = useState('');

  // Modal state
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingMonitor, setEditingMonitor] = useState(null);

  // Per-card async operation tracking
  const [checkingIds, setCheckingIds] = useState(() => new Set());
  const [togglingIds, setTogglingIds] = useState(() => new Set());
  const [deletingIds, setDeletingIds] = useState(() => new Set());

  const announce = useCallback((message) => {
    setAnnouncement('');
    requestAnimationFrame(() => {
      setAnnouncement(message);
    });
  }, []);

  const fetchMonitors = useCallback(
    async ({ silent = false } = {}) => {
      if (!silent) {
        setIsLoading(true);
      } else {
        setIsRefreshing(true);
      }
      setError('');

      try {
        const data = await listMonitors(statusFilter);
        setMonitors(Array.isArray(data?.monitors) ? data.monitors : []);
        setSummary(
          data?.summary || { total: 0, up: 0, down: 0, pending: 0 }
        );
        setLastUpdatedAt(new Date());
      } catch (err) {
        setError(err?.message || 'Failed to load monitors.');
      } finally {
        setIsLoading(false);
        setIsRefreshing(false);
      }
    },
    [statusFilter]
  );

  // Initial load & filter changes
  useEffect(() => {
    fetchMonitors({ silent: false });
  }, [fetchMonitors]);

  // 30s auto-refresh loop
  useEffect(() => {
    if (!autoRefreshEnabled) return undefined;
    const intervalId = setInterval(() => {
      fetchMonitors({ silent: true });
    }, AUTO_REFRESH_MS);

    return () => clearInterval(intervalId);
  }, [autoRefreshEnabled, fetchMonitors]);

  const handleManualRefresh = async () => {
    await fetchMonitors({ silent: true });
    announce('Monitors refreshed.');
  };

  const handleOpenCreateModal = () => {
    setEditingMonitor(null);
    setIsModalOpen(true);
  };

  const handleOpenEditModal = (monitor) => {
    setEditingMonitor(monitor);
    setIsModalOpen(true);
  };

  const handleCloseModal = () => {
    setIsModalOpen(false);
    setEditingMonitor(null);
  };

  const handleModalSubmit = async (payload) => {
    if (editingMonitor?._id) {
      const updated = await updateMonitor(editingMonitor._id, payload);
      setIsModalOpen(false);
      setEditingMonitor(null);
      await fetchMonitors({ silent: true });
      announce(`Updated monitor ${updated.name}.`);
    } else {
      const created = await createMonitor(payload);
      setIsModalOpen(false);
      setEditingMonitor(null);
      await fetchMonitors({ silent: true });
      announce(`Created monitor ${created.name}.`);
    }
  };

  const handleCheckNow = async (monitor) => {
    setCheckingIds((prev) => new Set(prev).add(monitor._id));
    setError('');

    try {
      const { monitor: updatedMonitor, log } = await triggerCheck(monitor._id);
      await fetchMonitors({ silent: true });
      const latencyText =
        log?.latencyMs !== null && log?.latencyMs !== undefined
          ? ` in ${log.latencyMs} milliseconds`
          : '';
      announce(
        `Check completed for ${updatedMonitor.name}: status ${updatedMonitor.lastStatus}${latencyText}.`
      );
    } catch (err) {
      setError(
        `Manual check failed for ${monitor.name}: ${err?.message || 'Unknown error'}`
      );
      announce(`Check failed for ${monitor.name}.`);
    } finally {
      setCheckingIds((prev) => {
        const next = new Set(prev);
        next.delete(monitor._id);
        return next;
      });
    }
  };

  const handleToggleActive = async (monitor) => {
    setTogglingIds((prev) => new Set(prev).add(monitor._id));
    setError('');

    try {
      const updated = await updateMonitor(monitor._id, {
        isActive: !monitor.isActive,
      });
      await fetchMonitors({ silent: true });
      announce(
        `Monitor ${updated.name} ${updated.isActive ? 'resumed' : 'paused'}.`
      );
    } catch (err) {
      setError(
        `Failed to update ${monitor.name}: ${err?.message || 'Unknown error'}`
      );
    } finally {
      setTogglingIds((prev) => {
        const next = new Set(prev);
        next.delete(monitor._id);
        return next;
      });
    }
  };

  const handleDeleteMonitor = async (monitor) => {
    setDeletingIds((prev) => new Set(prev).add(monitor._id));
    setError('');

    try {
      await deleteMonitor(monitor._id);
      await fetchMonitors({ silent: true });
      announce(`Deleted monitor ${monitor.name}.`);
    } catch (err) {
      setError(
        `Failed to delete ${monitor.name}: ${err?.message || 'Unknown error'}`
      );
    } finally {
      setDeletingIds((prev) => {
        const next = new Set(prev);
        next.delete(monitor._id);
        return next;
      });
    }
  };

  return (
    <div className="space-y-6">
      {/* Screen-reader live status announcer */}
      <div aria-live="polite" className="visually-hidden">
        {announcement}
      </div>

      {/* Top Heading + Primary Action */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-100 sm:text-3xl">
            System Monitors
          </h1>
          <p className="mt-1 text-sm text-slate-400">
            Real-time endpoint availability, response latency, and automated check schedules.
          </p>
        </div>

        <button
          type="button"
          onClick={handleOpenCreateModal}
          className="inline-flex min-h-[44px] items-center gap-2 rounded-xl bg-sky-600 px-4 text-sm font-semibold text-white shadow-sm transition-colors hover:bg-sky-500"
        >
          <Plus className="h-4 w-4" aria-hidden="true" />
          <span>Add Monitor</span>
        </button>
      </div>

      {/* Aggregate KPI Summary */}
      <SummaryBar
        summary={summary}
        activeFilter={statusFilter}
        onFilterChange={setStatusFilter}
        isLoading={isLoading}
      />

      {/* Filter Tabs + Auto-refresh Controls */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-800/90 bg-slate-900/70 p-3">
        <div
          role="group"
          aria-label="Filter monitors by status"
          className="flex flex-wrap items-center gap-1.5"
        >
          {STATUS_FILTERS.map((filter) => {
            const isActive = statusFilter === filter.value;
            return (
              <button
                key={filter.value}
                type="button"
                aria-pressed={isActive}
                onClick={() => setStatusFilter(filter.value)}
                className={`min-h-[44px] rounded-lg px-3.5 text-xs font-semibold tracking-wide transition-colors ${
                  isActive
                    ? 'bg-sky-600 text-white shadow-sm'
                    : 'bg-slate-950/60 text-slate-300 hover:bg-slate-800 hover:text-slate-100'
                }`}
              >
                {filter.label}
              </button>
            );
          })}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setAutoRefreshEnabled((prev) => !prev)}
            aria-pressed={autoRefreshEnabled}
            className={`inline-flex min-h-[44px] items-center gap-2 rounded-lg border px-3 text-xs font-medium transition-colors ${
              autoRefreshEnabled
                ? 'border-emerald-500/30 bg-emerald-500/10 text-emerald-300'
                : 'border-slate-700 bg-slate-950/60 text-slate-400 hover:text-slate-200'
            }`}
          >
            <Radio
              className={`h-3.5 w-3.5 ${autoRefreshEnabled ? 'animate-pulse' : ''}`}
              aria-hidden="true"
            />
            <span>
              {autoRefreshEnabled ? 'Auto-refresh: 30s' : 'Auto-refresh: Off'}
            </span>
          </button>

          <button
            type="button"
            onClick={handleManualRefresh}
            disabled={isRefreshing || isLoading}
            className="inline-flex min-h-[44px] items-center gap-2 rounded-lg border border-slate-700 bg-slate-800/80 px-3.5 text-xs font-semibold text-slate-200 transition-colors hover:bg-slate-700 disabled:opacity-50"
          >
            <RefreshCw
              className={`h-3.5 w-3.5 ${isRefreshing ? 'animate-spin' : ''}`}
              aria-hidden="true"
            />
            <span>Refresh</span>
          </button>

          {lastUpdatedAt && (
            <span className="hidden font-mono text-[11px] tabular-nums text-slate-500 sm:inline">
              Synced {lastUpdatedAt.toLocaleTimeString()}
            </span>
          )}
        </div>
      </div>

      {/* Error Banner */}
      {error && (
        <div
          role="alert"
          className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-rose-500/40 bg-rose-950/40 px-4 py-3 text-sm text-rose-200"
        >
          <div className="flex items-center gap-2.5">
            <AlertCircle className="h-4 w-4 shrink-0 text-rose-400" aria-hidden="true" />
            <span>{error}</span>
          </div>
          <button
            type="button"
            onClick={() => fetchMonitors({ silent: false })}
            className="min-h-[44px] rounded-lg border border-rose-500/40 bg-rose-900/40 px-3 text-xs font-semibold text-rose-100 hover:bg-rose-900/60"
          >
            Retry
          </button>
        </div>
      )}

      {/* Monitors Grid / Loading / Empty States */}
      {isLoading ? (
        <div
          aria-busy="true"
          aria-label="Loading monitors"
          className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3"
        >
          {[1, 2, 3].map((slot) => (
            <div
              key={slot}
              className="h-60 animate-pulse rounded-xl border border-slate-800 bg-slate-900/80 p-5"
            />
          ))}
        </div>
      ) : monitors.length === 0 ? (
        <section className="flex flex-col items-center justify-center rounded-2xl border border-dashed border-slate-800 bg-slate-900/50 px-6 py-16 text-center">
          <ServerCrash className="h-10 w-10 text-slate-600" aria-hidden="true" />
          <h2 className="mt-4 text-lg font-semibold text-slate-200">
            {statusFilter === 'ALL'
              ? 'No monitors configured yet'
              : `No monitors with status ${statusFilter}`}
          </h2>
          <p className="mt-1.5 max-w-md text-sm text-slate-400">
            {statusFilter === 'ALL'
              ? 'Add your first API endpoint to begin tracking uptime, HTTP status codes, and response latency.'
              : 'Try switching the status filter to view all configured monitors.'}
          </p>
          <div className="mt-5 flex flex-wrap items-center justify-center gap-3">
            {statusFilter !== 'ALL' && (
              <button
                type="button"
                onClick={() => setStatusFilter('ALL')}
                className="min-h-[44px] rounded-xl border border-slate-700 bg-slate-800 px-4 text-sm font-medium text-slate-200 hover:bg-slate-700"
              >
                Show All Monitors
              </button>
            )}
            <button
              type="button"
              onClick={handleOpenCreateModal}
              className="inline-flex min-h-[44px] items-center gap-2 rounded-xl bg-sky-600 px-4 text-sm font-semibold text-white hover:bg-sky-500"
            >
              <Plus className="h-4 w-4" aria-hidden="true" />
              <span>Add Monitor</span>
            </button>
          </div>
        </section>
      ) : (
        <section
          aria-label="Monitors list"
          className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3"
        >
          {monitors.map((monitor) => (
            <MonitorCard
              key={monitor._id}
              monitor={monitor}
              isChecking={checkingIds.has(monitor._id)}
              isToggling={togglingIds.has(monitor._id)}
              isDeleting={deletingIds.has(monitor._id)}
              onCheckNow={handleCheckNow}
              onEdit={handleOpenEditModal}
              onToggleActive={handleToggleActive}
              onDelete={handleDeleteMonitor}
            />
          ))}
        </section>
      )}

      {/* Create / Edit Monitor Native Modal */}
      <MonitorFormModal
        isOpen={isModalOpen}
        initialMonitor={editingMonitor}
        onClose={handleCloseModal}
        onSubmit={handleModalSubmit}
      />
    </div>
  );
}
