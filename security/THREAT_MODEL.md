# STRIDE Threat Model — Tripline_v2

## 1. System Architecture & Trust Boundaries

- **Untrusted Zone**: Public Internet browsers, automated bots, Stripe webhook callers.
- **Edge / Frontend Zone**: Vercel CDN (`tripline-v2.vercel.app`) / NGINX reverse proxy.
- **Application Zone**: Express.js API (`server/src/app.js` on Render / Docker / K8s).
- **Data & External Zone**: NeonDB PostgreSQL (TLS), Upstash Redis (TLS), Groq LLM API, Stripe API, Gmail SMTP.

---

## 2. STRIDE Analysis

| Category | Threat | Affected Component | Mitigation Implemented |
| :--- | :--- | :--- | :--- |
| **Spoofing** | Forged JWTs using weak fallback secret | `server/src/utils/jwt.js` | Fail-closed in production if `JWT_SECRET` < 32 chars; ephemeral random dev secret |
| **Spoofing** | Brute-forcing 6-digit OTPs or login passwords | `authService.js`, `authRoutes.js` | `crypto.randomInt` OTPs, 5-attempt lockout in Redis, per-route `authLimiter` |
| **Tampering** | Double-booking / overwriting `BOOKED` seats | `seatManagementService.js`, `bookingService.js` | `SELECT ... FOR UPDATE`, atomic seat decrement, DB `status` transition guards |
| **Tampering** | Partial DB writes on failure | `server/src/config/db.js` | Real `BEGIN`/`COMMIT`/`ROLLBACK` transaction lifecycle |
| **Repudiation** | Missing audit trail for security events | `authService.js`, `paymentService.js` | Sensitive tokens removed from logs; structured error status codes |
| **Info Disclosure** | Leaking DB/Stack errors in HTTP 500 | `server/src/app.js` | Generic `'Internal Server Error'` in production for `>= 500` |
| **Info Disclosure** | BOLA/IDOR on Stripe `confirmSession` | `paymentController.js`, `paymentService.js` | Ownership check (`requesterEmail === bookingOwnerEmail`) |
| **Denial of Service** | Unbounded AI prompts / unbounded memory cache / unbounded pagination | `aiController.js`, `redis.js`, `pagination.js` | 500-char prompt cap, `MAX_MEMORY_ENTRIES = 500` LRU eviction, `size <= 100` clamp |
| **Elevation of Privilege** | Self-registration as `ADMIN` | `authController.js`, `authService.js`, `RegisterPage.jsx` | Server forces `'USER'`; UI role selector removed |
