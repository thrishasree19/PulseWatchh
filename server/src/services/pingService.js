'use strict';

const axios = require('axios');
const { performance } = require('perf_hooks');
const Monitor = require('../models/Monitor');
const CheckLog = require('../models/CheckLog');

/**
 * TLS/SSL error codes recognized by Node.js / OpenSSL.
 * @type {ReadonlySet<string>}
 */
const TLS_ERROR_CODES = new Set([
  'CERT_HAS_EXPIRED',
  'UNABLE_TO_VERIFY_LEAF_SIGNATURE',
  'ERR_TLS_CERT_ALTNAME_INVALID',
  'DEPTH_ZERO_SELF_SIGNED_CERT'
]);

/**
 * Emit a structured JSON log entry for ping service operations.
 *
 * @param {'info' | 'warn' | 'error'} level - Severity level.
 * @param {string} event - Event name.
 * @param {Record<string, unknown>} [meta={}] - Structured metadata.
 * @returns {void}
 */
function logPingEvent(level, event, meta = {}) {
  const entry = {
    timestamp: new Date().toISOString(),
    level,
    component: 'pingService',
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
 * @typedef {Object} PingTarget
 * @property {unknown} [_id]
 * @property {string} url
 * @property {'GET' | 'HEAD'} [method]
 * @property {number} [expectedStatus]
 * @property {number} [timeoutMs]
 */

/**
 * @typedef {Object} PingResult
 * @property {'UP' | 'DOWN'} status
 * @property {number | null} statusCode
 * @property {number} latencyMs
 * @property {string | null} errorMessage
 * @property {Date} checkedAt
 */

/**
 * Classify a network or HTTP client error into a concise human-readable message.
 *
 * @param {Error & { code?: string, response?: { status?: number } }} err - Error thrown during HTTP request.
 * @param {PingTarget} [monitor] - Monitor configuration for context.
 * @returns {string} Classified error description.
 */
function classifyPingError(err, monitor) {
  const timeoutMs = monitor?.timeoutMs || 5000;
  const targetUrl = monitor?.url || 'target URL';
  const code = err?.code || '';
  const message = err?.message || '';

  if (code === 'ECONNABORTED' || code === 'ETIMEDOUT' || /timeout/i.test(message)) {
    return `Request timed out after ${timeoutMs}ms`;
  }

  if (code === 'ENOTFOUND') {
    return `DNS resolution failed for ${targetUrl}`;
  }

  if (code === 'ECONNREFUSED') {
    return `Connection refused by ${targetUrl}`;
  }

  if (TLS_ERROR_CODES.has(code) || /tls|ssl|cert/i.test(code)) {
    return `TLS/SSL error: ${message || code}`;
  }

  return message || 'Unknown network error';
}

/**
 * Validate that a monitor object contains a valid HTTP/HTTPS target URL.
 *
 * @param {PingTarget} monitor - Monitor configuration object.
 * @returns {void}
 * @throws {Error} When monitor or monitor.url is missing or invalid.
 */
function assertValidMonitorTarget(monitor) {
  if (!monitor || typeof monitor !== 'object') {
    throw new Error('Monitor object is required for executePing');
  }
  if (typeof monitor.url !== 'string' || monitor.url.trim().length === 0) {
    throw new Error('Monitor URL must be a non-empty string');
  }
  let parsed;
  try {
    parsed = new URL(monitor.url);
  } catch {
    throw new Error(`Invalid monitor URL: ${monitor.url}`);
  }
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    throw new Error(`Unsupported monitor URL protocol: ${parsed.protocol}`);
  }
}

/**
 * Execute a single HTTP/HTTPS ping against a monitor endpoint without throwing on network/HTTP failures.
 *
 * @param {PingTarget} monitor - Target monitor configuration.
 * @param {{ httpClient?: { request: Function } }} [deps={}] - Injectable dependencies.
 * @returns {Promise<PingResult>} Normalized ping outcome.
 * @throws {Error} Only when monitor input itself is invalid (fail-closed validation).
 */
async function executePing(monitor, deps = {}) {
  assertValidMonitorTarget(monitor);

  const { httpClient = axios } = deps;
  const start = performance.now();

  try {
    const response = await httpClient.request({
      url: monitor.url,
      method: monitor.method || 'GET',
      timeout: monitor.timeoutMs || 5000,
      validateStatus: () => true,
      maxRedirects: 5
    });

    const latencyMs = Math.max(0, Math.round(performance.now() - start));
    const checkedAt = new Date();
    const expected = monitor.expectedStatus ?? 200;

    if (response.status === expected) {
      return {
        status: 'UP',
        statusCode: response.status,
        latencyMs,
        errorMessage: null,
        checkedAt
      };
    }

    return {
      status: 'DOWN',
      statusCode: response.status,
      latencyMs,
      errorMessage: `Expected HTTP ${expected} but received ${response.status}`,
      checkedAt
    };
  } catch (err) {
    const latencyMs = Math.max(0, Math.round(performance.now() - start));
    const statusCode = err?.response?.status ?? null;
    const errorMessage = classifyPingError(err, monitor);

    return {
      status: 'DOWN',
      statusCode,
      latencyMs,
      errorMessage,
      checkedAt: new Date()
    };
  }
}

/**
 * Execute a ping for a monitor, persist a CheckLog record, and update the Monitor's latest state.
 *
 * @param {PingTarget & { _id: unknown }} monitor - Monitor document or plain object with `_id`.
 * @param {{
 *   httpClient?: { request: Function },
 *   CheckLogModel?: typeof CheckLog,
 *   MonitorModel?: typeof Monitor
 * }} [deps={}] - Injectable dependencies for testing.
 * @returns {Promise<{ monitor: unknown, log: unknown }>} Updated monitor and created check log.
 * @throws {Error} When monitor is invalid or database persistence fails.
 */
async function runMonitorCheck(monitor, deps = {}) {
  assertValidMonitorTarget(monitor);
  if (!monitor._id) {
    throw new Error('Monitor _id is required for runMonitorCheck');
  }

  const {
    httpClient = axios,
    CheckLogModel = CheckLog,
    MonitorModel = Monitor
  } = deps;

  const result = await executePing(monitor, { httpClient });

  const log = await CheckLogModel.create({
    monitorId: monitor._id,
    ...result
  });

  const updatedMonitor = await MonitorModel.findByIdAndUpdate(
    monitor._id,
    {
      lastStatus: result.status,
      lastLatencyMs: result.latencyMs,
      lastCheckedAt: result.checkedAt
    },
    { new: true }
  );

  logPingEvent('info', 'monitor_check_completed', {
    monitorId: String(monitor._id),
    status: result.status,
    latencyMs: result.latencyMs,
    statusCode: result.statusCode
  });

  return { monitor: updatedMonitor, log };
}

module.exports = {
  executePing,
  runMonitorCheck,
  classifyPingError
};
