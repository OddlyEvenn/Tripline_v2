# Tripline_v2 — Security Audit Report

**Audit Date:** 2026-12-21  
**Branch:** `security/audit-and-remediation` (based on `main` @ `15d725a`)  
**Methodology:** Multi-Agent Adversarial Security Audit (STRIDE Threat Modeling, Static Analysis, Controlled Regression Testing, Supply Chain & IaC Review) aligned with OWASP Top 10, OWASP API Security Top 10, OWASP LLM Top 10, and CWE.

---

## 1. Executive Summary

A full-codebase security audit was conducted across **119 repository files** spanning the Node.js/Express backend, React/Vite frontend, NeonDB PostgreSQL adapter, Upstash Redis/in-memory cache, Groq AI integration, Docker/NGINX/Kubernetes configurations, CI/CD pipelines, and npm dependencies.

| Metric | Baseline (Before) | Post-Remediation (After) |
| :--- | :---: | :---: |
| **Total Files Inventoried & Reviewed** | 119 | 119 (100% coverage) |
| **Critical Vulnerabilities (Code / Config)** | 5 | 0 open (5 remediated) |
| **High Vulnerabilities (Code / Config)** | 6 | 0 open (6 remediated) |
| **Medium / Low Findings** | 14 | 10 remediated, 4 residual / accepted |
| **Server `npm audit` Vulnerabilities** | 9 (1 Critical, 4 High, 4 Moderate) | 2 Moderate (`nodemon` devDep only), 0 Critical/High |
| **Client `npm audit` Vulnerabilities** | 25 (2 Critical, 15 High, 6 Moderate, 2 Low) | 0 |
| **Security Regression Tests** | 0 | 11/11 passing (`server/tests/security.regression.test.js`) |

---

## 2. Key Critical & High Remediations

1. **Privilege Escalation via Self-Registration (`VULN-001`, Critical)**: Public `POST /api/auth/register` accepted `role` from `req.body` and `RegisterPage.jsx` exposed an `Administrator` option. Fixed server-side (hardcoded `'USER'` role) and removed from UI.
2. **Seat Lock Bypass & Double-Booking Race Conditions (`VULN-002`, Critical)**: `lockSeat()` and `confirmBooking()` did not enforce DB state transitions or row locks. Added `SELECT ... FOR UPDATE`, atomic `available_seats` decrement, Redis lock-owner verification, and `AND status = ...` guards.
3. **Broken Database Transactions (`VULN-003`, Critical)**: `server/src/config/db.js` initialized `inTransaction = false` and never set it `true`, making `commit()`/`rollback()` no-ops. Fixed to automatically issue `BEGIN` on mutating/locking queries and `ROLLBACK` uncommitted transactions on `close()`.
4. **Hardcoded Credentials in Source & K8s Manifests (`VULN-004`, `VULN-005`, Critical)**: Removed hardcoded Gmail SMTP credentials from `emailService.js` and replaced real/base64 credentials in `k8s/secrets.yaml` and `k8s/configmaps.yaml` with placeholders. *(Note: Git history rotation is required — see `PRODUCTION_READINESS.md`.)*
5. **Hardcoded JWT Fallback Secret (`VULN-006`, High)**: Removed `'default_secret'` from `server/src/utils/jwt.js`; server now fails closed in production if `JWT_SECRET` is unset or `< 32` chars.
6. **Plaintext OTP & Reset Token Logging (`VULN-007`, High)**: Removed OTP and reset link `console.log` calls from `emailService.js`, and added HTML escaping.
7. **Supply Chain CVEs (`VULN-020`, Critical/High)**: Resolved all 25 client vulnerabilities and all critical/high server vulnerabilities via `npm audit fix` and upgrading `nodemailer` to `^10.6.10`.

---

## 3. Remaining Residual Risks & Blockers

- **Git History Secret Rotation**: Previously committed credentials in `k8s/secrets.yaml` and `k8s/configmaps.yaml` remain in earlier git history until rotated at the provider and/or purged with `git filter-repo`.
- **Client `localStorage` Token Fallback**: Retained intentionally as a cross-origin fallback (`tripline-v2.vercel.app` ↔ `tripline-v2.onrender.com`) where browsers block third-party cookies; mitigated by strict XSS prevention and security headers.
- **K8s NetworkPolicy & Pinning**: `k8s/deployments.yaml` frontend `securityContext` and tag pinning were added; backend/redis `securityContext` and `NetworkPolicy` remain recommended for future K8s cluster deployments.
