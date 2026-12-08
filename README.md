# TripSphere — Travel Search, Hotel Inventory & Reservation Platform

TripSphere is a full-stack travel discovery, date-based hotel inventory, atomic reservation hold, sandbox payment, and property management platform built across **Next.js App Router**, **Express.js**, **Python FastAPI**, and **PostgreSQL**.

## Live Links & Repository
- **GitHub Repository**: https://github.com/sayan-kundu000/TripSphere
- **Local Web & API Server**: http://localhost:3000 (API Base: `http://localhost:3000/api/v1`)
- **Standalone Express API**: http://localhost:4000
- **FastAPI Pricing & Search Service**: http://127.0.0.1:8000
- **OpenAPI Spec**: [docs/openapi.yaml](docs/openapi.yaml) | **Postman Collection**: [docs/postman_collection.json](docs/postman_collection.json)
- **Architecture & ER Diagrams**: [docs/architecture.md](docs/architecture.md)
- **37-Page Documentation PDF**: [docs/TripSphere_Documentation_37_Pages.pdf](docs/TripSphere_Documentation_37_Pages.pdf)
- **Website Tour Video**: [docs/TripSphere_Website_Tour.mp4](docs/TripSphere_Website_Tour.mp4)

## Prerequisites
- Node.js 22+ and npm 10+
- Python 3.12+ (or `uv`) for the FastAPI pricing & search analytics service
- Optional: PostgreSQL 16 & Redis 7 (or Docker Compose) for containerized multi-service execution

## Environment Setup
1. Copy `.env.example` to `.env` (never commit `.env`).
2. When `DATABASE_URL` is provided, run `npm run db:migrate` and `npm run db:seed` against PostgreSQL.
3. When `DATABASE_URL` is omitted (such as quick local previews or Netlify standalone serverless deploys), TripSphere uses its embedded mutex-serialized transactional store (`.data/tripsphere-db.json` locally, `/tmp/tripsphere-db.json` on serverless) while preserving exact `reserved + held + blocked <= total_units` invariants.

## Local Run Commands
```bash
# 1. Install dependencies & run web + unified BFF API on port 3000
npm install
npm run dev

# 2. Optional standalone Express API & background hold-sweeper worker
npm run dev:api
npm run dev:worker

# 3. Optional Python FastAPI pricing & ranking service
uvicorn main:app --app-dir services/pricing-analytics --port 8000
```

## Automated Test & Benchmark Commands
```bash
npm run lint        # TypeScript strict check
npm test            # Vitest unit, Supertest API, concurrency race, webhook & UI tests
pytest services/pricing-analytics/tests/test_pricing_search.py -v
python services/pricing-analytics/benchmark.py
```

## Docker Compose & Deployment
```bash
docker compose up --build
```
See [docs/deployment-backup-restore.md](docs/deployment-backup-restore.md) for Netlify deployment details, PostgreSQL `pg_dump`/`pg_restore` backup procedures, and [docs/incidents/rca-playbooks.md](docs/incidents/rca-playbooks.md) for incident root-cause playbooks.
