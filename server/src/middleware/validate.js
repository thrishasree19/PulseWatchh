'use strict';

/**
 * @typedef {Object} ValidationIssue
 * @property {string} path - Dot-separated path to the invalid field.
 * @property {string} message - Human-readable validation error message.
 */

/**
 * @typedef {Object} ZodLikeSchema
 * @property {(input: { body: unknown, query: unknown, params: unknown }) => {
 *   success: boolean,
 *   data?: { body?: unknown, query?: unknown, params?: unknown },
 *   error?: { issues: Array<{ path: Array<string|number>, message: string }> }
 * }} safeParse
 */

/**
 * Express middleware factory that validates `req.body`, `req.query`, and `req.params`
 * against a Zod schema using `safeParse`. Fails closed with HTTP 400 on invalid input.
 *
 * @param {ZodLikeSchema} schema - Zod schema expecting `{ body, query, params }`.
 * @returns {import('express').RequestHandler} Express validation middleware.
 */
function validate(schema) {
  if (!schema || typeof schema.safeParse !== 'function') {
    throw new TypeError('validate middleware requires a valid Zod schema with safeParse()');
  }

  return function validateRequest(req, res, next) {
    try {
      const result = schema.safeParse({
        body: req.body,
        query: req.query,
        params: req.params,
      });

      if (!result.success) {
        /** @type {ValidationIssue[]} */
        const details = (result.error?.issues || []).map((issue) => ({
          path: Array.isArray(issue.path) ? issue.path.join('.') : String(issue.path || ''),
          message: issue.message,
        }));

        return res.status(400).json({
          success: false,
          error: {
            message: 'Validation failed',
            details,
          },
        });
      }

      req.body = result.data?.body ?? req.body;
      req.query = result.data?.query ?? req.query;
      req.params = result.data?.params ?? req.params;

      return next();
    } catch (err) {
      return next(err);
    }
  };
}

validate.validate = validate;

module.exports = validate;
