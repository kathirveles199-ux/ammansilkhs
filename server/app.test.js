import test from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { buildApp } from './app.js';
import { playbackTokenExpiry, deleteStreamVideo } from './cloudflare.js';

test('API starts, serves the built portal and rejects unauthenticated sessions', async (t) => {
  const app = await buildApp({
    pool: { query: async () => ({ rows: [] }) },
    cfg: {
      appDir: path.resolve('dist'),
      appOrigin: 'http://localhost:5173',
      appExpiresAt: new Date('2027-03-25T23:59:59+05:30'),
      secureCookies: false,
      sessionHours: 12,
      maxUploadBytes: 209715200,
      cfAccountId: '',
      cfApiToken: '',
      cfCustomerCode: '',
    },
    clock: () => new Date('2026-12-25T10:00:00+05:30'),
  });
  t.after(() => app.close());

  const root = await app.inject({ method: 'GET', url: '/' });
  assert.equal(root.statusCode, 200);
  assert.match(root.headers['content-type'], /text\/html/);
  assert.match(root.body, /Private Video Portal/);

  const health = await app.inject({ method: 'GET', url: '/api/health' });
  assert.equal(health.statusCode, 200);
  assert.equal(health.json().ok, true);
  assert.equal(health.headers['cache-control'], 'no-store');

  const session = await app.inject({ method: 'GET', url: '/api/session' });
  assert.equal(session.statusCode, 401);
  assert.equal(session.json().code, 'signedOut');
});

test('repeated invalid login attempts are throttled', async (t) => {
  const app = await buildApp({
    pool: { query: async () => ({ rows: [] }) },
    cfg: {
      appDir: path.resolve('missing-dist-for-login-test'),
      appOrigin: 'http://localhost:5173',
      appExpiresAt: new Date('2027-03-25T23:59:59+05:30'),
      secureCookies: false,
      sessionHours: 12,
      maxUploadBytes: 209715200,
      cfAccountId: '',
      cfApiToken: '',
      cfCustomerCode: '',
    },
    clock: () => new Date('2026-12-25T10:00:00+05:30'),
  });
  t.after(() => app.close());

  for (let i = 0; i < 8; i += 1) {
    const response = await app.inject({
      method: 'POST',
      url: '/api/auth/login',
      payload: { email: 'test@example.com', password: 'wrong-password' },
      remoteAddress: '192.0.2.10',
    });
    assert.equal(response.statusCode, 401);
  }
  const throttled = await app.inject({
    method: 'POST',
    url: '/api/auth/login',
    payload: { email: 'test@example.com', password: 'wrong-password' },
    remoteAddress: '192.0.2.10',
  });
  assert.equal(throttled.statusCode, 429);
  assert.equal(throttled.json().code, 'loginThrottled');
});

test('signed playback tokens never outlive the temporary portal', () => {
  const now = new Date('2026-12-25T10:00:00+05:30');
  const fourHours = Math.floor(now.getTime() / 1000) + 4 * 60 * 60;
  const portalEnd = new Date('2026-12-25T11:00:00+05:30');
  assert.equal(
    playbackTokenExpiry({ appExpiresAt: portalEnd }, now),
    Math.floor(portalEnd.getTime() / 1000),
  );
  assert.equal(
    playbackTokenExpiry({ appExpiresAt: new Date('2026-12-25T20:00:00+05:30') }, now),
    fourHours,
  );
});

test('video cleanup treats an already-removed Stream asset as complete', async () => {
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async () => new Response(
    JSON.stringify({ success: false, errors: [{ message: 'Video not found' }] }),
    { status: 404, headers: { 'Content-Type': 'application/json' } },
  );
  try {
    const result = await deleteStreamVideo({
      cfAccountId: 'test-account',
      cfApiToken: 'test-token',
      cfCustomerCode: 'test-code',
    }, 'already-removed');
    assert.deepEqual(result, { deleted: true, alreadyDeleted: true });
  } finally {
    globalThis.fetch = originalFetch;
  }
});
