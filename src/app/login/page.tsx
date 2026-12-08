"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { KeyRound, ShieldCheck, UserPlus } from "lucide-react";
import { useAuth, UserRole } from "@/components/Providers";

export default function LoginPage() {
  const router = useRouter();
  const { refreshUser, loginDemoRole } = useAuth();
  const [mode, setMode] = useState<"login" | "register">("login");
  const [email, setEmail] = useState("maya.lin@tripsphere.demo");
  const [password, setPassword] = useState("TripSphere#2026");
  const [fullName, setFullName] = useState("");
  const [role, setRole] = useState<"traveler" | "property_manager">("traveler");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setBusy(true);
    try {
      const endpoint = mode === "login" ? "/api/v1/auth/login" : "/api/v1/auth/register";
      const payload =
        mode === "login" ? { email, password } : { email, password, fullName, role };
      const res = await fetch(endpoint, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const json = await res.json();
      if (!json.ok) {
        setError(json?.error?.message || "Authentication failed");
        return;
      }
      await refreshUser();
      router.push("/");
    } finally {
      setBusy(false);
    }
  }

  async function quickRole(r: UserRole) {
    await loginDemoRole(r);
    if (r === "property_manager") router.push("/portal");
    else if (r === "support_agent" || r === "admin") router.push("/support");
    else router.push("/itinerary");
  }

  return (
    <div className="mx-auto max-w-4xl px-4 py-10 sm:px-6">
      <div className="grid grid-cols-1 gap-8 md:grid-cols-2">
        <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
          <div className="flex gap-2 border-b border-slate-100 pb-4">
            <button
              type="button"
              onClick={() => setMode("login")}
              className={`flex-1 rounded-lg py-2 text-xs font-bold cursor-pointer ${
                mode === "login" ? "bg-slate-900 text-white" : "bg-slate-100 text-slate-700"
              }`}
            >
              Sign In
            </button>
            <button
              type="button"
              onClick={() => setMode("register")}
              className={`flex-1 rounded-lg py-2 text-xs font-bold cursor-pointer ${
                mode === "register" ? "bg-slate-900 text-white" : "bg-slate-100 text-slate-700"
              }`}
            >
              Create Account
            </button>
          </div>

          <form onSubmit={handleSubmit} className="mt-5 space-y-4">
            {error && (
              <div className="rounded-lg bg-rose-50 border border-rose-200 p-3 text-xs font-semibold text-rose-800">
                {error}
              </div>
            )}

            {mode === "register" && (
              <>
                <div>
                  <label htmlFor="auth-name" className="text-xs font-semibold text-slate-600">
                    Full Name
                  </label>
                  <input
                    id="auth-name"
                    required
                    value={fullName}
                    onChange={(e) => setFullName(e.target.value)}
                    placeholder="Alex Morgan"
                    className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm"
                  />
                </div>
                <div>
                  <label htmlFor="auth-role" className="text-xs font-semibold text-slate-600">
                    Account Type
                  </label>
                  <select
                    id="auth-role"
                    value={role}
                    onChange={(e) => setRole(e.target.value as "traveler" | "property_manager")}
                    className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm"
                  >
                    <option value="traveler">Traveler</option>
                    <option value="property_manager">Property Manager</option>
                  </select>
                </div>
              </>
            )}

            <div>
              <label htmlFor="auth-email" className="text-xs font-semibold text-slate-600">
                Email Address
              </label>
              <input
                id="auth-email"
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm"
              />
            </div>

            <div>
              <label htmlFor="auth-pass" className="text-xs font-semibold text-slate-600">
                Password
              </label>
              <input
                id="auth-pass"
                type="password"
                required
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm"
              />
            </div>

            <button
              type="submit"
              disabled={busy}
              className="flex w-full items-center justify-center gap-2 rounded-xl bg-slate-900 py-2.5 text-sm font-bold text-white hover:bg-slate-800 cursor-pointer"
            >
              {mode === "login" ? <KeyRound className="h-4 w-4" /> : <UserPlus className="h-4 w-4" />}
              {busy ? "Authenticating..." : mode === "login" ? "Sign In with JWT" : "Register"}
            </button>
          </form>
        </div>

        <div className="rounded-2xl border border-slate-200 bg-slate-900 p-6 text-white shadow-sm">
          <div className="flex items-center gap-2 text-sky-300 text-xs font-bold uppercase tracking-wider">
            <ShieldCheck className="h-4 w-4" />
            Synthetic RBAC Demo Accounts
          </div>
          <h2 className="mt-2 text-xl font-extrabold">One-Click Role Verification</h2>
          <p className="mt-1.5 text-xs text-slate-300">
            Test server-side authorization boundaries across all four business user roles. Every
            role issues signed HTTP-only JWT access + refresh tokens.
          </p>

          <div className="mt-5 space-y-2.5">
            {[
              {
                role: "traveler" as UserRole,
                title: "Traveler — Maya Lin",
                desc: "Search, hold rooms, pay in sandbox, cancel & manage itinerary",
              },
              {
                role: "property_manager" as UserRole,
                title: "Property Manager — Elena Rossi",
                desc: "Add properties, adjust room blocks, reconcile channel inventory",
              },
              {
                role: "support_agent" as UserRole,
                title: "Booking Support Agent — Marcus Vance",
                desc: "Inspect bookings, trigger refunds, simulate concurrency incidents",
              },
              {
                role: "admin" as UserRole,
                title: "Platform Administrator — Aria Patel",
                desc: "Full platform telemetry, audit logs, webhooks & incident lab",
              },
            ].map((item) => (
              <button
                key={item.role}
                type="button"
                onClick={() => quickRole(item.role)}
                className="w-full rounded-xl border border-slate-700 bg-slate-800/80 p-3 text-left hover:bg-slate-800 transition-colors cursor-pointer"
              >
                <p className="text-sm font-bold text-white">{item.title}</p>
                <p className="text-xs text-slate-400">{item.desc}</p>
              </button>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
