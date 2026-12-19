import { CheckCircle2, ClipboardList, XCircle } from 'lucide-react';

/**
 * Formats an ISO timestamp for readable tabular display.
 *
 * @param {string} isoString
 * @returns {string}
 */
function formatTimestamp(isoString) {
  if (!isoString) return '—';
  const date = new Date(isoString);
  if (Number.isNaN(date.getTime())) return '—';
  return date.toLocaleString([], {
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  });
}

/**
 * Responsive semantic check history table.
 *
 * Uses `@container (width < 640px)` in `index.css` to transform into stacked cards
 * with injected CSS-variable column labels, and sticky headers on desktop.
 *
 * @param {Object} props
 * @param {import('../services/api.js').CheckLog[]} [props.logs=[]]
 * @param {boolean} [props.isLoading=false]
 */
export default function CheckHistoryTable({ logs = [], isLoading = false }) {
  if (isLoading) {
    return (
      <section className="rounded-xl border border-slate-800 bg-slate-900/90 p-5">
        <div className="h-5 w-40 animate-pulse rounded bg-slate-800" />
        <div className="mt-4 space-y-2">
          <div className="h-10 animate-pulse rounded bg-slate-950/60" />
          <div className="h-10 animate-pulse rounded bg-slate-950/60" />
          <div className="h-10 animate-pulse rounded bg-slate-950/60" />
        </div>
      </section>
    );
  }

  return (
    <section
      aria-label="Recent check logs"
      className="rounded-xl border border-slate-800 bg-slate-900/90 p-5"
    >
      <div className="mb-3 flex items-center justify-between gap-2">
        <h2 className="text-base font-semibold text-slate-100">
          Recent Check History
        </h2>
        <span className="font-mono text-xs tabular-nums text-slate-400">
          {logs.length} {logs.length === 1 ? 'entry' : 'entries'}
        </span>
      </div>

      {logs.length === 0 ? (
        <div className="flex flex-col items-center justify-center rounded-lg border border-dashed border-slate-800 bg-slate-950/50 px-4 py-10 text-center">
          <ClipboardList className="h-8 w-8 text-slate-600" aria-hidden="true" />
          <p className="mt-2 text-sm font-medium text-slate-300">
            No check logs available
          </p>
          <p className="mt-1 text-xs text-slate-500">
            Run a manual check to see HTTP status codes, latencies, and errors here.
          </p>
        </div>
      ) : (
        <div
          tabIndex={0}
          role="region"
          aria-labelledby="history-caption"
          className="table-wrapper rounded-lg border border-slate-800/90 bg-slate-950/40"
        >
          <table className="history-table text-left text-sm">
            <caption id="history-caption" className="visually-hidden">
              Recent uptime and latency check logs for this monitor
            </caption>
            <thead>
              <tr className="border-b border-slate-800 text-xs font-semibold uppercase tracking-wider text-slate-400">
                <th scope="col" className="border-b border-slate-800 px-4 py-3">
                  Checked At
                </th>
                <th scope="col" className="border-b border-slate-800 px-4 py-3">
                  Status
                </th>
                <th scope="col" className="border-b border-slate-800 px-4 py-3">
                  HTTP Code
                </th>
                <th scope="col" className="border-b border-slate-800 px-4 py-3">
                  Latency
                </th>
                <th scope="col" className="border-b border-slate-800 px-4 py-3">
                  Details
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/70">
              {logs.map((log) => {
                const isUp = log.status === 'UP';
                return (
                  <tr
                    key={log._id}
                    className="transition-colors hover:bg-slate-900/70"
                  >
                    <th
                      scope="row"
                      className="whitespace-nowrap px-4 py-3 font-mono text-xs font-normal tabular-nums text-slate-300"
                    >
                      <time dateTime={log.checkedAt}>
                        {formatTimestamp(log.checkedAt)}
                      </time>
                    </th>
                    <td className="whitespace-nowrap px-4 py-3">
                      <span
                        className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-xs font-semibold ${
                          isUp
                            ? 'border-emerald-500/30 bg-emerald-500/10 text-emerald-300'
                            : 'border-rose-500/30 bg-rose-500/10 text-rose-300'
                        }`}
                      >
                        {isUp ? (
                          <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                        ) : (
                          <XCircle className="h-3.5 w-3.5" aria-hidden="true" />
                        )}
                        {log.status}
                      </span>
                    </td>
                    <td className="whitespace-nowrap px-4 py-3 font-mono text-xs tabular-nums text-slate-200">
                      {log.statusCode ?? '—'}
                    </td>
                    <td className="whitespace-nowrap px-4 py-3 font-mono text-xs tabular-nums text-slate-200">
                      {log.latencyMs !== null && log.latencyMs !== undefined
                        ? `${log.latencyMs} ms`
                        : '—'}
                    </td>
                    <td className="max-w-xs truncate px-4 py-3 text-xs text-slate-400">
                      {log.errorMessage ? (
                        <span className="text-rose-300" title={log.errorMessage}>
                          {log.errorMessage}
                        </span>
                      ) : (
                        <span className="text-slate-400">Healthy response</span>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}
