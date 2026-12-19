'use strict';

/**
 * @typedef {Object} ErrorDetail
 * @property {string} [path] - Field path associated with the error.
 * @property {string} message - Description of the error detail.
 */

/**
 * Custom operational application error carrying HTTP status code and structured details.
 */
class AppError extends Error {
  /**
   * Create an AppError instance.
   *
   * @param {string} message - Error message safe to return to clients.
   * @param {number} [statusCode=500] - HTTP status code.
   * @param {ErrorDetail[]} [details=[]] - Structured error detail items.
   */
  constructor(message, statusCode = 500, details = []) {
    super(message);
    this.name = 'AppError';
    this.statusCode = Number.isInteger(statusCode) && statusCode >= 400 && statusCode < 600
      ? statusCode
      : 500;
    this.details = Array.isArray(details) ? details : [];
    this.isOperational = true;

    if (Error.captureStackTrace) {
      Error.captureStackTrace(this, this.constructor);
    }
  }
}

/**
 * Safely log a structured error entry without throwing on malformed error objects.
 *
 * @param {unknown} err - Caught error value.
 * @param {import('express').Request} req - Express request object.
 * @param {number} resolvedStatus - Resolved HTTP status code.
 */
function logStructuredError(err, req, resolvedStatus) {
  try {
    const safeErr = err && typeof err === 'object' ? err : { message: String(err) };
    const payload = {
      timestamp: new Date().toISOString(),
      level: resolvedStatus >= 500 ? 'error' : 'warn',
      event: 'http_request_error',
      method: req?.method || 'UNKNOWN',
      url: req?.originalUrl || req?.url || 'UNKNOWN',
      statusCode: resolvedStatus,
      errorName: safeErr.name || 'Error',
      message: safeErr.message || 'Unknown error',
    };

    if (resolvedStatus >= 500 && safeErr.stack && process.env.NODE_ENV !== 'test') {
      payload.stack = safeErr.stack;
    }

    console.error(JSON.stringify(payload));
  } catch (_) {
    console.error('{"level":"error","event":"http_request_error","message":"Failed to serialize error log"}');
  }
}

/**
 * Express middleware handling unmatched routes with a standardized 404 JSON envelope.
 *
 * @param {import('express').Request} req - Express request object.
 * @param {import('express').Response} res - Express response object.
 * @returns {import('express').Response} 404 JSON response.
 */
function notFoundHandler(req, res) {
  return res.status(404).json({
    success: false,
    error: {
      message: `Route not found: ${req.method} ${req.originalUrl}`,
      details: [],
    },
  });
}

/**
 * Central Express error-handling middleware translating operational, Mongoose,
 * Zod, and unexpected errors into standardized fail-closed JSON envelopes.
 *
 * @param {unknown} err - Error passed via `next(err)`.
 * @param {import('express').Request} req - Express request object.
 * @param {import('express').Response} res - Express response object.
 * @param {import('express').NextFunction} _next - Express next middleware function.
 * @returns {import('express').Response | void} Standardized JSON error response.
 */
function errorHandler(err, req, res, _next) {
  if (res.headersSent) {
    if (typeof _next === 'function') {
      return _next(err);
    }
    return undefined;
  }

  const errorObj = err && typeof err === 'object' ? err : new Error(String(err || 'Internal server error'));

  // Handle Mongoose CastError (e.g., malformed ObjectId)
  if (errorObj.name === 'CastError') {
    logStructuredError(errorObj, req, 400);
    return res.status(400).json({
      success: false,
      error: {
        message: 'Invalid ID format',
        details: [{ path: errorObj.path, message: errorObj.message }],
      },
    });
  }

  // Handle Mongoose schema ValidationError
  if (errorObj.name === 'ValidationError') {
    logStructuredError(errorObj, req, 400);
    const details = Object.values(errorObj.errors || {}).map((e) => ({
      path: e.path,
      message: e.message,
    }));
    return res.status(400).json({
      success: false,
      error: {
        message: 'Database validation failed',
        details,
      },
    });
  }

  // Handle Zod validation errors thrown directly
  if (errorObj.name === 'ZodError') {
    logStructuredError(errorObj, req, 400);
    return res.status(400).json({
      success: false,
      error: {
        message: 'Validation failed',
        details: errorObj.issues || [],
      },
    });
  }

  // Handle malformed JSON payloads from express.json()
  if (errorObj.type === 'entity.parse.failed' || (errorObj instanceof SyntaxError && errorObj.status === 400)) {
    logStructuredError(errorObj, req, 400);
    return res.status(400).json({
      success: false,
      error: {
        message: 'Malformed JSON request body',
        details: [],
      },
    });
  }

  // Handle intentional operational AppError instances
  if (errorObj instanceof AppError || errorObj.name === 'AppError') {
    const statusCode = Number.isInteger(errorObj.statusCode) ? errorObj.statusCode : 500;
    logStructuredError(errorObj, req, statusCode);
    return res.status(statusCode).json({
      success: false,
      error: {
        message: errorObj.message || 'Request failed',
        details: errorObj.details || [],
      },
    });
  }

  // Fail-closed default 500 handler
  logStructuredError(errorObj, req, 500);
  const message = process.env.NODE_ENV === 'production'
    ? 'Internal server error'
    : (errorObj.message || 'Internal server error');

  return res.status(500).json({
    success: false,
    error: {
      message,
      details: [],
    },
  });
}

module.exports = {
  AppError,
  notFoundHandler,
  errorHandler,
};
