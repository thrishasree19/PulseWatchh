'use strict';

const mongoose = require('mongoose');

/**
 * @typedef {Object} CheckLogDocument
 * @property {mongoose.Types.ObjectId} _id
 * @property {mongoose.Types.ObjectId} monitorId
 * @property {'UP' | 'DOWN'} status
 * @property {number | null} statusCode
 * @property {number} latencyMs
 * @property {string | null} errorMessage
 * @property {Date} checkedAt
 */

/**
 * Mongoose schema for individual endpoint health check execution logs.
 * Automatically expires entries after 7 days (604800 seconds) via TTL index.
 * @type {mongoose.Schema<CheckLogDocument>}
 */
const checkLogSchema = new mongoose.Schema({
  monitorId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'Monitor',
    required: [true, 'monitorId is required']
  },
  status: {
    type: String,
    enum: ['UP', 'DOWN'],
    required: [true, 'Check status is required']
  },
  statusCode: {
    type: Number,
    default: null
  },
  latencyMs: {
    type: Number,
    required: [true, 'latencyMs is required'],
    min: [0, 'latencyMs cannot be negative']
  },
  errorMessage: {
    type: String,
    default: null
  },
  checkedAt: {
    type: Date,
    default: Date.now
  }
});

checkLogSchema.index({ monitorId: 1, checkedAt: -1 });
checkLogSchema.index({ checkedAt: 1 }, { expireAfterSeconds: 604800 });

/**
 * Mongoose model for CheckLog documents.
 * @type {mongoose.Model<CheckLogDocument>}
 */
const CheckLog = mongoose.models.CheckLog || mongoose.model('CheckLog', checkLogSchema);

module.exports = CheckLog;
