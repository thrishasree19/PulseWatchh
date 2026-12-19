import axios from 'axios';

/**
 * @typedef {'UP' | 'DOWN' | 'PENDING'} MonitorStatus
 * @typedef {'GET' | 'HEAD'} HttpMethod
 *
 * @typedef {Object} Monitor
 * @property {string} _id
 * @property {string} name
 * @property {string} url
 * @property {HttpMethod} method
 * @property {number} expectedStatus
 * @property {1 | 5 | 15} intervalMinutes
 * @property {number} timeoutMs
 * @property {boolean} isActive
 * @property {MonitorStatus} lastStatus
 * @property {number | null} lastLatencyMs
 * @property {string | null} lastCheckedAt
 * @property {string} createdAt
 * @property {string} updatedAt
 *
 * @typedef {Object} CheckLog
 * @property {string} _id
 * @property {string} monitorId
 * @property {'UP' | 'DOWN'} status
 * @property {number | null} statusCode
 * @property {number | null} latencyMs
 * @property {string | null} errorMessage
 * @property {string} checkedAt
 *
 * @typedef {Object} MonitorSummary
 * @property {number} total
 * @property {number} up
 * @property {number} down
 * @property {number} pending
 *
 * @typedef {Object} Stats24h
 * @property {number} totalChecks
 * @property {number | null} uptimePercent
 * @property {number | null} avgLatencyMs
 *
 * @typedef {Object} MonitorPayload
 * @property {string} name
 * @property {string} url
 * @property {HttpMethod} [method]
 * @property {number} [expectedStatus]
 * @property {1 | 5 | 15} [intervalMinutes]
 * @property {number} [timeoutMs]
 * @property {boolean} [isActive]
 */

/**
 * Normalized API error representing failed backend responses or transport errors.
 */
export class ApiError extends Error {
  /**
   * @param {string} message - Human-readable error summary.
   * @param {unknown} [details=null] - Structured validation or contextual details.
   * @param {number | null} [statusCode=null] - HTTP status code if available.
   */
  constructor(message, details = null, statusCode = null) {
    super(message);
    this.name = 'ApiError';
    this.details = details;
    this.statusCode = statusCode;
  }
}

const DEFAULT_BASE_URL =
  import.meta.env.VITE_API_URL || 'http://localhost:5000/api';

/**
 * Creates a configured Axios instance with PulseWatch response/error interceptors.
 *
 * @param {string} [baseURL] - API base URL.
 * @returns {import('axios').AxiosInstance} Configured Axios client.
 */
export function createApiClient(baseURL = DEFAULT_BASE_URL) {
  const instance = axios.create({
    baseURL,
    timeout: 20000,
    headers: {
      'Content-Type': 'application/json',
      Accept: 'application/json',
    },
  });

  instance.interceptors.response.use(
    (response) => {
      const body = response?.data;
      if (body && typeof body === 'object' && body.success === false) {
        const message =
          body.error?.message || 'Request failed with an unknown API error.';
        const details = body.error?.details ?? null;
        return Promise.reject(new ApiError(message, details, response.status));
      }
      return response;
    },
    (error) => {
      if (error instanceof ApiError) {
        return Promise.reject(error);
      }

      const statusCode = error?.response?.status ?? null;
      const envelopeError = error?.response?.data?.error;

      if (envelopeError && typeof envelopeError === 'object') {
        const message =
          typeof envelopeError.message === 'string' && envelopeError.message
            ? envelopeError.message
            : 'Request failed.';
        return Promise.reject(
          new ApiError(message, envelopeError.details ?? null, statusCode)
        );
      }

      if (error?.code === 'ECONNABORTED') {
        return Promise.reject(
          new ApiError('Request timed out while contacting PulseWatch API.', null, statusCode)
        );
      }

      if (!error?.response) {
        return Promise.reject(
          new ApiError(
            'Unable to reach PulseWatch API server. Verify the backend is running.',
            null,
            null
          )
        );
      }

      const fallbackMessage =
        error?.response?.data?.message ||
        error?.message ||
        'An unexpected network error occurred.';
      return Promise.reject(new ApiError(fallbackMessage, null, statusCode));
    }
  );

  return instance;
}

export const apiClient = createApiClient();

/**
 * Unwraps the `{ success: true, data }` envelope safely.
 *
 * @template T
 * @param {import('axios').AxiosResponse<{ success: boolean, data: T }>} response
 * @returns {T}
 */
