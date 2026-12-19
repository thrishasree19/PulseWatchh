'use strict';

const { getDbState: defaultGetDbState } = require('../config/db');
const DefaultMonitor = require('../models/Monitor');
const DefaultCheckLog = require('../models/CheckLog');
const { runMonitorCheck: defaultRunMonitorCheck } = require('../services/pingService');
const { AppError } = require('../middleware/errorHandler');

/**
 * Allowed monitor fields for creation and partial updates.
 * @type {readonly string[]}
 */
const ALLOWED_MONITOR_FIELDS = Object.freeze([
  'name',
  'url',
  'method',
  'expectedStatus',
  'intervalMinutes',
  'timeoutMs',
  'isActive',
]);

/**
 * Extract only whitelisted, defined properties from an input object.
 *
 * @param {Record<string, unknown> | undefined} source - Incoming request body.
 * @param {readonly string[]} allowedKeys - Permitted field names.
 * @returns {Record<string, unknown>} Sanitized object with only allowed defined fields.
 */
function pickAllowedFields(source, allowedKeys) {
  const picked = {};
  if (!source || typeof source !== 'object') {
    return picked;
  }

  for (const key of allowedKeys) {
    if (Object.prototype.hasOwnProperty.call(source, key) && source[key] !== undefined) {
      picked[key] = source[key];
    }
  }
  return picked;
}

/**
 * Emit a structured JSON audit log entry for sensitive or mutating operations.
 *
 * @param {{ info: Function }} logger - Logger instance with `.info()`.
 * @param {string} action - Audit action identifier.
 * @param {Record<string, unknown>} details - Non-sensitive operation context.
 */
function emitAuditLog(logger, action, details) {
  try {
    logger.info(
      JSON.stringify({
        timestamp: new Date().toISOString(),
        level: 'audit',
        event: action,
        ...details,
      })
    );
  } catch (_) {
    // Never let audit serialization failure crash an already validated operation.
  }
}

/**
 * Create monitor controller handlers with injectable dependencies for testability.
 *
 * @param {Object} [deps={}] - Optional dependency overrides.
 * @param {typeof DefaultMonitor} [deps.Monitor] - Mongoose Monitor model.
 * @param {typeof DefaultCheckLog} [deps.CheckLog] - Mongoose CheckLog model.
 * @param {Function} [deps.getDbState] - Function returning current MongoDB connection state.
 * @param {Function} [deps.runMonitorCheck] - Ping service check executor.
 * @param {{ info: Function }} [deps.logger] - Structured logger implementation.
 * @returns {Object} Monitor controller handler functions.
 */
