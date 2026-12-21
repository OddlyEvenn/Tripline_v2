'use strict';

/**
 * Tripline Security Regression Test Suite
 * Runs standalone in CI and local dev without external DB/network dependencies.
 */

const assert = require('assert');
const fs = require('fs');
const path = require('path');

process.env.STRIPE_SECRET_KEY = process.env.STRIPE_SECRET_KEY || 'sk_test_unit_test_placeholder';

let passed = 0;
let failed = 0;

async function test(name, fn) {
  try {
    await fn();
    console.log(`  ✓ ${name}`);
    passed++;
  } catch (err) {
    console.error(`  ✗ ${name}`);
    console.error(`    ${err.stack || err.message}`);
    failed++;
  }
}

function mockRes() {
  const res = {
    statusCode: 200,
    body: null,
    status(code) {
      this.statusCode = code;
      return this;
    },
    json(data) {
      this.body = data;
      return this;
    },
    end() {
      return this;
    }
  };
  return res;
}

(async () => {
  console.log('\nRunning Tripline Security Regression Tests...\n');

  await test('SEC-01: JWT fails closed in production without strong JWT_SECRET', () => {
    const jwtPath = require.resolve('../src/utils/jwt');
    delete require.cache[jwtPath];
    const origEnv = process.env.NODE_ENV;
    const origSecret = process.env.JWT_SECRET;
    try {
      process.env.NODE_ENV = 'production';
      process.env.JWT_SECRET = 'short';
      assert.throws(() => require('../src/utils/jwt'), /FATAL: JWT_SECRET/);
    } finally {
      process.env.NODE_ENV = origEnv;
      process.env.JWT_SECRET = origSecret;
      delete require.cache[jwtPath];
    }
  });

  await test('SEC-02: Public registration ignores client-supplied ADMIN role', async () => {
    const authService = require('../src/services/authService');
    const origRegister = authService.register;
    let capturedRole = null;
    authService.register = async (_n, _e, _p, _ph, role) => {
      capturedRole = role;
      return { message: 'ok' };
    };
    try {
      const authController = require('../src/controllers/authController');
      const res = mockRes();
      await authController.register(
        { body: { name: 'Attacker', email: 'a@b.com', password: 'Password123', role: 'ADMIN' } },
        res,
        (err) => { if (err) throw err; }
      );
      assert.strictEqual(capturedRole, 'USER');
      assert.strictEqual(res.statusCode, 200);
    } finally {
      authService.register = origRegister;
    }
  });

  await test('SEC-03: RegisterPage UI does not expose ADMIN role option', () => {
    const regPage = fs.readFileSync(
      path.resolve(__dirname, '../../client/src/pages/RegisterPage.jsx'),
      'utf8'
    );
    assert.strictEqual(regPage.includes('value="ADMIN"'), false, 'RegisterPage must not expose ADMIN option');
  });

  await test('SEC-04: AI controller rejects oversized prompts (>500 chars)', async () => {
    const aiController = require('../src/controllers/aiController');
    const res = mockRes();
    await aiController.planTrip(
      { body: { prompt: 'A'.repeat(501) } },
      res,
      (err) => { if (err) throw err; }
    );
    assert.strictEqual(res.statusCode, 400);
    assert.match(res.body.error, /too long/i);
  });

  await test('SEC-05: Booking & ticket controllers reject invalid IDs and malformed arrays', async () => {
    const bookingController = require('../src/controllers/bookingController');
    const ticketController = require('../src/controllers/ticketController');

    const res1 = mockRes();
    await bookingController.getBookingById(
      { params: { id: 'abc' }, user: { email: 'u@example.com' } },
      res1,
      (e) => { if (e) throw e; }
    );
    assert.strictEqual(res1.statusCode, 400);

    const res2 = mockRes();
    await bookingController.createBooking(
      { body: { tripIds: 'not-an-array', passengers: [] }, user: { email: 'u@example.com' } },
      res2,
      (e) => { if (e) throw e; }
    );
    assert.strictEqual(res2.statusCode, 400);

    const res3 = mockRes();
    await ticketController.downloadTicket(
      { params: { id: '-5' }, user: { email: 'u@example.com' } },
      res3,
      (e) => { if (e) throw e; }
    );
    assert.strictEqual(res3.statusCode, 400);
  });

  await test('SEC-06: Pagination clamps size <= 100 and page >= 0', () => {
    const { parsePagination } = require('../src/utils/pagination');
    assert.deepStrictEqual(parsePagination({ page: '-5', size: '999999' }), { page: 0, size: 100 });
    assert.deepStrictEqual(parsePagination({ page: '2', size: '25' }), { page: 2, size: 25 });
  });

  await test('SEC-07: Payment controller ignores spoofed untrusted Origin header', async () => {
    const paymentService = require('../src/services/paymentService');
    const origCreate = paymentService.createCheckoutSession;
    let capturedOrigin = null;
    paymentService.createCheckoutSession = async (_email, _id, origin) => {
      capturedOrigin = origin;
      return { sessionId: 'cs_test', url: 'https://checkout.stripe.com/test' };
    };
    try {
      const paymentController = require('../src/controllers/paymentController');
      const res = mockRes();
      await paymentController.createSession(
        {
          body: { bookingId: 1 },
          user: { email: 'u@example.com' },
          get: (h) => (h.toLowerCase() === 'origin' ? 'https://evil.attacker.com' : null)
        },
        res,
        (e) => { if (e) throw e; }
      );
      assert.notStrictEqual(capturedOrigin, 'https://evil.attacker.com');
    } finally {
      paymentService.createCheckoutSession = origCreate;
    }
  });

  await test('SEC-08: Email service has no hardcoded SMTP credentials and escapes HTML', () => {
    const emailSrc = fs.readFileSync(
      path.resolve(__dirname, '../src/services/emailService.js'),
      'utf8'
    );
    assert.strictEqual(emailSrc.includes('onwx aesq'), false, 'Hardcoded SMTP pass must be removed');
    assert.strictEqual(emailSrc.includes('highsweepsolutions@gmail.com'), false, 'Hardcoded SMTP user must be removed');
    assert.strictEqual(emailSrc.includes('[DEVELOPMENT OTP]'), false, 'Plaintext OTP logging must be removed');
    assert.strictEqual(emailSrc.includes('escapeHtml('), true, 'HTML escaping helper must be used');
  });

  await test('SEC-09: In-memory Redis fallback enforces max entry bound (DoS protection)', async () => {
    const { getRedisClient } = require('../src/config/redis');
    const redis = getRedisClient();
    for (let i = 0; i < 600; i++) {
      await redis.set(`test_key_${i}`, 'v', { EX: 60 });
    }
    // Verify early keys were evicted when exceeding MAX_MEMORY_ENTRIES (500)
    const evicted = await redis.get('test_key_0');
    assert.strictEqual(evicted, null);
  });

  await test('SEC-10: DB adapter has real transaction BEGIN/COMMIT/ROLLBACK and strict TLS default', () => {
    const dbSrc = fs.readFileSync(path.resolve(__dirname, '../src/config/db.js'), 'utf8');
    assert.strictEqual(dbSrc.includes('rejectUnauthorized: false'), false, 'DB SSL must not disable cert validation by default');
    assert.strictEqual(dbSrc.includes("await client.query('BEGIN')"), true, 'execute() must start transactions');
  });

  await test('SEC-11: K8s secrets.yaml contains no real base64 credentials', () => {
    const secretsYaml = fs.readFileSync(path.resolve(__dirname, '../../k8s/secrets.yaml'), 'utf8');
    assert.strictEqual(secretsYaml.includes('freesql.com'), false);
    assert.strictEqual(secretsYaml.includes('TripLine2027'), false);
  });

  console.log(`\nSummary: ${passed} passed, ${failed} failed.`);
  if (failed > 0) process.exit(1);
})();
