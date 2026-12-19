/**
 * @fileoverview Jest configuration for PulseWatch backend unit and integration tests.
 */

/** @type {import('jest').Config} */
module.exports = {
  testEnvironment: 'node',
  testMatch: ['**/tests/**/*.test.js'],
  testTimeout: 30000,
  clearMocks: true,
};
