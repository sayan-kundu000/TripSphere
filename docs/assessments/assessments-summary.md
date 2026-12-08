# TripSphere Assessments 01–15 Evidence Matrix

| # | Assessment | Implemented Modules & Files | Verification |
|---|---|---|---|
| 01 | Travel frontend | `src/app/page.tsx`, `properties/[id]/page.tsx`, `checkout/[holdId]/page.tsx`, `itinerary/page.tsx`, `portal/page.tsx` | `tests/frontend-home.test.tsx`, Playwright E2E |
| 02 | Booking backend APIs | `src/app/api/v1/**`, `backend/src/server.ts`, `src/server/booking-service.ts` | `tests/integration-concurrency.test.ts` |
| 03 | Reservation database | `db/migrations/001_schema.sql`, `002_seed.sql`, `src/server/store.ts` | Constraints, indexes, migrations |
| 04 | Booking security | `src/server/auth.ts`, RBAC & ownership checks, revocable refresh tokens | `tests/unit-pricing-auth.test.ts` |
| 05 | Python pricing engine | `services/pricing-analytics/main.py`, `benchmark.py` (`Decimal` cents) | `pytest`, `1000 quotes in ~111ms` |
| 06 | FastAPI search/rank | `services/pricing-analytics/main.py` (`/api/search/rank`) | `pytest` + search UI |
| 07 | Consistency engine | `withStoreTransaction`, `sweepExpiredHoldsInState`, `backend/src/worker.ts` | Concurrency race test |
| 08 | Travel integrations | Sandbox payment, SVG map/geocoding, email notifications, channel reconcile | Webhook HMAC + reconcile tests |
| 09 | Docker travel stack | `docker/Dockerfile.*`, `docker-compose.yml` | Health checks + volumes |
| 10 | Git collaboration | Semantic commits, feature/release tagging (`v1.0.0`) | GitHub repo `sayan-kundu000/TripSphere` |
| 11 | Travel CI/CD | `.github/workflows/ci.yml` | Automated test, lint, build, audit |
| 12 | Reservation testing | `tests/unit-pricing-auth.test.ts`, `tests/integration-concurrency.test.ts` | Vitest + Supertest + Pytest |
| 13 | Travel API docs | `docs/openapi.yaml`, `docs/postman_collection.json`, `/api-docs` | Interactive contract UI |
| 14 | Production deploy | `netlify.toml`, `docs/deployment-backup-restore.md` | Live Netlify HTTPS deployment |
| 15 | Incident simulation | `docs/incidents/rca-playbooks.md`, `/support` Incident Lab | 5 automated live scenario proofs |
