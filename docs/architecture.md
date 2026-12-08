# TripSphere System Architecture & Database ER Diagrams

## 1. Service & Data-Flow Architecture

```mermaid
flowchart LR
    U["Traveler / Manager / Agent Browser"] -->|HTTPS / Next.js SSR| WEB["Next.js 16 App Router UI + BFF (:3000)"]
    WEB -->|/api/v1/*| CORE["Modular Booking Domain Service"]
    EXP["Standalone Express REST API (:4000)"] --> CORE
    CORE -->|Timeout + Circuit Breaker| PY["FastAPI Pricing & Search Service (:8000)"]
    CORE -->|ACID Mutex / SELECT FOR UPDATE| DB["PostgreSQL 16 / Embedded Store"]
    WRK["Background Hold Sweeper Worker"] -->|TTL Release & Reconcile| DB
    CORE --> REDIS["Redis / Idempotent Job Queue"]
    PAY["Sandbox Payment & HMAC Webhook"] -->|/api/v1/webhooks/payments| CORE
```

## 2. Database Entity-Relationship (ER) Model

```mermaid
erDiagram
    USERS ||--o{ REFRESH_TOKENS : owns
    USERS ||--o{ PROPERTIES : manages
    PROPERTIES ||--o{ ROOM_TYPES : contains
    ROOM_TYPES ||--o{ RATE_PLANS : prices
    ROOM_TYPES ||--o{ ROOM_INVENTORY : tracks_dates
    USERS ||--o{ INVENTORY_HOLDS : locks
    INVENTORY_HOLDS ||--o| RESERVATIONS : converts_to
    RESERVATIONS ||--o{ GUESTS : lists
    RESERVATIONS ||--o{ PAYMENTS : settles
    PAYMENTS ||--o{ REFUNDS : reverses
    RESERVATIONS ||--o{ ITINERARY_ITEMS : schedules
    RESERVATIONS ||--o{ NOTIFICATIONS : triggers
```

## 3. Service Ownership & Trade-Offs

- **Next.js App Router + BFF**: Owns presentation, server-side rendering, route protection UX, and unified Netlify serverless deployment.
- **Express.js Core API (`backend/src/server.ts`)**: Owns standalone REST endpoints, Helmet/CORS security headers, and Supertest contract testing.
- **FastAPI Pricing & Search (`services/pricing-analytics/main.py`)**: Owns `Decimal` currency arithmetic (seasonal, weekend, occupancy, long-stay, tax, cancellation fees) and transparent weighted search ranking (`0.45 * rating + 0.30 * availability + 0.25 * value`).
- **Dual-Mode Storage Adapter (`src/server/store.ts`)**: Runs real `pg` PostgreSQL transactions when `DATABASE_URL` is configured (Docker Compose / managed Postgres), and falls back transparently to a file-backed mutex-serialized transactional store when deployed standalone or on Netlify without external database credentials. This trade-off preserves strict `reserved + held + blocked <= total_units` invariants while letting reviewers run `localhost:3000` and Netlify previews immediately with zero external setup.
