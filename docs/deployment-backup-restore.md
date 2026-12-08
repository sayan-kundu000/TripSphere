# TripSphere Production Deployment, Backup & Restore Guide (Assessment 14)

## 1. Netlify Production Deployment
- **Hosting Provider**: Netlify (`netlify.toml` at repository root, Next.js Runtime v5 `@netlify/plugin-nextjs`).
- **HTTPS & Security Headers**: Automatically provisioned Let's Encrypt TLS certificate on `*.netlify.app`; strict headers (`X-Frame-Options: DENY`, `X-Content-Type-Options: nosniff`, `Cache-Control: no-store` on `/api/*`).
- **Environment Separation**: Local development uses `.env` (git-ignored) and `.env.example` placeholders; production secrets (`JWT_ACCESS_SECRET`, `JWT_REFRESH_SECRET`, `WEBHOOK_HMAC_SECRET`, `DATABASE_URL`) are configured via Netlify Environment Variables UI/API with **Builds + Functions** scope.

## 2. Database Backup & Restore Commands (PostgreSQL)
```bash
# Logical backup (compressed custom format)
pg_dump --format=custom --no-owner "$DATABASE_URL" > backups/tripsphere_$(date +%Y%m%d_%H%M%S).dump

# Point-in-time / clean restore validation into staging database
pg_restore --clean --if-exists --dbname="$STAGING_DATABASE_URL" backups/tripsphere_latest.dump
```

## 3. Health, Readiness & Monitoring
- `GET /api/v1/health` (Web BFF) and `GET /health` + `GET /ready` + `GET /metrics` (Express API) report live database mode, active holds, blocked concurrency conflicts, and ignored duplicate webhooks.
- All logs emit structured JSON with secret key redaction (`password`, `token`, `secret`, `authorization`, `card`, `cvv`) and `x-request-id` correlation headers.
