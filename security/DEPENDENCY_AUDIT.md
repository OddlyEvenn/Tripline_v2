# Dependency & Supply-Chain Audit — Tripline_v2

Generated alongside `security/sbom.json` (520 total lockfile components across `server/` and `client/`).

## 1. Server (`server/package.json`)

- **Before:** 9 vulnerabilities (1 Critical: `proxy-addr`; 4 High: `body-parser`, `brace-expansion`, `ip-address`, `nodemailer`; 4 Moderate: `minimatch`, `nodemon`, `qs`, `semver`).
- **Actions Taken:**
  - Ran `npm audit fix` (upgraded `express` transitive `proxy-addr`, `body-parser`, `qs`, `brace-expansion`, `ip-address`, `semver`).
  - Upgraded `nodemailer` from `^9.0.1` to `^10.6.10`.
- **After (`npm audit --prefix server --audit-level=high`):**
  - **0 Critical, 0 High**
  - **2 Moderate** (`minimatch` via dev-only `nodemon`, not shipped in production runtime).

## 2. Client (`client/package.json`)

- **Before:** 25 vulnerabilities (2 Critical: `cross-spawn`, `vite`; 15 High: `axios`, `react-router-dom`, `react-router`, `postcss`, `socket.io-parser`, `ws`, `form-data`, `js-yaml`, `nanoid`, `picomatch`, `flatted`, `browserslist`, `brace-expansion`, `source-map-js`, `zod`; 6 Moderate; 2 Low).
- **Actions Taken:**
  - Ran `npm audit fix` (upgraded `vite` to `7.3.8` and resolved all direct/transitive advisories).
- **After (`npm audit --prefix client`):**
  - **0 vulnerabilities**.
