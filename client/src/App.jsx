import { useEffect, useState } from 'react';
import { Link, NavLink, Route, Routes } from 'react-router-dom';
import { Activity, Radio } from 'lucide-react';
import { getHealth } from './services/api.js';
import Dashboard from './pages/Dashboard.jsx';
import MonitorDetail from './pages/MonitorDetail.jsx';

/**
 * Root application shell with accessible header, primary navigation,
 * live backend health indicator, and main route views.
 */
export default function App() {
  const [health, setHealth] = useState({
    status: 'checking',
    dbState: 'unknown',
  });

  useEffect(() => {
    let active = true;

    const checkApiHealth = async () => {
      try {
        const data = await getHealth();
        if (active) {
          setHealth({
            status: data?.status || 'ok',
            dbState: data?.dbState || 'connected',
          });
        }
      } catch {
        if (active) {
          setHealth({
            status: 'unreachable',
            dbState: 'disconnected',
          });
        }
      }
    };

    checkApiHealth();
    const timer = setInterval(checkApiHealth, 30000);

    return () => {
      active = false;
      clearInterval(timer);
    };
  }, []);

  const isHealthy =
    health.status === 'ok' && health.dbState === 'connected';
  const isChecking = health.status === 'checking';

  return (
    <div className="flex min-h-screen flex-col bg-slate-950 text-slate-100">
      <a href="#main-content" className="skip-link">
        Skip to main content
      </a>

      <header className="sticky top-0 z-30 border-b border-slate-800/90 bg-slate-950/90 backdrop-blur-md">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-3 px-4 py-3 sm:px-6 lg:px-8">
          <div className="flex items-center gap-6">
            <Link
              to="/"
              className="inline-flex min-h-[44px] items-center gap-2.5 rounded-lg pr-2 text-slate-100 transition-colors hover:text-sky-300"
            >
              <span
                className="flex h-9 w-9 items-center justify-center rounded-lg border border-sky-500/30 bg-sky-500/10 text-sky-400"
                aria-hidden="true"
              >
                <Activity className="h-5 w-5" />
              </span>
              <span className="text-lg font-bold tracking-tight">
                Pulse<span className="text-sky-400">Watch</span>
              </span>
            </Link>

            <nav aria-label="Primary" className="flex items-center gap-1">
              <NavLink
                to="/"
                end
                className={({ isActive }) =>
                  `inline-flex min-h-[44px] items-center rounded-lg px-3 text-sm font-medium transition-colors ${
                    isActive
                      ? 'bg-slate-800/90 text-slate-100'
                      : 'text-slate-400 hover:bg-slate-900 hover:text-slate-200'
                  }`
                }
              >
                Monitors
              </NavLink>
            </nav>
          </div>

          <div
            aria-label="Backend service health"
            className={`inline-flex min-h-[36px] items-center gap-2 rounded-full border px-3 py-1 text-xs font-medium ${
              isChecking
                ? 'border-slate-700 bg-slate-900 text-slate-300'
                : isHealthy
                  ? 'border-emerald-500/30 bg-emerald-500/10 text-emerald-300'
                  : 'border-rose-500/30 bg-rose-500/10 text-rose-300'
            }`}
          >
            <Radio
              className={`h-3.5 w-3.5 ${isHealthy ? 'animate-pulse' : ''}`}
              aria-hidden="true"
            />
            <span>
              {isChecking
                ? 'Checking API…'
                : isHealthy
                  ? 'API & DB Online'
                  : 'API Degraded'}
            </span>
          </div>
        </div>
      </header>

      <main
        id="main-content"
        tabIndex={-1}
        className="mx-auto w-full max-w-7xl flex-1 px-4 py-6 outline-none sm:px-6 lg:px-8"
      >
        <Routes>
          <Route path="/" element={<Dashboard />} />
          <Route path="/monitors/:id" element={<MonitorDetail />} />
          <Route
            path="*"
            element={
              <section className="mx-auto max-w-lg rounded-2xl border border-slate-800 bg-slate-900/90 p-8 text-center">
                <h1 className="text-xl font-semibold text-slate-100">
                  Page Not Found
                </h1>
                <p className="mt-2 text-sm text-slate-400">
                  The requested PulseWatch view does not exist.
                </p>
                <Link
                  to="/"
                  className="mt-5 inline-flex min-h-[44px] items-center rounded-lg bg-sky-600 px-5 text-sm font-semibold text-white transition-colors hover:bg-sky-500"
                >
                  Return to Dashboard
                </Link>
              </section>
            }
          />
        </Routes>
      </main>

      <footer className="border-t border-slate-900 py-4 text-center text-xs text-slate-500">
        PulseWatch Observability · Automated HTTP Uptime &amp; Latency Monitoring
      </footer>
    </div>
  );
}