function unwrapData(response) {
  const payload = response?.data;
  if (!payload || payload.success !== true) {
    throw new ApiError('Invalid API response envelope received from server.');
  }
  return payload.data;
}

/**
 * Validates that a monitor identifier is a non-empty string.
 *
 * @param {string} id
 */
function assertValidId(id) {
  if (typeof id !== 'string' || id.trim().length === 0) {
    throw new ApiError('A valid monitor ID is required.', { field: 'id' }, 400);
  }
}

/**
 * Fetches API & database health state.
 *
 * @param {import('axios').AxiosInstance} [client=apiClient]
 * @returns {Promise<{ status: string, dbState: string }>}
 */
export async function getHealth(client = apiClient) {
  const response = await client.get('/health');
  return unwrapData(response);
}

/**
 * Lists monitors, optionally filtered by status.
 *
 * @param {'ALL' | MonitorStatus} [status='ALL']
 * @param {import('axios').AxiosInstance} [client=apiClient]
 * @returns {Promise<{ summary: MonitorSummary, monitors: Monitor[] }>}
 */
export async function listMonitors(status = 'ALL', client = apiClient) {
  const params = {};
  if (status === 'UP' || status === 'DOWN' || status === 'PENDING') {
    params.status = status;
  }
  const response = await client.get('/monitors', { params });
  return unwrapData(response);
}

/**
 * Fetches a single monitor and its 24-hour aggregate metrics.
 *
 * @param {string} id
 * @param {import('axios').AxiosInstance} [client=apiClient]
 * @returns {Promise<{ monitor: Monitor, stats24h: Stats24h }>}
 */
export async function getMonitor(id, client = apiClient) {
  assertValidId(id);
  const response = await client.get(`/monitors/${encodeURIComponent(id.trim())}`);
  return unwrapData(response);
}

/**
 * Creates a new monitor.
 *
 * @param {MonitorPayload} payload
 * @param {import('axios').AxiosInstance} [client=apiClient]
 * @returns {Promise<Monitor>}
 */
export async function createMonitor(payload, client = apiClient) {
  if (!payload || typeof payload !== 'object') {
    throw new ApiError('Monitor payload must be a valid object.', null, 400);
  }
  const response = await client.post('/monitors', payload);
  return unwrapData(response);
}

/**
 * Updates an existing monitor partially.
 *
 * @param {string} id
 * @param {Partial<MonitorPayload>} payload
 * @param {import('axios').AxiosInstance} [client=apiClient]
 * @returns {Promise<Monitor>}
 */
export async function updateMonitor(id, payload, client = apiClient) {
  assertValidId(id);
  if (!payload || typeof payload !== 'object') {
    throw new ApiError('Update payload must be a valid object.', null, 400);
  }
  const response = await client.patch(
    `/monitors/${encodeURIComponent(id.trim())}`,
    payload
  );
  return unwrapData(response);
}

/**
 * Deletes a monitor and its check logs.
 *
 * @param {string} id
 * @param {import('axios').AxiosInstance} [client=apiClient]
 * @returns {Promise<{ deletedId: string }>}
 */
export async function deleteMonitor(id, client = apiClient) {
  assertValidId(id);
  const response = await client.delete(`/monitors/${encodeURIComponent(id.trim())}`);
  return unwrapData(response);
}

/**
 * Triggers an immediate out-of-band check for a monitor.
 *
 * @param {string} id
 * @param {import('axios').AxiosInstance} [client=apiClient]
 * @returns {Promise<{ monitor: Monitor, log: CheckLog }>}
 */
export async function triggerCheck(id, client = apiClient) {
  assertValidId(id);
  const response = await client.post(
    `/monitors/${encodeURIComponent(id.trim())}/check`
  );
  return unwrapData(response);
}

/**
 * Fetches recent check logs for a monitor.
 *
 * @param {string} id
 * @param {number} [limit=50]
 * @param {import('axios').AxiosInstance} [client=apiClient]
 * @returns {Promise<CheckLog[]>}
 */
export async function getMonitorLogs(id, limit = 50, client = apiClient) {
  assertValidId(id);
  const safeLimit =
    Number.isInteger(limit) && limit > 0 && limit <= 200 ? limit : 50;
  const response = await client.get(
    `/monitors/${encodeURIComponent(id.trim())}/logs`,
    { params: { limit: safeLimit } }
  );
  return unwrapData(response);
}
