# Security Baseline & Controls — Tripline_v2

1. **Authentication & Authorization**:
   - Public registration strictly assigns `role = 'USER'`.
   - JWT requires `JWT_SECRET >= 32` characters in `NODE_ENV=production` (fails closed).
   - OTPs generated with `crypto.randomInt(100000, 1000000)` and locked after 5 failed attempts.
   - Route-level rate limiting on `/api/auth/*` (15 req / 15 min) and `/api/ai/plan-trip` (30 req / 15 min).
2. **Data & Concurrency Integrity**:
   - PostgreSQL adapter starts ACID transactions (`BEGIN`) on mutating/locking queries with `COMMIT`/`ROLLBACK` and strict TLS (`rejectUnauthorized !== 'false'`).
   - Seat locking and booking confirmation enforce `SELECT ... FOR UPDATE`, atomic seat decrements, Redis lock ownership, and DB `status` transition guards.
3. **CI/CD Security Gates**:
   - `.github/workflows/ci.yml` enforces `permissions: { contents: read }`, `npm audit --audit-level=high` on `server` and `client`, and `node server/tests/security.regression.test.js`.
