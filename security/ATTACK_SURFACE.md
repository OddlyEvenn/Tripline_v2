# Attack Surface Mapping — Tripline_v2

## 1. Public (Unauthenticated) Endpoints

| Method & Path | Purpose | Controls |
| :--- | :--- | :--- |
| `GET /health`, `GET /api/health` | Health & Keep-Alive check | Exempt from rate limiter; returns static JSON |
| `POST /api/auth/register` | User registration (forces `USER`) | `authLimiter` (15/15m), password >= 8 chars |
| `POST /api/auth/verify-email` | OTP email verification | `authLimiter`, 5-attempt Redis lockout |
| `POST /api/auth/login` | Email/password login | `authLimiter`, generic invalid-credentials error |
| `POST /api/auth/forgot-password` | Password reset request | `authLimiter`, enumeration-safe silent miss |
| `POST /api/auth/reset-password` | Complete password reset | `authLimiter`, password >= 8 chars, expiry check |
| `POST /api/ai/plan-trip` | Natural-language AI Trip Planner | `aiLimiter` (30/15m), 500-char max prompt, JSON schema validation |
| `POST /api/search/routes` | Dijkstra route search | Global limiter (100/15m), normalized cache key |
| `GET /api/stations/*`, `GET /api/routes/popular` | Station & popular route lookup | Parameterized SQL, `limit` clamped `1..50` |
| `POST /api/payment/webhook` | Stripe webhook | Stripe HMAC signature verification (`stripe.webhooks.constructEvent`) |

## 2. Authenticated User Endpoints (`protect` middleware)

- `GET /api/auth/me`, `PUT /api/auth/profile`, `POST /api/auth/logout`
- `POST /api/bookings`, `GET /api/bookings/user`, `GET /api/bookings/:id`, `DELETE /api/bookings/:id`
- `GET /api/tickets/:id/download`
- `POST /api/seats/lock`, `POST /api/seats/unlock`, `GET /api/seats/:tripId`, `GET /api/seats/:tripId/coach/:coachNo`
- `POST /api/payment/create-session`, `POST /api/payment/confirm-session`

## 3. Administrator Endpoints (`protect` + `adminOnly`)

- `/api/admin/carriers`, `/api/admin/vehicles`, `/api/admin/stations`, `/api/admin/trips`, `/api/admin/bookings`, `/api/admin/config`
