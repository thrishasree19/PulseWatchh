'use strict';

const { z } = require('zod');
const mongoose = require('mongoose');

/**
 * Zod schema validating a MongoDB ObjectId string.
 * @type {z.ZodEffects<z.ZodString, string, string>}
 */
const objectIdSchema = z
  .string()
  .refine((val) => mongoose.Types.ObjectId.isValid(val), 'Invalid monitor ID format');

/**
 * Zod schema validating a trimmed HTTP or HTTPS URL string.
 * @type {z.ZodEffects<z.ZodString, string, string>}
 */
const httpUrlSchema = z
  .string()
  .trim()
  .min(1, 'URL is required')
  .refine((val) => {
    try {
      const u = new URL(val);
      return u.protocol === 'http:' || u.protocol === 'https:';
    } catch {
      return false;
    }
  }, 'URL must be a valid http:// or https:// URL');

/**
 * Validation schema for POST /api/monitors.
 * Parses `{ body, query, params }`.
 */
const createMonitorSchema = z.object({
  body: z.object({
    name: z
      .string()
      .trim()
      .min(1, 'Name is required')
      .max(100, 'Name must be 100 characters or fewer'),
    url: httpUrlSchema,
    method: z.enum(['GET', 'HEAD']).optional().default('GET'),
    expectedStatus: z.number().int().min(100).max(599).optional().default(200),
    intervalMinutes: z
      .number()
      .int()
      .refine((v) => [1, 5, 15].includes(v), 'intervalMinutes must be 1, 5, or 15')
      .optional()
      .default(5),
    timeoutMs: z.number().int().min(1000).max(15000).optional().default(5000),
    isActive: z.boolean().optional().default(true)
  })
});

/**
 * Validation schema for PATCH /api/monitors/:id.
 * Parses `{ body, query, params }`.
 */
const updateMonitorSchema = z.object({
  params: z.object({
    id: objectIdSchema
  }),
  body: z
    .object({
      name: z.string().trim().min(1).max(100).optional(),
      url: httpUrlSchema.optional(),
      method: z.enum(['GET', 'HEAD']).optional(),
      expectedStatus: z.number().int().min(100).max(599).optional(),
      intervalMinutes: z
        .number()
        .int()
        .refine((v) => [1, 5, 15].includes(v), 'intervalMinutes must be 1, 5, or 15')
        .optional(),
      timeoutMs: z.number().int().min(1000).max(15000).optional(),
      isActive: z.boolean().optional()
    })
    .refine((data) => Object.keys(data).length > 0, 'At least one field must be provided for update')
});

/**
 * Validation schema for routes with `:id` monitor path parameter.
 * Parses `{ body, query, params }`.
 */
const monitorIdParamSchema = z.object({
  params: z.object({
    id: objectIdSchema
  })
});

/**
 * Validation schema for GET /api/monitors with optional `status` filter.
 * Parses `{ body, query, params }`.
 */
const listMonitorsSchema = z.object({
  query: z.object({
    status: z.enum(['UP', 'DOWN', 'PENDING']).optional()
  })
});

/**
 * Validation schema for GET /api/monitors/:id/logs with optional `limit`.
 * Parses `{ body, query, params }`.
 */
const monitorLogsSchema = z.object({
  params: z.object({
    id: objectIdSchema
  }),
  query: z.object({
    limit: z.coerce.number().int().min(1).max(200).optional().default(50)
  })
});

module.exports = {
  objectIdSchema,
  httpUrlSchema,
  createMonitorSchema,
  updateMonitorSchema,
  monitorIdParamSchema,
  listMonitorsSchema,
  monitorLogsSchema
};
