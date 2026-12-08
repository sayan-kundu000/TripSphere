"use client";

import { Database, FileCode2, Layers, Shield } from "lucide-react";

const ENDPOINTS = [
  { method: "GET", path: "/api/v1/health", auth: "Public", desc: "Liveness, storage mode, and metrics" },
  { method: "POST", path: "/api/v1/auth/login", auth: "Public", desc: "Issue JWT access + refresh HTTP-only tokens" },
  { method: "POST", path: "/api/v1/auth/refresh", auth: "Refresh Cookie", desc: "Rotate refresh token and issue new access JWT" },
  { method: "POST", path: "/api/v1/auth/logout", auth: "Authenticated", desc: "Revoke refresh token & clear session" },
  { method: "GET", path: "/api/v1/properties", auth: "Public", desc: "Search, filter, sort, rank & paginate stays" },
  { method: "GET", path: "/api/v1/properties/{id}", auth: "Public", desc: "Property detail, date availability & quoted plans" },
  { method: "GET", path: "/api/v1/geocode", auth: "Public", desc: "Destination coordinates and timezone lookup" },
  { method: "POST", path: "/api/v1/holds", auth: "Traveler+", desc: "Atomically hold room inventory with TTL & idempotency" },
  { method: "DELETE", path: "/api/v1/holds/{id}", auth: "Owner/Staff", desc: "Release active hold back to public inventory" },
  { method: "POST", path: "/api/v1/reservations", auth: "Owner", desc: "Convert hold & process sandbox payment atomically" },
  { method: "POST", path: "/api/v1/reservations/{id}/cancel", auth: "Owner/Staff", desc: "Cancel booking, compute penalty, issue refund" },
  { method: "POST", path: "/api/v1/webhooks/payments", auth: "HMAC-SHA256", desc: "Verify signature & deduplicate payment callbacks" },
  { method: "POST", path: "/api/v1/portal/properties", auth: "Manager/Admin", desc: "Publish property, room type & 30d inventory" },
  { method: "POST", path: "/api/v1/portal/inventory", auth: "Manager/Admin", desc: "Block/unblock room units by stay date" },
  { method: "POST", path: "/api/v1/portal/reconcile/{propertyId}", auth: "Staff/Admin", desc: "Reconcile stale channel inventory counts" },
  { method: "POST", path: "/api/v1/admin/incidents/simulate", auth: "Staff/Admin", desc: "Run Assessment 15 concurrency & failure proofs" },
];

export default function ApiDocsPage() {
  return (
    <div className="mx-auto max-w-6xl px-4 py-8 sm:px-6 space-y-8">
      <div>
        <span className="text-xs font-bold uppercase tracking-wider text-sky-700">
          Assessment 13 &amp; Architecture Overview
        </span>
        <h1 className="text-2xl font-extrabold text-slate-900">
          TripSphere API Contracts, RBAC &amp; System Architecture
        </h1>
        <p className="mt-1.5 text-sm text-slate-600">
          All REST routes return a uniform JSON envelope with{" "}
          <code>{`{ ok, data, error, meta: { requestId, timestamp, version } }`}</code>. Full
          OpenAPI 3.1 YAML and Postman collection live under <code>docs/</code>.
        </p>
      </div>

      {/* Architecture Cards */}
      <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
          <Layers className="h-6 w-6 text-sky-700" />
          <h2 className="mt-2 text-base font-bold text-slate-900">Modular 3-Tier Runtime</h2>
          <p className="mt-1 text-xs text-slate-600">
            Next.js App Router UI + BFF on port 3000, Express.js REST service &amp; BullMQ worker
            on port 4000, and Python FastAPI Decimal pricing &amp; ranking service on port 8000.
          </p>
        </div>
        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
          <Database className="h-6 w-6 text-orange-600" />
          <h2 className="mt-2 text-base font-bold text-slate-900">PostgreSQL ACID Locking</h2>
          <p className="mt-1 text-xs text-slate-600">
            Date-indexed <code>room_inventory</code> table enforces{" "}
            <code>reserved + held + blocked &lt;= total_units</code> via transactions, row locks,
            and optimistic versioning.
          </p>
        </div>
        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
          <Shield className="h-6 w-6 text-emerald-600" />
          <h2 className="mt-2 text-base font-bold text-slate-900">Zero-Trust Server Auth</h2>
          <p className="mt-1 text-xs text-slate-600">
            Signed JWT access + revocable refresh tokens, RBAC enforcement across 4 roles, ownership
            checks on every reservation, and HMAC-SHA256 webhook validation.
          </p>
        </div>
      </div>

      {/* Endpoint Table */}
      <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
        <div className="border-b border-slate-200 bg-slate-50 px-5 py-3 flex items-center gap-2">
          <FileCode2 className="h-4 w-4 text-sky-700" />
          <h2 className="text-sm font-bold text-slate-900">REST API v1 Endpoints</h2>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-50 text-slate-500 uppercase">
              <tr>
                <th className="px-4 py-3">Method</th>
                <th className="px-4 py-3">Path</th>
                <th className="px-4 py-3">Auth / RBAC</th>
                <th className="px-4 py-3">Behavior</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {ENDPOINTS.map((ep) => (
                <tr key={`${ep.method}-${ep.path}`} className="hover:bg-slate-50">
                  <td className="px-4 py-2.5 font-mono font-bold text-sky-800">{ep.method}</td>
                  <td className="px-4 py-2.5 font-mono text-slate-900">{ep.path}</td>
                  <td className="px-4 py-2.5 font-semibold text-slate-600">{ep.auth}</td>
                  <td className="px-4 py-2.5 text-slate-600">{ep.desc}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
