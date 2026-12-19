import { Activity, AlertTriangle, CheckCircle2, Clock } from 'lucide-react';

/**
 * Summary KPI bar displaying aggregate monitor health counts.
 *
 * @param {Object} props
 * @param {{ total: number, up: number, down: number, pending: number }} props.summary
 * @param {'ALL' | 'UP' | 'DOWN' | 'PENDING'} [props.activeFilter='ALL']
 * @param {(status: 'ALL' | 'UP' | 'DOWN' | 'PENDING') => void} [props.onFilterChange]
 * @param {boolean} [props.isLoading=false]
 */
export default function SummaryBar({
  summary = { total: 0, up: 0, down: 0, pending: 0 },
  activeFilter = 'ALL',
  onFilterChange,
  isLoading = false,
}) {
  const cards = [
    {
      key: 'ALL',
      label: 'Total Monitors',
      value: summary.total ?? 0,
      icon: Activity,
      accent: 'text-sky-400',
      borderActive: 'border-sky-500/70 bg-sky-950/25',
      iconBg: 'bg-sky-500/10 border-sky-500/20',
    },
    {
      key: 'UP',
      label: 'Operational (UP)',
      value: summary.up ?? 0,
      icon: CheckCircle2,
      accent: 'text-emerald-400',
      borderActive: 'border-emerald-500/70 bg-emerald-950/25',
      iconBg: 'bg-emerald-500/10 border-emerald-500/20',
    },
    {
      key: 'DOWN',
      label: 'Incidents (DOWN)',
      value: summary.down ?? 0,
      icon: AlertTriangle,
      accent: 'text-rose-400',
      borderActive: 'border-rose-500/70 bg-rose-950/25',
      iconBg: 'bg-rose-500/10 border-rose-500/20',
    },
    {
      key: 'PENDING',
      label: 'Pending Checks',
      value: summary.pending ?? 0,
      icon: Clock,
      accent: 'text-amber-400',
      borderActive: 'border-amber-500/70 bg-amber-950/25',
      iconBg: 'bg-amber-500/10 border-amber-500/20',
    },
  ];

  return (
    <section aria-label="Monitor health summary" className="grid grid-cols-2 gap-3 lg:grid-cols-4 lg:gap-4">
      {cards.map((card) => {
        const Icon = card.icon;
        const isSelected = activeFilter === card.key;
        const baseClasses =
          'group flex w-full min-h-[88px] items-center justify-between rounded-xl border p-4 text-left transition-colors';
        const stateClasses = isSelected
          ? card.borderActive
          : 'border-slate-800 bg-slate-900/90 hover:border-slate-700 hover:bg-slate-900';

        if (typeof onFilterChange === 'function') {
          return (
            <button
              key={card.key}
              type="button"
              onClick={() => onFilterChange(card.key)}
              aria-pressed={isSelected}
              className={`${baseClasses} ${stateClasses}`}
            >
              <div>
                <p className="text-xs font-medium uppercase tracking-wider text-slate-400">
                  {card.label}
                </p>
                <p className="mt-1.5 font-mono text-2xl font-semibold tabular-nums text-slate-100 sm:text-3xl">
                  {isLoading ? '—' : card.value}
                </p>
              </div>
              <div
                className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-lg border ${card.iconBg}`}
                aria-hidden="true"
              >
                <Icon className={`h-5 w-5 ${card.accent}`} />
              </div>
            </button>
          );
        }

        return (
          <div key={card.key} className={`${baseClasses} ${stateClasses}`}>
            <div>
              <p className="text-xs font-medium uppercase tracking-wider text-slate-400">
                {card.label}
              </p>
              <p className="mt-1.5 font-mono text-2xl font-semibold tabular-nums text-slate-100 sm:text-3xl">
                {isLoading ? '—' : card.value}
              </p>
            </div>
            <div
              className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-lg border ${card.iconBg}`}
              aria-hidden="true"
            >
              <Icon className={`h-5 w-5 ${card.accent}`} />
            </div>
          </div>
        );
      })}
    </section>
  );
}
