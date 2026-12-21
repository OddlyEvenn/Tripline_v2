# Remediation Log — Tripline_v2

All remediations were implemented on branch `security/audit-and-remediation` (not merged to `main`).

| ID | Files Modified | Summary of Fix |
| :--- | :--- | :--- |
| **VULN-001** | `server/src/controllers/authController.js`, `server/src/services/authService.js`, `client/src/pages/RegisterPage.jsx` | Ignored client `role`, forced `'USER'` on public registration, removed `ADMIN` `<option>` from UI. |
| **VULN-002 / 008** | `server/src/services/seatManagementService.js`, `server/src/services/bookingService.js` | Added `SELECT ... FOR UPDATE`, atomic `available_seats` decrement, Redis lock-owner check, and DB `status` transition guards (`rowCount === 0` throws `409`). |
| **VULN-003 / 018** | `server/src/config/db.js` | Enabled automatic `BEGIN` on mutating/locking SQL and `ROLLBACK` cleanup on `close()`; enabled strict TLS (`rejectUnauthorized !== 'false'`). |
| **VULN-004 / 007 / 017** | `server/src/services/emailService.js` | Removed hardcoded SMTP credentials and plaintext OTP/token logs; added `escapeHtml()` and `sanitizeHeaderValue()`. |
| **VULN-005** | `k8s/secrets.yaml`, `k8s/configmaps.yaml`, `.gitignore` | Replaced real/base64 credentials with placeholders; ignored `k8s/secrets.local.yaml` and `.env.*`. |
| **VULN-006** | `server/src/utils/jwt.js` | Removed `'default_secret'`; fails closed in production if `JWT_SECRET` < 32 chars. |
| **VULN-009 / 010** | `docker-compose.yml`, `docker-compose.local.yml`, `docker-compose.ec2.yml`, `setup_ssl_certs.sh` | Removed `:-tripline_redis_secret` default; restricted `privkey.pem` to `chmod 600`. |
| **VULN-012 / 013** | `server/src/controllers/paymentController.js`, `server/src/services/paymentService.js`, `client/src/pages/BookingPage.jsx` | Enforced booking ownership on `confirmSession`, allowlisted `Origin`/`Referer`, and validated `checkout.stripe.com` redirect URL. |
| **VULN-014 / 023** | `server/src/services/authService.js`, `server/src/routes/authRoutes.js` | Used `crypto.randomInt` OTPs, 5-attempt Redis lockout, >= 8 char password policy, `authLimiter`, and generic error responses. |
| **VULN-015 / 016** | `server/src/app.js`, `server/src/utils/pagination.js`, `adminController.js`, `bookingController.js`, `ticketController.js`, `popularRoutesController.js` | Added `trust proxy`, sanitized production 500 errors, clamped pagination `size <= 100`, validated positive integer IDs and arrays. |
| **VULN-019** | `server/src/controllers/aiController.js`, `aiPlannerService.js`, `redis.js`, `routerService.js` | Capped AI prompt to 500 chars, constrained `resolveCity` substring length, bounded `memoryCache` to 500 entries, normalized cache keys. |
| **VULN-020** | `server/package*.json`, `client/package*.json` | Ran `npm audit fix` and upgraded `nodemailer` to `^10.6.10`. |
| **VULN-021 / 022** | `client/vercel.json`, `client/nginx.frontend.conf`, `client/Dockerfile`, `nginx/nginx.conf`, `k8s/deployments.yaml`, `.github/workflows/ci.yml` | Added security headers, non-root NGINX on port 8080, strong TLS ciphers, K8s `securityContext`, CI `permissions: contents: read`, and CI `security-audit` job. |
