'use strict';

const mongoose = require('mongoose');

/**
 * Mapping from Mongoose numeric readyState values to human-readable strings.
 * @type {Readonly<Record<number, string>>}
 */
const READY_STATE_MAP = Object.freeze({
  0: 'disconnected',
  1: 'connected',
  2: 'connecting',
  3: 'disconnecting'
});

/**
 * Emit a structured JSON log entry for database lifecycle events.
 *
 * @param {'info' | 'warn' | 'error'} level - Severity level.
 * @param {string} event - Machine-readable event identifier.
 * @param {Record<string, unknown>} [meta={}] - Additional structured metadata.
 * @returns {void}
 */
function logDbEvent(level, event, meta = {}) {
  const entry = {
    timestamp: new Date().toISOString(),
    level,
    component: 'db',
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

let listenersRegistered = false;

/**
 * Register Mongoose connection event listeners once to prevent duplicate logs.
 *
 * @param {typeof mongoose.connection} connection - Mongoose connection instance.
 * @returns {void}
 */
function registerConnectionListeners(connection) {
  if (listenersRegistered || !connection || typeof connection.on !== 'function') {
    return;
  }

  connection.on('connected', () => {
    logDbEvent('info', 'db_event_connected', { state: getDbState() });
  });

  connection.on('disconnected', () => {
    logDbEvent('warn', 'db_event_disconnected', { state: getDbState() });
  });

  connection.on('error', (err) => {
    logDbEvent('error', 'db_event_error', {
      state: getDbState(),
      error: err?.message || 'Unknown Mongoose connection error'
    });
  });

  listenersRegistered = true;
}

/**
 * Redact credentials from a MongoDB URI before logging.
 *
 * @param {string} uri - MongoDB connection string.
 * @returns {string} Sanitized connection string safe for logs.
 */
function sanitizeUri(uri) {
  return uri.replace(/\/\/([^:@/]+):([^@/]+)@/, '//***:***@');
}

/**
 * Connect to MongoDB using Mongoose.
 *
 * Fails closed if `uri` is missing or not a non-empty string, or if the
 * underlying connection attempt rejects.
 *
 * @param {string} [uri=process.env.MONGODB_URI] - MongoDB connection URI.
 * @param {{ mongooseLib?: typeof mongoose }} [deps={}] - Optional injectable dependencies.
 * @returns {Promise<typeof mongoose>} Resolved Mongoose instance.
 * @throws {Error} When `uri` is invalid or connection fails.
 */
async function connectDB(uri = process.env.MONGODB_URI, deps = {}) {
  const { mongooseLib = mongoose } = deps;

  if (typeof uri !== 'string' || uri.trim().length === 0) {
    const err = new Error('MONGODB_URI must be a non-empty string');
    logDbEvent('error', 'db_connect_invalid_uri', { error: err.message });
    throw err;
  }

  const trimmedUri = uri.trim();
  registerConnectionListeners(mongooseLib.connection);

  logDbEvent('info', 'db_connecting', { uri: sanitizeUri(trimmedUri) });

  try {
    const instance = await mongooseLib.connect(trimmedUri);
    logDbEvent('info', 'db_connected', {
      state: getDbState(mongooseLib),
      host: mongooseLib.connection?.host || null,
      name: mongooseLib.connection?.name || null
    });
    return instance;
  } catch (err) {
    logDbEvent('error', 'db_connect_failed', {
      error: err?.message || 'Failed to connect to MongoDB',
      state: getDbState(mongooseLib)
    });
    throw err;
  }
}

/**
 * Disconnect from MongoDB cleanly.
 *
 * @param {{ mongooseLib?: typeof mongoose }} [deps={}] - Optional injectable dependencies.
 * @returns {Promise<void>}
 * @throws {Error} Rethrows if Mongoose fails to disconnect.
 */
async function disconnectDB(deps = {}) {
  const { mongooseLib = mongoose } = deps;

  try {
    await mongooseLib.disconnect();
    logDbEvent('info', 'db_disconnected', { state: getDbState(mongooseLib) });
  } catch (err) {
    logDbEvent('error', 'db_disconnect_failed', {
      error: err?.message || 'Failed to disconnect from MongoDB',
      state: getDbState(mongooseLib)
    });
    throw err;
  }
}

/**
 * Map Mongoose connection readyState to a human-readable string.
 *
 * @param {typeof mongoose} [mongooseLib=mongoose] - Optional Mongoose instance.
 * @returns {'disconnected' | 'connected' | 'connecting' | 'disconnecting' | 'unknown'} Connection state label.
 */
function getDbState(mongooseLib = mongoose) {
  const readyState = mongooseLib?.connection?.readyState;
  return READY_STATE_MAP[readyState] || 'unknown';
}

module.exports = {
  connectDB,
  disconnectDB,
  getDbState
};
