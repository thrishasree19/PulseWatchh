'use strict';

require('dotenv').config();

const app = require('./app');
const { connectDB, disconnectDB } = require('./config/db');
const { startScheduler, stopScheduler } = require('./services/scheduler');

/** @type {import('http').Server | null} */
let httpServer = null;

/** @type {boolean} */
let isShuttingDown = false;

/**
 * Emit a structured JSON log line for server lifecycle events.
 *
 * @param {'info' | 'warn' | 'error' | 'audit'} level - Log severity level.
 * @param {string} event - Lifecycle event identifier.
 * @param {Record<string, unknown>} [meta={}] - Additional event metadata.
 */
function logLifecycle(level, event, meta = {}) {
  const payload = JSON.stringify({
    timestamp: new Date().toISOString(),
    level,
    event,
    ...meta,
  });

  if (level === 'error') {
    console.error(payload);
  } else {
    console.log(payload);
  }
}

/**
 * Gracefully shut down the scheduler, HTTP server, and database connection.
 *
 * @param {string} signal - Termination signal name (`SIGINT` or `SIGTERM`).
 * @returns {Promise<void>}
 */
async function shutdown(signal) {
  if (isShuttingDown) {
    return;
  }
  isShuttingDown = true;

  logLifecycle('audit', 'server.shutdown_initiated', { signal });

  const forceExitTimer = setTimeout(() => {
    logLifecycle('error', 'server.shutdown_timeout', { signal });
    process.exit(1);
  }, 10000);
  forceExitTimer.unref();

  try {
    stopScheduler();
    logLifecycle('info', 'scheduler.stopped');

    if (httpServer && httpServer.listening) {
      await new Promise((resolve, reject) => {
        httpServer.close((err) => {
          if (err) {
            reject(err);
            return;
          }
          resolve();
        });
      });
      logLifecycle('info', 'http_server.closed');
    }

    await disconnectDB();
    logLifecycle('audit', 'db.disconnected');

    clearTimeout(forceExitTimer);
    logLifecycle('info', 'server.shutdown_complete', { signal });
    process.exit(0);
  } catch (err) {
    clearTimeout(forceExitTimer);
    logLifecycle('error', 'server.shutdown_failed', {
      signal,
      message: err?.message || 'Unknown shutdown error',
    });
    process.exit(1);
  }
}

/**
 * Bootstrap database connectivity, HTTP listener, and background ping scheduler.
 * Fails closed by exiting with code 1 if startup fails.
 *
 * @returns {Promise<import('http').Server>} Running HTTP server instance.
 */
async function startServer() {
  try {
    await connectDB();
    logLifecycle('audit', 'db.connected');

    const port = Number(process.env.PORT) || 5000;

    httpServer = await new Promise((resolve, reject) => {
      const server = app.listen(port, () => {
        resolve(server);
      });
      server.on('error', reject);
    });

    logLifecycle('info', 'http_server.listening', {
      port,
      nodeEnv: process.env.NODE_ENV || 'development',
    });

    startScheduler();
    logLifecycle('info', 'scheduler.started');

    process.on('SIGINT', () => {
      void shutdown('SIGINT');
    });
    process.on('SIGTERM', () => {
      void shutdown('SIGTERM');
    });

    return httpServer;
  } catch (err) {
    logLifecycle('error', 'server.startup_failed', {
      message: err?.message || 'Unknown startup error',
    });
    process.exit(1);
  }
}

if (require.main === module) {
  void startServer();
}

module.exports = {
  startServer,
  shutdown,
};
