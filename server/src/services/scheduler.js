'use strict';

const cron = require('node-cron');
const Monitor = require('../models/Monitor');
const { runMonitorCheck } = require('./pingService');

/**
 * Active node-cron scheduled task instance, if running.
 * @type {import('node-cron').ScheduledTask | null}
 */
let activeTask = null;

/**
 * Emit a structured JSON log entry for scheduler lifecycle and tick execution.
 *
 * @param {'info' | 'warn' | 'error'} level - Severity level.
 * @param {string} event - Event identifier.
 * @param {Record<string, unknown>} [meta={}] - Structured metadata.
 * @returns {void}
 */
function logSchedulerEvent(level, event, meta = {}) {
  const entry = {
    timestamp: new Date().toISOString(),
    level,
    component: 'scheduler',
    event,
    ...meta
  };
  const serialized = JSON.stringify(entry);
  if (level === 'error') {
    console.error(serialized);
  } else {
    console.log(serialized);
  }
}

/**
 * Determine whether an active monitor is due for a health check.
 *
 * @param {{ lastCheckedAt?: Date | string | null, intervalMinutes?: number }} monitor - Monitor record.
 * @param {Date} [now=new Date()] - Reference timestamp.
 * @returns {boolean} True if never checked or interval has elapsed.
 */
function isMonitorDue(monitor, now = new Date()) {
  if (!monitor || typeof monitor !== 'object') {
    return false;
  }
  if (!monitor.lastCheckedAt) {
    return true;
  }
  const lastCheckedMs = new Date(monitor.lastCheckedAt).getTime();
  if (Number.isNaN(lastCheckedMs)) {
    return true;
  }
  const intervalMs = (monitor.intervalMinutes || 5) * 60_000;
  return now.getTime() - lastCheckedMs >= intervalMs;
}

/**
 * @typedef {Object} SchedulerTickSummary
 * @property {number} totalActive
 * @property {number} dueCount
 * @property {number} fulfilled
 * @property {number} rejected
 */

/**
 * Query all active monitors, filter those due for execution, and run checks concurrently.
 * Fails closed: errors are logged without throwing out of the scheduler tick.
 *
 * @param {{
 *   MonitorModel?: typeof Monitor,
 *   checkFn?: typeof runMonitorCheck,
 *   now?: Date,
 *   httpClient?: unknown,
 *   CheckLogModel?: unknown
 * }} [deps={}] - Injectable dependencies.
 * @returns {Promise<SchedulerTickSummary>} Tick execution summary.
 */
async function runDueChecks(deps = {}) {
  const {
    MonitorModel = Monitor,
    checkFn = runMonitorCheck,
    now = new Date()
  } = deps;

  try {
    const activeMonitors = await MonitorModel.find({ isActive: true });
    const dueMonitors = activeMonitors.filter((m) => isMonitorDue(m, now));

    const results = await Promise.allSettled(
      dueMonitors.map((m) => checkFn(m, deps))
    );

    let fulfilled = 0;
    let rejected = 0;

    for (const outcome of results) {
      if (outcome.status === 'fulfilled') {
        fulfilled += 1;
      } else {
        rejected += 1;
        logSchedulerEvent('error', 'monitor_check_rejected', {
          error: outcome.reason?.message || String(outcome.reason)
        });
      }
    }

    const summary = {
      totalActive: activeMonitors.length,
      dueCount: dueMonitors.length,
      fulfilled,
      rejected
    };

    logSchedulerEvent('info', 'scheduler_tick_completed', summary);
    return summary;
  } catch (err) {
    logSchedulerEvent('error', 'scheduler_tick_failed', {
      error: err?.message || 'Unknown scheduler error'
    });
    return {
      totalActive: 0,
      dueCount: 0,
      fulfilled: 0,
      rejected: 0
    };
  }
}

/**
 * Start the recurring 1-minute cron scheduler for due monitor checks.
 * Stops any previously active task before registering a new one.
 *
 * @param {{
 *   cronLib?: typeof cron,
 *   MonitorModel?: typeof Monitor,
 *   checkFn?: typeof runMonitorCheck
 * }} [deps={}] - Optional injectable dependencies.
 * @returns {import('node-cron').ScheduledTask} Scheduled cron task.
 */
function startScheduler(deps = {}) {
  const { cronLib = cron } = deps;

  if (activeTask) {
    activeTask.stop();
    activeTask = null;
  }

  activeTask = cronLib.schedule('* * * * *', () => runDueChecks(deps));
  logSchedulerEvent('info', 'scheduler_started', { schedule: '* * * * *' });

  return activeTask;
}

/**
 * Stop the active cron scheduler task if one is running.
 *
 * @returns {void}
 */
function stopScheduler() {
  if (activeTask) {
    activeTask.stop();
    activeTask = null;
    logSchedulerEvent('info', 'scheduler_stopped');
  }
}

module.exports = {
  isMonitorDue,
  runDueChecks,
  startScheduler,
  stopScheduler
};
