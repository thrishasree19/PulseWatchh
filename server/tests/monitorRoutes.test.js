/**
 * @fileoverview Integration tests for PulseWatch REST API routes using supertest, mongodb-memory-server, and nock.
 */

const mongoose = require('mongoose');
const request = require('supertest');
const { MongoMemoryServer } = require('mongodb-memory-server');
const nock = require('nock');

const app = require('../src/app');
const Monitor = require('../src/models/Monitor');
const CheckLog = require('../src/models/CheckLog');

/**
 * Helper to create a monitor via POST /api/monitors with sensible defaults.
 *
 * @param {Object} [overrides={}] - Optional fields to override defaults.
 * @returns {Promise<import('supertest').Response>} Supertest response object.
 */
async function createMonitorRequest(overrides = {}) {
  const payload = {
    name: 'Primary API',
    url: 'https://api.example.com/health',
    method: 'GET',
    intervalMinutes: 1,
    timeoutMs: 5000,
    expectedStatus: 200,
    ...overrides,
  };

  return request(app).post('/api/monitors').send(payload);
}

/**
 * Small deterministic delay helper to ensure distinct timestamps between sequential checks.
 *
 * @param {number} ms - Milliseconds to wait.
 * @returns {Promise<void>}
 */
function delay(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

describe('Monitor API integration tests', () => {
  /** @type {MongoMemoryServer | undefined} */
  let mongoServer;

  beforeAll(async () => {
    mongoServer = await MongoMemoryServer.create();
    const uri = mongoServer.getUri();
    await mongoose.connect(uri);

    nock.disableNetConnect();
    nock.enableNetConnect(/127\.0\.0\.1|localhost/);
  });

  afterEach(async () => {
    if (typeof nock.abortPendingRequests === 'function') {
      nock.abortPendingRequests();
    }
    nock.cleanAll();
    await Promise.all([Monitor.deleteMany({}), CheckLog.deleteMany({})]);
  });

  afterAll(async () => {
    nock.enableNetConnect();
    await mongoose.disconnect();
    if (mongoServer) {
      await mongoServer.stop();
    }
  });

  describe('GET /api/health', () => {
    it('returns 200 with status ok and dbState connected', async () => {
      const res = await request(app).get('/api/health');

      expect(res.status).toBe(200);
      expect(res.body).toEqual({
        success: true,
        data: {
          status: 'ok',
          dbState: 'connected',
        },
      });
    });
  });

  describe('POST /api/monitors', () => {
    it('creates a valid monitor and returns 201', async () => {
      const res = await createMonitorRequest({
        name: 'Auth Service',
        url: 'https://auth.example.com/healthz',
        method: 'GET',
        intervalMinutes: 1,
        timeoutMs: 3000,
        expectedStatus: 200,
      });

      expect(res.status).toBe(201);
      expect(res.body.success).toBe(true);
      expect(res.body.data).toMatchObject({
        name: 'Auth Service',
        url: 'https://auth.example.com/healthz',
        method: 'GET',
        intervalMinutes: 1,
        timeoutMs: 3000,
        expectedStatus: 200,
        lastStatus: 'PENDING',
        isActive: true,
      });
      expect(res.body.data._id).toBeDefined();

      const saved = await Monitor.findById(res.body.data._id);
      expect(saved).not.toBeNull();
      expect(saved.name).toBe('Auth Service');
    });

    it('rejects invalid URL with ftp:// scheme (400)', async () => {
      const res = await createMonitorRequest({ url: 'ftp://bad' });

      expect(res.status).toBe(400);
      expect(res.body.success).toBe(false);
      expect(res.body.error).toBeDefined();
      expect(typeof res.body.error.message).toBe('string');
    });

    it('rejects malformed URL string not-a-url (400)', async () => {
      const res = await createMonitorRequest({ url: 'not-a-url' });

      expect(res.status).toBe(400);
      expect(res.body.success).toBe(false);
      expect(res.body.error).toBeDefined();
      expect(typeof res.body.error.message).toBe('string');
    });

    it('rejects invalid intervalMinutes such as 7 (400)', async () => {
      const res = await createMonitorRequest({ intervalMinutes: 7 });

      expect(res.status).toBe(400);
      expect(res.body.success).toBe(false);
      expect(res.body.error).toBeDefined();
      expect(typeof res.body.error.message).toBe('string');
    });

    it('rejects missing name (400)', async () => {
      const res = await request(app).post('/api/monitors').send({
        url: 'https://api.example.com/health',
        method: 'GET',
        intervalMinutes: 1,
        timeoutMs: 5000,
        expectedStatus: 200,
      });

      expect(res.status).toBe(400);
      expect(res.body.success).toBe(false);
      expect(res.body.error).toBeDefined();
      expect(typeof res.body.error.message).toBe('string');
    });
  });

  describe('GET /api/monitors', () => {
    it('returns all monitors with accurate summary counts and filters by ?status=', async () => {
      const upRes = await createMonitorRequest({
        name: 'UP Monitor',
        url: 'https://up.example.com/health',
      });
      const downRes = await createMonitorRequest({
        name: 'DOWN Monitor',
        url: 'https://down.example.com/health',
      });
      const pendingRes = await createMonitorRequest({
        name: 'PENDING Monitor',
        url: 'https://pending.example.com/health',
      });

      const upId = upRes.body.data._id;
      const downId = downRes.body.data._id;
      const pendingId = pendingRes.body.data._id;

      nock('https://up.example.com').get('/health').reply(200, 'ok');
      nock('https://down.example.com').get('/health').reply(500, 'err');

      await request(app).post(`/api/monitors/${upId}/check`);
      await request(app).post(`/api/monitors/${downId}/check`);

      const listRes = await request(app).get('/api/monitors');
      expect(listRes.status).toBe(200);
      expect(listRes.body.success).toBe(true);
      expect(listRes.body.data.summary).toEqual({
        total: 3,
        up: 1,
        down: 1,
        pending: 1,
      });
      expect(listRes.body.data.monitors).toHaveLength(3);

      const upFilterRes = await request(app).get('/api/monitors?status=UP');
      expect(upFilterRes.status).toBe(200);
      expect(upFilterRes.body.success).toBe(true);
      expect(upFilterRes.body.data.monitors).toHaveLength(1);
      expect(upFilterRes.body.data.monitors[0]._id).toBe(upId);
      expect(upFilterRes.body.data.monitors[0].lastStatus).toBe('UP');

      const downFilterRes = await request(app).get('/api/monitors?status=DOWN');
      expect(downFilterRes.status).toBe(200);
      expect(downFilterRes.body.success).toBe(true);
      expect(downFilterRes.body.data.monitors).toHaveLength(1);
      expect(downFilterRes.body.data.monitors[0]._id).toBe(downId);
      expect(downFilterRes.body.data.monitors[0].lastStatus).toBe('DOWN');

      const pendingFilterRes = await request(app).get('/api/monitors?status=PENDING');
      expect(pendingFilterRes.status).toBe(200);
      expect(pendingFilterRes.body.success).toBe(true);
      expect(pendingFilterRes.body.data.monitors).toHaveLength(1);
      expect(pendingFilterRes.body.data.monitors[0]._id).toBe(pendingId);
      expect(pendingFilterRes.body.data.monitors[0].lastStatus).toBe('PENDING');
    });
  });

  describe('GET /api/monitors/:id', () => {
    it('returns 400 for malformed ObjectId', async () => {
      const res = await request(app).get('/api/monitors/not-a-valid-object-id');

      expect(res.status).toBe(400);
      expect(res.body.success).toBe(false);
      expect(res.body.error).toBeDefined();
      expect(typeof res.body.error.message).toBe('string');
    });

    it('returns 404 for non-existent valid ObjectId', async () => {
      const missingId = new mongoose.Types.ObjectId().toString();
      const res = await request(app).get(`/api/monitors/${missingId}`);

      expect(res.status).toBe(404);
      expect(res.body.success).toBe(false);
      expect(res.body.error).toBeDefined();
      expect(typeof res.body.error.message).toBe('string');
    });

    it('computes accurate stats24h (totalChecks, uptimePercent, avgLatencyMs) after multiple checks', async () => {
      const createRes = await createMonitorRequest({
        name: 'Stats API',
        url: 'https://stats.example.com/health',
      });
      const monitorId = createRes.body.data._id;

      nock('https://stats.example.com')
        .get('/health')
        .reply(200, 'ok')
        .get('/health')
        .reply(200, 'ok')
        .get('/health')
        .reply(503, 'unavailable');

      const check1 = await request(app).post(`/api/monitors/${monitorId}/check`);
      const check2 = await request(app).post(`/api/monitors/${monitorId}/check`);
      const check3 = await request(app).post(`/api/monitors/${monitorId}/check`);

      const latencies = [
        check1.body.data.log.latencyMs,
        check2.body.data.log.latencyMs,
        check3.body.data.log.latencyMs,
      ];
      const expectedAvgLatency =
        latencies.reduce((sum, val) => sum + val, 0) / latencies.length;

      const detailRes = await request(app).get(`/api/monitors/${monitorId}`);

      expect(detailRes.status).toBe(200);
      expect(detailRes.body.success).toBe(true);
      expect(detailRes.body.data.monitor._id).toBe(monitorId);
      expect(detailRes.body.data.stats24h).toBeDefined();
      expect(detailRes.body.data.stats24h.totalChecks).toBe(3);
      expect(detailRes.body.data.stats24h.uptimePercent).toBeCloseTo(66.67, 1);
      expect(typeof detailRes.body.data.stats24h.avgLatencyMs).toBe('number');
      expect(detailRes.body.data.stats24h.avgLatencyMs).toBeGreaterThanOrEqual(0);
      expect(
        Math.abs(detailRes.body.data.stats24h.avgLatencyMs - expectedAvgLatency)
      ).toBeLessThanOrEqual(1);
    });
  });

  describe('POST /api/monitors/:id/check', () => {
    it('executes mocked ping via nock, creates a CheckLog, updates Monitor.lastStatus, and returns 200', async () => {
      const createRes = await createMonitorRequest({
        name: 'Checkable Service',
        url: 'https://service.example.com/ping',
      });
      const monitorId = createRes.body.data._id;

      const scope = nock('https://service.example.com')
        .get('/ping')
        .reply(200, { healthy: true });

      const checkRes = await request(app).post(`/api/monitors/${monitorId}/check`);

      expect(scope.isDone()).toBe(true);
      expect(checkRes.status).toBe(200);
      expect(checkRes.body.success).toBe(true);
      expect(checkRes.body.data.monitor._id).toBe(monitorId);
      expect(checkRes.body.data.monitor.lastStatus).toBe('UP');
      expect(checkRes.body.data.log).toMatchObject({
        status: 'UP',
        statusCode: 200,
        errorMessage: null,
      });
      expect(typeof checkRes.body.data.log.latencyMs).toBe('number');
      expect(checkRes.body.data.log.latencyMs).toBeGreaterThanOrEqual(0);

      const updatedMonitor = await Monitor.findById(monitorId);
      expect(updatedMonitor.lastStatus).toBe('UP');

      const logCount = await CheckLog.countDocuments();
      expect(logCount).toBe(1);
    });

    it('updates Monitor.lastStatus to DOWN when mocked target returns 500', async () => {
      const createRes = await createMonitorRequest({
        name: 'Failing Service',
        url: 'https://broken.example.com/ping',
      });
      const monitorId = createRes.body.data._id;

      nock('https://broken.example.com').get('/ping').reply(500, 'fail');

      const checkRes = await request(app).post(`/api/monitors/${monitorId}/check`);

      expect(checkRes.status).toBe(200);
      expect(checkRes.body.success).toBe(true);
      expect(checkRes.body.data.monitor.lastStatus).toBe('DOWN');
      expect(checkRes.body.data.log.status).toBe('DOWN');
      expect(checkRes.body.data.log.statusCode).toBe(500);
      expect(typeof checkRes.body.data.log.errorMessage).toBe('string');
      expect(checkRes.body.data.log.errorMessage.length).toBeGreaterThan(0);
    });
  });

  describe('GET /api/monitors/:id/logs', () => {
    it('returns logs sorted newest first and respects the limit query parameter', async () => {
      const createRes = await createMonitorRequest({
        name: 'Logs API',
        url: 'https://logs.example.com/health',
      });
      const monitorId = createRes.body.data._id;

      nock('https://logs.example.com')
        .get('/health')
        .reply(200, 'first')
        .get('/health')
        .reply(500, 'second')
        .get('/health')
        .reply(200, 'third');

      await request(app).post(`/api/monitors/${monitorId}/check`);
      await delay(15);
      await request(app).post(`/api/monitors/${monitorId}/check`);
      await delay(15);
      await request(app).post(`/api/monitors/${monitorId}/check`);

      const limitedRes = await request(app).get(
        `/api/monitors/${monitorId}/logs?limit=2`
      );

      expect(limitedRes.status).toBe(200);
      expect(limitedRes.body.success).toBe(true);
      expect(Array.isArray(limitedRes.body.data)).toBe(true);
      expect(limitedRes.body.data).toHaveLength(2);

      const [newest, secondNewest] = limitedRes.body.data;
      expect(new Date(newest.checkedAt).getTime()).toBeGreaterThanOrEqual(
        new Date(secondNewest.checkedAt).getTime()
      );
      expect(newest.statusCode).toBe(200);
      expect(secondNewest.statusCode).toBe(500);

      const allLogsRes = await request(app).get(
        `/api/monitors/${monitorId}/logs?limit=50`
      );
      expect(allLogsRes.status).toBe(200);
      expect(allLogsRes.body.data).toHaveLength(3);
    });
  });

  describe('PATCH /api/monitors/:id', () => {
    it('toggles isActive and updates monitor fields (200)', async () => {
      const createRes = await createMonitorRequest({
        name: 'Original Name',
        url: 'https://patch.example.com/v1',
        intervalMinutes: 1,
      });
      const monitorId = createRes.body.data._id;

      const patchRes = await request(app)
        .patch(`/api/monitors/${monitorId}`)
        .send({
          isActive: false,
          name: 'Updated Name',
          intervalMinutes: 5,
        });

      expect(patchRes.status).toBe(200);
      expect(patchRes.body.success).toBe(true);
      expect(patchRes.body.data).toMatchObject({
        _id: monitorId,
        isActive: false,
        name: 'Updated Name',
        intervalMinutes: 5,
      });

      const persisted = await Monitor.findById(monitorId);
      expect(persisted.isActive).toBe(false);
      expect(persisted.name).toBe('Updated Name');
      expect(persisted.intervalMinutes).toBe(5);
    });
  });

  describe('DELETE /api/monitors/:id', () => {
    it('deletes the monitor and cascades deletion of its CheckLog records (200)', async () => {
      const createRes = await createMonitorRequest({
        name: 'Disposable API',
        url: 'https://delete.example.com/health',
      });
      const monitorId = createRes.body.data._id;

      nock('https://delete.example.com')
        .get('/health')
        .reply(200, 'ok')
        .get('/health')
        .reply(200, 'ok');

      await request(app).post(`/api/monitors/${monitorId}/check`);
      await request(app).post(`/api/monitors/${monitorId}/check`);

      expect(await CheckLog.countDocuments()).toBe(2);

      const deleteRes = await request(app).delete(`/api/monitors/${monitorId}`);

      expect(deleteRes.status).toBe(200);
      expect(deleteRes.body).toEqual({
        success: true,
        data: {
          deletedId: monitorId,
        },
      });

      const deletedMonitor = await Monitor.findById(monitorId);
      expect(deletedMonitor).toBeNull();

      const remainingLogs = await CheckLog.countDocuments();
      expect(remainingLogs).toBe(0);
    });
  });
});
