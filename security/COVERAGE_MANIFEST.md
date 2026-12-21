# Codebase Coverage Manifest — Tripline_v2

**Total Repository Files Inventoried (excluding `node_modules/`, `.git/`, `client/dist/`):** 119  
**Files Reviewed by Specialized Audit Agents:** 119 (100% coverage)

| Area | Agent(s) | Scope Covered |
| :--- | :--- | :--- |
| Backend Routes, Controllers, Middlewares, Auth, Booking, Payment, Seats, Admin | Agents 3 & 5 | `server/src/app.js`, `middlewares/authMiddleware.js`, `utils/jwt.js`, `utils/pagination.js`, all 10 files in `routes/`, all 10 files in `controllers/`, `authService.js`, `bookingService.js`, `paymentService.js`, `seatManagementService.js`, `adminService.js` (29 files) |
| AI/LLM, Database, Cache, Email, PDF, Keep-Alive | Agents 6 & 9 | `aiPlannerService.js`, `autoSeatService.js`, `routerService.js`, `stationService.js`, `popularRoutesService.js`, `emailService.js`, `pdfGenerator.js`, `keepAlive.js`, `config/db.js`, `config/redis.js`, `config/dbReset.js`, `config/seedFlights.js`, `schema.sql` (13 files) |
| Frontend SPA, Pages, Components, Context, Realtime, Headers | Agent 4 | `client/index.html`, `vite.config.js`, `vercel.json`, `nginx.frontend.conf`, `src/main.jsx`, `App.jsx`, `api/axios.js`, `context/AuthContext.jsx`, `realtime/socket.js`, `data/docsData.js`, all 13 `pages/*.jsx`, all 7 `pages/admin/**/*.jsx`, all 21 `components/*.jsx` (51 files) |
| Infrastructure, Docker, K8s, NGINX, CI/CD, Scripts, Lockfiles, Git History | Agents 7 & 8 | `docker-compose*.yml`, `server/Dockerfile`, `client/Dockerfile`, `nginx/*.conf`, `k8s/*.yaml`, `.github/workflows/ci.yml`, `setup_ssl_certs.sh`, `update_env.sh`, `.gitignore`, `server/package*.json`, `client/package*.json`, `README.md`, `docs/*.md`, `git rev-list --all` secret scan (26 files + git history) |