function createMonitorController(deps = {}) {
  const Monitor = deps.Monitor || DefaultMonitor;
  const CheckLog = deps.CheckLog || DefaultCheckLog;
  const getDbState = deps.getDbState || defaultGetDbState;
  const runMonitorCheck = deps.runMonitorCheck || defaultRunMonitorCheck;
  const logger = deps.logger || console;

  /**
   * GET /api/health
   * Return service liveness and database connection state.
   *
   * @param {import('express').Request} _req - Express request.
   * @param {import('express').Response} res - Express response.
   * @param {import('express').NextFunction} next - Express next function.
   * @returns {Promise<void>}
   */
  async function healthCheck(_req, res, next) {
    try {
      res.status(200).json({
        success: true,
        data: {
          status: 'ok',
          dbState: getDbState(),
        },
      });
    } catch (err) {
      next(err);
    }
  }

  /**
   * GET /api/monitors?status=UP|DOWN|PENDING
   * Return overall status summary across all monitors and filtered monitor list.
   *
   * @param {import('express').Request} req - Express request.
   * @param {import('express').Response} res - Express response.
   * @param {import('express').NextFunction} next - Express next function.
   * @returns {Promise<void>}
   */
  async function getMonitors(req, res, next) {
    try {
      const statusCounts = await Monitor.aggregate([
        { $group: { _id: '$lastStatus', count: { $sum: 1 } } },
      ]);

      const summary = {
        total: 0,
        up: 0,
        down: 0,
        pending: 0,
      };

      for (const row of statusCounts) {
        const count = Number(row.count) || 0;
        summary.total += count;
        if (row._id === 'UP') {
          summary.up = count;
        } else if (row._id === 'DOWN') {
          summary.down = count;
        } else if (row._id === 'PENDING') {
          summary.pending = count;
        }
      }

      const filter = {};
      if (req.query && req.query.status) {
        filter.lastStatus = req.query.status;
      }

      const monitors = await Monitor.find(filter).sort({ createdAt: -1 });

      res.status(200).json({
        success: true,
        data: {
          summary,
          monitors,
        },
      });
    } catch (err) {
      next(err);
    }
  }

  /**
   * POST /api/monitors
   * Create a new API monitor configuration.
   *
   * @param {import('express').Request} req - Express request.
   * @param {import('express').Response} res - Express response.
   * @param {import('express').NextFunction} next - Express next function.
   * @returns {Promise<void>}
   */
  async function createMonitor(req, res, next) {
    try {
      const payload = pickAllowedFields(req.body, ALLOWED_MONITOR_FIELDS);
      const monitor = await Monitor.create(payload);

      emitAuditLog(logger, 'monitor.create', {
        monitorId: String(monitor._id),
        name: monitor.name,
        url: monitor.url,
        method: monitor.method,
        ip: req.ip,
      });

      res.status(201).json({
        success: true,
        data: monitor,
      });
    } catch (err) {
      next(err);
    }
  }

  /**
   * GET /api/monitors/:id
   * Fetch a single monitor along with aggregated 24-hour uptime and latency statistics.
   *
   * @param {import('express').Request} req - Express request.
   * @param {import('express').Response} res - Express response.
   * @param {import('express').NextFunction} next - Express next function.
   * @returns {Promise<void>}
   */
  async function getMonitorById(req, res, next) {
    try {
      const monitor = await Monitor.findById(req.params.id);
      if (!monitor) {
        throw new AppError('Monitor not found', 404);
      }

      const since = new Date(Date.now() - 24 * 60 * 60 * 1000);
      const aggregation = await CheckLog.aggregate([
        {
          $match: {
            monitorId: monitor._id,
            checkedAt: { $gte: since },
          },
        },
        {
          $group: {
            _id: null,
            totalChecks: { $sum: 1 },
            upChecks: {
              $sum: {
                $cond: [{ $eq: ['$status', 'UP'] }, 1, 0],
              },
            },
            avgLatency: { $avg: '$latencyMs' },
          },
        },
      ]);

      const rawStats = aggregation[0] || { totalChecks: 0, upChecks: 0, avgLatency: null };
      const totalChecks = Number(rawStats.totalChecks) || 0;
      const upChecks = Number(rawStats.upChecks) || 0;
      const avgLatency = rawStats.avgLatency;

      const stats24h = {
        totalChecks,
        uptimePercent: totalChecks === 0
          ? null
          : Number(((upChecks / totalChecks) * 100).toFixed(2)),
        avgLatencyMs: totalChecks === 0 || avgLatency === null || avgLatency === undefined
          ? null
          : Math.round(avgLatency),
      };

      res.status(200).json({
        success: true,
        data: {
          monitor,
          stats24h,
        },
      });
    } catch (err) {
      next(err);
    }
  }

  /**
   * PATCH /api/monitors/:id
   * Update whitelisted fields on an existing monitor.
   *
   * @param {import('express').Request} req - Express request.
   * @param {import('express').Response} res - Express response.
   * @param {import('express').NextFunction} next - Express next function.
   * @returns {Promise<void>}
   */
  async function updateMonitor(req, res, next) {
    try {
      const updates = pickAllowedFields(req.body, ALLOWED_MONITOR_FIELDS);
      const updatedMonitor = await Monitor.findByIdAndUpdate(
        req.params.id,
        updates,
        { new: true, runValidators: true }
      );

      if (!updatedMonitor) {
        throw new AppError('Monitor not found', 404);
      }

      emitAuditLog(logger, 'monitor.update', {
        monitorId: String(updatedMonitor._id),
        updatedFields: Object.keys(updates),
        ip: req.ip,
      });

      res.status(200).json({
        success: true,
        data: updatedMonitor,
      });
    } catch (err) {
      next(err);
    }
  }

  /**
   * DELETE /api/monitors/:id
   * Delete a monitor and cascade-delete all associated check logs.
   *
   * @param {import('express').Request} req - Express request.
   * @param {import('express').Response} res - Express response.
   * @param {import('express').NextFunction} next - Express next function.
   * @returns {Promise<void>}
   */
  async function deleteMonitor(req, res, next) {
    try {
      const deletedMonitor = await Monitor.findByIdAndDelete(req.params.id);
      if (!deletedMonitor) {
        throw new AppError('Monitor not found', 404);
      }

      const logDeletion = await CheckLog.deleteMany({ monitorId: req.params.id });

      emitAuditLog(logger, 'monitor.delete', {
        monitorId: req.params.id,
        name: deletedMonitor.name,
        deletedLogsCount: logDeletion?.deletedCount ?? 0,
        ip: req.ip,
      });

      res.status(200).json({
        success: true,
        data: {
          deletedId: req.params.id,
        },
      });
    } catch (err) {
      next(err);
    }
  }

  /**
   * POST /api/monitors/:id/check
   * Trigger an immediate on-demand health check for the specified monitor.
   *
   * @param {import('express').Request} req - Express request.
   * @param {import('express').Response} res - Express response.
   * @param {import('express').NextFunction} next - Express next function.
   * @returns {Promise<void>}
   */
  async function checkMonitorNow(req, res, next) {
    try {
      const monitor = await Monitor.findById(req.params.id);
      if (!monitor) {
        throw new AppError('Monitor not found', 404);
      }

      const result = await runMonitorCheck(monitor);

      emitAuditLog(logger, 'monitor.manual_check', {
        monitorId: String(monitor._id),
        status: result?.log?.status,
        latencyMs: result?.log?.latencyMs,
        ip: req.ip,
      });

      res.status(200).json({
        success: true,
        data: {
          monitor: result.monitor,
          log: result.log,
        },
      });
    } catch (err) {
      next(err);
    }
  }

  /**
   * GET /api/monitors/:id/logs?limit=50
   * Retrieve recent check logs for a monitor sorted newest-first.
   *
   * @param {import('express').Request} req - Express request.
   * @param {import('express').Response} res - Express response.
   * @param {import('express').NextFunction} next - Express next function.
   * @returns {Promise<void>}
   */
  async function getMonitorLogs(req, res, next) {
    try {
      const exists = await Monitor.exists({ _id: req.params.id });
      if (!exists) {
        throw new AppError('Monitor not found', 404);
      }

      const parsedLimit = req.query && req.query.limit !== undefined
        ? Number(req.query.limit)
        : 50;
      const limit = Number.isFinite(parsedLimit) && parsedLimit > 0
        ? Math.min(Math.floor(parsedLimit), 500)
        : 50;

      const logs = await CheckLog.find({ monitorId: req.params.id })
        .sort({ checkedAt: -1 })
        .limit(limit);

      res.status(200).json({
        success: true,
        data: logs,
      });
    } catch (err) {
      next(err);
    }
  }

  return {
    healthCheck,
    getMonitors,
    createMonitor,
    getMonitorById,
    updateMonitor,
    deleteMonitor,
    checkMonitorNow,
    getMonitorLogs,
  };
}

const defaultController = createMonitorController();

module.exports = {
  ...defaultController,
  createMonitorController,
};
