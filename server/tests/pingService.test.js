/**
 * @fileoverview Unit tests for server/src/services/pingService.js using nock HTTP interception.
 */

const nock = require('nock');
const {
  executePing,
  runMonitorCheck,
  classifyPingError,
} = require('../src/services/pingService');

describe('pingService unit tests', () => {
  beforeAll(() => {
    nock.disableNetConnect();
  });

  afterEach(() => {
    if (typeof nock.abortPendingRequests === 'function') {
      nock.abortPendingRequests();
    }
    nock.cleanAll();
  });

  afterAll(() => {
    nock.enableNetConnect();
  });

  describe('module exports', () => {
    it('exports executePing, runMonitorCheck, and classifyPingError functions', () => {
      expect(typeof executePing).toBe('function');
      expect(typeof runMonitorCheck).toBe('function');
      expect(typeof classifyPingError).toBe('function');
    });
  });

  describe('executePing', () => {
    it('returns UP with statusCode 200, numeric latencyMs >= 0, and errorMessage null when target matches expectedStatus', async () => {
      const scope = nock('https://api.example.com')
        .get('/health')
        .reply(200, { status: 'ok' });

      const monitor = {
        url: 'https://api.example.com/health',
        method: 'GET',
        expectedStatus: 200,
        timeoutMs: 2000,
      };

      const result = await executePing(monitor);

      expect(scope.isDone()).toBe(true);
      expect(result.status).toBe('UP');
      expect(result.statusCode).toBe(200);
      expect(typeof result.latencyMs).toBe('number');
      expect(result.latencyMs).toBeGreaterThanOrEqual(0);
      expect(result.errorMessage).toBeNull();
      expect(result.checkedAt).toBeInstanceOf(Date);
    });

    it('supports custom expectedStatus (204) and HEAD method', async () => {
      const scope = nock('https://head.example.com')
        .head('/ping')
        .reply(204);

      const monitor = {
        url: 'https://head.example.com/ping',
        method: 'HEAD',
        expectedStatus: 204,
        timeoutMs: 2000,
      };

      const result = await executePing(monitor);

      expect(scope.isDone()).toBe(true);
      expect(result.status).toBe('UP');
      expect(result.statusCode).toBe(204);
      expect(typeof result.latencyMs).toBe('number');
      expect(result.latencyMs).toBeGreaterThanOrEqual(0);
      expect(result.errorMessage).toBeNull();
      expect(result.checkedAt).toBeInstanceOf(Date);
    });

    it('returns DOWN with statusCode 500 and descriptive errorMessage when target returns unexpected status', async () => {
      const scope = nock('https://failing.example.com')
        .get('/status')
        .reply(500, { error: 'Internal Server Error' });

      const monitor = {
        url: 'https://failing.example.com/status',
        method: 'GET',
        expectedStatus: 200,
        timeoutMs: 2000,
      };

      const result = await executePing(monitor);

      expect(scope.isDone()).toBe(true);
      expect(result.status).toBe('DOWN');
      expect(result.statusCode).toBe(500);
      expect(typeof result.latencyMs).toBe('number');
      expect(result.latencyMs).toBeGreaterThanOrEqual(0);
      expect(typeof result.errorMessage).toBe('string');
      expect(result.errorMessage.trim().length).toBeGreaterThan(0);
      expect(result.checkedAt).toBeInstanceOf(Date);
    });

    it('returns DOWN with statusCode null and timeout errorMessage when target exceeds timeoutMs via delayConnection', async () => {
      const scope = nock('https://slow.example.com')
        .get('/slow')
        .delayConnection(300)
        .reply(200, 'eventually ok');

      const monitor = {
        url: 'https://slow.example.com/slow',
        method: 'GET',
        expectedStatus: 200,
        timeoutMs: 100,
      };

      const result = await executePing(monitor);

      expect(scope.isDone()).toBe(true);
      expect(result.status).toBe('DOWN');
      expect(result.statusCode).toBeNull();
      expect(typeof result.latencyMs).toBe('number');
      expect(result.latencyMs).toBeGreaterThanOrEqual(0);
      expect(typeof result.errorMessage).toBe('string');
      expect(result.errorMessage.toLowerCase()).toMatch(/timed?\s*out|timeout|aborted|exceeded/);
      expect(result.checkedAt).toBeInstanceOf(Date);
    });

    it('returns DOWN with statusCode null and timeout errorMessage when request fails with ECONNABORTED', async () => {
      const scope = nock('https://timeout.example.com')
        .get('/check')
        .replyWithError({
          code: 'ECONNABORTED',
          message: 'timeout of 100ms exceeded',
        });

      const monitor = {
        url: 'https://timeout.example.com/check',
        method: 'GET',
        expectedStatus: 200,
        timeoutMs: 100,
      };

      const result = await executePing(monitor);

      expect(scope.isDone()).toBe(true);
      expect(result.status).toBe('DOWN');
      expect(result.statusCode).toBeNull();
      expect(typeof result.errorMessage).toBe('string');
      expect(result.errorMessage.toLowerCase()).toMatch(/timed?\s*out|timeout|aborted|exceeded/);
      expect(result.checkedAt).toBeInstanceOf(Date);
    });

    it('returns DOWN with statusCode null and descriptive errorMessage on DNS ENOTFOUND error', async () => {
      const scope = nock('https://example.invalid')
        .get('/')
        .replyWithError({
          code: 'ENOTFOUND',
          message: 'getaddrinfo ENOTFOUND example.invalid',
        });

      const monitor = {
        url: 'https://example.invalid/',
        method: 'GET',
        expectedStatus: 200,
        timeoutMs: 2000,
      };

      const result = await executePing(monitor);

      expect(scope.isDone()).toBe(true);
      expect(result.status).toBe('DOWN');
      expect(result.statusCode).toBeNull();
      expect(typeof result.latencyMs).toBe('number');
      expect(result.latencyMs).toBeGreaterThanOrEqual(0);
      expect(typeof result.errorMessage).toBe('string');
      expect(result.errorMessage.trim().length).toBeGreaterThan(0);
      expect(result.checkedAt).toBeInstanceOf(Date);
    });

    it('returns DOWN with statusCode null and descriptive errorMessage on ECONNREFUSED error', async () => {
      const scope = nock('http://unreachable.example.com:9999')
        .get('/health')
        .replyWithError({
          code: 'ECONNREFUSED',
          message: 'connect ECONNREFUSED 127.0.0.1:9999',
        });

      const monitor = {
        url: 'http://unreachable.example.com:9999/health',
        method: 'GET',
        expectedStatus: 200,
        timeoutMs: 2000,
      };

      const result = await executePing(monitor);

      expect(scope.isDone()).toBe(true);
      expect(result.status).toBe('DOWN');
      expect(result.statusCode).toBeNull();
      expect(typeof result.latencyMs).toBe('number');
      expect(result.latencyMs).toBeGreaterThanOrEqual(0);
      expect(typeof result.errorMessage).toBe('string');
      expect(result.errorMessage.trim().length).toBeGreaterThan(0);
      expect(result.checkedAt).toBeInstanceOf(Date);
    });
  });
});
