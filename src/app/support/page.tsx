"use client";

import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Activity, CheckCircle2, Play, ShieldAlert, Terminal } from "lucide-react";
import { useAuth } from "@/components/Providers";

const SCENARIOS = [
  {
    id: "double_booking_race",
    title: "1. Double-Booking Race Condition",
    desc: "Fires two simultaneous hold requests for all remaining units on the same night; proves 1 succeeds and the collider gets 409 CONFLICT.",
  },
  {
    id: "expired_hold_leak",
    title: "2. Expired Hold Inventory Leak",
    desc: "Creates an expired hold and runs the stale-hold sweeper; proves heldUnits return cleanly to zero.",
  },
  {
    id: "payment_failure_orphan",
    title: "3. Payment Failure Orphan Booking",
    desc: "Triggers a declined sandbox card at checkout; proves booking never enters 'confirmed' and held inventory frees immediately.",
  },
  {
    id: "duplicate_webhook_replay",
    title: "4. Duplicate HMAC Webhook Replay",
    desc: "Dispatches the same HMAC-SHA256 signed webhook twice; proves idempotent deduplication ignores the replay.",
  },
  {
    id: "stale_inventory_sync",
    title: "5. Stale Channel Inventory Drift",
    desc: "Injects artificial reservedUnits drift and runs reconciliation against authoritative bookings.",
  },
] as const;

