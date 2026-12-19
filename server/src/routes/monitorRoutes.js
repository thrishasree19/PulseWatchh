'use strict';

const express = require('express');
const validate = require('../middleware/validate');
const {
  createMonitorSchema,
  updateMonitorSchema,
  monitorIdParamSchema,
  listMonitorsSchema,
  monitorLogsSchema,
} = require('../validators/monitorValidator');
const {
  healthCheck,
  getMonitors,
  createMonitor,
  getMonitorById,
  updateMonitor,
  deleteMonitor,
  checkMonitorNow,
  getMonitorLogs,
} = require('../controllers/monitorController');

/**
 * Express router mounting all PulseWatch health and monitor API endpoints under `/api`.
 * @type {import('express').Router}
 */
const router = express.Router();

router.get('/health', healthCheck);

router.get('/monitors', validate(listMonitorsSchema), getMonitors);
router.post('/monitors', validate(createMonitorSchema), createMonitor);
router.get('/monitors/:id', validate(monitorIdParamSchema), getMonitorById);
router.patch('/monitors/:id', validate(updateMonitorSchema), updateMonitor);
router.delete('/monitors/:id', validate(monitorIdParamSchema), deleteMonitor);
router.post('/monitors/:id/check', validate(monitorIdParamSchema), checkMonitorNow);
router.get('/monitors/:id/logs', validate(monitorLogsSchema), getMonitorLogs);

module.exports = router;
