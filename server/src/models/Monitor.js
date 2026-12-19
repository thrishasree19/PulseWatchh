'use strict';

const mongoose = require('mongoose');

/**
 * Validate that a string is a syntactically valid http:// or https:// URL.
 *
 * @param {string} value - URL candidate to validate.
 * @returns {boolean} True if valid HTTP/HTTPS URL, false otherwise.
 */
function isValidHttpUrl(value) {
  if (typeof value !== 'string' || value.trim().length === 0) {
    return false;
  }
  try {
    const parsed = new URL(value);
    return parsed.protocol === 'http:' || parsed.protocol === 'https:';
  } catch {
    return false;
  }
}

/**
 * @typedef {Object} MonitorDocument
 * @property {mongoose.Types.ObjectId} _id
 * @property {string} name
 * @property {string} url
 * @property {'GET' | 'HEAD'} method
 * @property {number} expectedStatus
 * @property {1 | 5 | 15} intervalMinutes
 * @property {number} timeoutMs
 * @property {boolean} isActive
 * @property {'UP' | 'DOWN' | 'PENDING'} lastStatus
 * @property {number | null} lastLatencyMs
 * @property {Date | null} lastCheckedAt
 * @property {Date} createdAt
 * @property {Date} updatedAt
 */

/**
 * Mongoose schema for monitored HTTP/HTTPS endpoints.
 * @type {mongoose.Schema<MonitorDocument>}
 */
const monitorSchema = new mongoose.Schema(
  {
    name: {
      type: String,
      required: [true, 'Monitor name is required'],
      trim: true,
      maxlength: [100, 'Monitor name must be 100 characters or fewer']
    },
    url: {
      type: String,
      required: [true, 'Monitor URL is required'],
      trim: true,
      validate: {
        validator: isValidHttpUrl,
        message: 'URL must be a valid http:// or https:// URL'
      }
    },
    method: {
      type: String,
      enum: ['GET', 'HEAD'],
      default: 'GET'
    },
    expectedStatus: {
      type: Number,
      default: 200,
      min: [100, 'expectedStatus must be at least 100'],
      max: [599, 'expectedStatus must be at most 599']
    },
    intervalMinutes: {
      type: Number,
      enum: [1, 5, 15],
      default: 5
    },
    timeoutMs: {
      type: Number,
      default: 5000,
      min: [1000, 'timeoutMs must be at least 1000'],
      max: [15000, 'timeoutMs must be at most 15000']
    },
    isActive: {
      type: Boolean,
      default: true
    },
    lastStatus: {
      type: String,
      enum: ['UP', 'DOWN', 'PENDING'],
      default: 'PENDING'
    },
    lastLatencyMs: {
      type: Number,
      default: null
    },
    lastCheckedAt: {
      type: Date,
      default: null
    }
  },
  {
    timestamps: true
  }
);

monitorSchema.index({ isActive: 1, lastCheckedAt: 1 });
monitorSchema.index({ lastStatus: 1 });

/**
 * Mongoose model for Monitor documents.
 * @type {mongoose.Model<MonitorDocument>}
 */
const Monitor = mongoose.models.Monitor || mongoose.model('Monitor', monitorSchema);

module.exports = Monitor;