export default function SupportIncidentLabPage() {
  const { user, loginDemoRole } = useAuth();
  const [simResults, setSimResults] = useState<
    Record<string, { passed: boolean; summary: string; evidence: unknown }>
  >({});
  const [runningScenario, setRunningScenario] = useState<string | null>(null);

  const authorized =
    user &&
    (user.role === "support_agent" || user.role === "admin" || user.role === "property_manager");

  const telemetryQuery = useQuery({
    queryKey: ["admin-telemetry", user?.id],
    enabled: Boolean(authorized),
    queryFn: async () => {
      const res = await fetch("/api/v1/admin/telemetry");
      const json = await res.json();
      if (!json.ok) throw new Error(json?.error?.message || "Unauthorized");
      return json.data;
    },
  });

  async function runScenario(scenarioId: string) {
    setRunningScenario(scenarioId);
    try {
      const res = await fetch("/api/v1/admin/incidents/simulate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ scenario: scenarioId }),
      });
      const json = await res.json();
      if (json.ok) {
        setSimResults((prev) => ({ ...prev, [scenarioId]: json.data }));
        telemetryQuery.refetch();
      }
    } finally {
      setRunningScenario(null);
    }
  }

  if (!authorized) {
    return (
      <div className="mx-auto max-w-3xl px-6 py-12">
        <div className="rounded-2xl border border-slate-200 bg-white p-8 text-center shadow-sm">
          <ShieldAlert className="mx-auto h-10 w-10 text-orange-600" />
          <h1 className="mt-3 text-xl font-extrabold text-slate-900">
            Support, Observability &amp; Incident Simulation Console
          </h1>
          <p className="mt-2 text-sm text-slate-600">
            Requires Booking Support Agent or Platform Administrator authorization.
          </p>
          <div className="mt-5 flex justify-center gap-3">
            <button
              type="button"
              onClick={() => loginDemoRole("support_agent")}
              className="rounded-xl bg-slate-900 px-4 py-2 text-xs font-bold text-white cursor-pointer"
            >
              Sign In as Support Agent
            </button>
            <button
              type="button"
              onClick={() => loginDemoRole("admin")}
              className="rounded-xl bg-sky-800 px-4 py-2 text-xs font-bold text-white cursor-pointer"
            >
              Sign In as Platform Admin
            </button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-7xl px-4 py-8 sm:px-6">
      <div>
        <span className="text-xs font-bold uppercase tracking-wider text-orange-600">
          Assessments 07, 14 &amp; 15
        </span>
        <h1 className="text-2xl font-extrabold text-slate-900">
          Observability Metrics &amp; Live Incident Simulation Lab
        </h1>
      </div>

      {/* Metrics Cards */}
      {telemetryQuery.data && (
        <div className="mt-6 grid grid-cols-2 gap-4 sm:grid-cols-4 lg:grid-cols-7">
          {[
            { label: "Properties", val: telemetryQuery.data.counts.properties },
            { label: "Confirmed Trips", val: telemetryQuery.data.counts.confirmedReservations },
            { label: "Active Holds", val: telemetryQuery.data.counts.activeHolds },
            { label: "Holds Expired", val: telemetryQuery.data.metrics.holdsExpired },
            {
              label: "Conflicts Blocked",
              val: telemetryQuery.data.metrics.concurrencyConflictsBlocked,
            },
            {
              label: "Dup Webhooks Ignored",
              val: telemetryQuery.data.metrics.duplicateWebhooksIgnored,
            },
            { label: "Jobs Completed", val: telemetryQuery.data.counts.jobsCompleted },
          ].map((m) => (
            <div
              key={m.label}
              className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm"
            >
              <span className="text-[11px] font-semibold text-slate-500">{m.label}</span>
              <p className="mt-1 text-2xl font-extrabold text-slate-900">{m.val}</p>
            </div>
          ))}
        </div>
      )}

      {/* Incident Simulation Lab */}
      <section className="mt-8 rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
        <h2 className="text-lg font-extrabold text-slate-900 flex items-center gap-2">
          <Terminal className="h-5 w-5 text-sky-700" />
          Domain Capstone &amp; Incident Verification Suite
        </h2>
        <p className="mt-1 text-xs text-slate-600">
          Execute real transactional failure-path proofs directly against the running engine.
        </p>

        <div className="mt-5 grid grid-cols-1 gap-4 md:grid-cols-2">
          {SCENARIOS.map((sc) => {
            const res = simResults[sc.id];
            return (
              <div
                key={sc.id}
                className="flex flex-col justify-between rounded-xl border border-slate-200 bg-slate-50 p-4"
              >
                <div>
                  <div className="flex items-start justify-between gap-2">
                    <h3 className="text-sm font-bold text-slate-900">{sc.title}</h3>
                    {res && (
                      <span
                        className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] font-bold ${
                          res.passed
                            ? "bg-emerald-100 text-emerald-800"
                            : "bg-rose-100 text-rose-800"
                        }`}
                      >
                        <CheckCircle2 className="h-3 w-3" />
                        {res.passed ? "VERIFIED PASS" : "FAILED"}
                      </span>
                    )}
                  </div>
                  <p className="mt-1 text-xs text-slate-600">{sc.desc}</p>
                  {res && (
                    <div className="mt-3 rounded-lg bg-slate-900 p-2.5 text-[11px] text-emerald-300 font-mono overflow-x-auto">
                      <p className="font-sans font-semibold text-white mb-1">{res.summary}</p>
                      <pre>{JSON.stringify(res.evidence)}</pre>
                    </div>
                  )}
                </div>

                <button
                  type="button"
                  disabled={runningScenario === sc.id}
                  onClick={() => runScenario(sc.id)}
                  className="mt-4 inline-flex w-fit items-center gap-1.5 rounded-lg bg-slate-900 px-3.5 py-2 text-xs font-bold text-white hover:bg-sky-800 cursor-pointer"
                >
                  <Play className="h-3.5 w-3.5" />
                  {runningScenario === sc.id ? "Executing Proof..." : "Run Simulation"}
                </button>
              </div>
            );
          })}
        </div>
      </section>

      {/* Audit Logs & Webhooks */}
      {telemetryQuery.data && (
        <div className="mt-8 grid grid-cols-1 gap-6 lg:grid-cols-2">
          <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
            <h2 className="text-sm font-bold text-slate-900 flex items-center gap-1.5">
              <Activity className="h-4 w-4 text-sky-700" />
              Recent Audit Log Trail
            </h2>
            <div className="mt-3 max-h-72 overflow-y-auto space-y-2 text-xs">
              {telemetryQuery.data.recentAuditLogs.map(
                (a: {
                  id: string;
                  action: string;
                  actorRole: string;
                  entityType: string;
                  requestId: string;
                  createdAt: string;
                }) => (
                  <div
                    key={a.id}
                    className="flex items-center justify-between rounded-lg border border-slate-100 bg-slate-50 px-3 py-2"
                  >
                    <div>
                      <span className="font-bold text-slate-900">{a.action}</span>
                      <p className="text-[11px] text-slate-500">
                        Role: {a.actorRole} • {a.entityType}
                      </p>
                    </div>
                    <span className="font-mono text-[10px] text-slate-500">{a.requestId}</span>
                  </div>
                )
              )}
            </div>
          </div>

          <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
            <h2 className="text-sm font-bold text-slate-900">
              Payment Webhooks &amp; Background Jobs
            </h2>
            <div className="mt-3 max-h-72 overflow-y-auto space-y-2 text-xs">
              {telemetryQuery.data.recentWebhooks.map(
                (w: { id: string; eventId: string; status: string; signatureValid: boolean }) => (
                  <div
                    key={w.id}
                    className="flex items-center justify-between rounded-lg border border-slate-100 bg-slate-50 px-3 py-2"
                  >
                    <span className="font-mono font-semibold text-slate-800">{w.eventId}</span>
                    <span className="rounded bg-white px-2 py-0.5 font-bold text-[10px] border border-slate-200">
                      {w.status} (sig={String(w.signatureValid)})
                    </span>
                  </div>
                )
              )}
              {telemetryQuery.data.recentJobs.map(
                (j: { id: string; jobType: string; status: string; attempts: number }) => (
                  <div
                    key={j.id}
                    className="flex items-center justify-between rounded-lg border border-slate-100 bg-emerald-50/60 px-3 py-2"
                  >
                    <span className="font-semibold text-slate-800">Job: {j.jobType}</span>
                    <span className="font-mono text-[11px] text-emerald-800">
                      {j.status} (attempts={j.attempts})
                    </span>
                  </div>
                )
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
