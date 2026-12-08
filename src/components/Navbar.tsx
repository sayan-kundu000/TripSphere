"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  Building2,
  Compass,
  FileCode2,
  LogIn,
  LogOut,
  Plane,
  ShieldAlert,
  UserCheck,
} from "lucide-react";
import { useAuth, UserRole } from "./Providers";

const ROLE_LABELS: Record<UserRole, string> = {
  traveler: "Traveler",
  property_manager: "Property Manager",
  support_agent: "Support Agent",
  admin: "Platform Admin",
};

export function Navbar() {
  const pathname = usePathname();
  const { user, loginDemoRole, logout, loading } = useAuth();

  const navItems = [
    { href: "/", label: "Explore Stays", icon: Compass },
    { href: "/itinerary", label: "My Trips & Itinerary", icon: Plane },
    { href: "/portal", label: "Property Portal", icon: Building2 },
    { href: "/support", label: "Support & Incident Lab", icon: ShieldAlert },
    { href: "/api-docs", label: "API & Architecture", icon: FileCode2 },
  ];

  return (
    <header className="sticky top-0 z-40 border-b border-slate-200 bg-white/95 backdrop-blur">
      <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-3 px-4 py-3 sm:px-6">
        <div className="flex items-center gap-6">
          <Link href="/" className="flex items-center gap-2.5">
            <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-slate-900 text-white font-bold shadow-sm">
              TS
            </span>
            <div>
              <span className="text-lg font-bold tracking-tight text-slate-900">TripSphere</span>
              <span className="hidden sm:block text-[11px] font-medium text-slate-500">
                Travel Search &amp; Inventory Engine
              </span>
            </div>
          </Link>

          <nav aria-label="Primary Navigation" className="hidden lg:flex items-center gap-1">
            {navItems.map((item) => {
              const Icon = item.icon;
              const active =
                item.href === "/" ? pathname === "/" : pathname.startsWith(item.href);
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  className={`flex items-center gap-1.5 rounded-lg px-3 py-2 text-sm font-medium transition-colors ${
                    active
                      ? "bg-sky-50 text-sky-800"
                      : "text-slate-600 hover:bg-slate-100 hover:text-slate-900"
                  }`}
                >
                  <Icon className="h-4 w-4" />
                  {item.label}
                </Link>
              );
            })}
          </nav>
        </div>

        <div className="flex items-center gap-2">
          <div className="hidden md:flex items-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50 px-2 py-1">
            <span className="text-[11px] font-semibold uppercase tracking-wide text-slate-500 px-1">
              Quick Role:
            </span>
            {(["traveler", "property_manager", "support_agent", "admin"] as UserRole[]).map(
              (r) => (
                <button
                  key={r}
                  type="button"
                  disabled={loading}
                  onClick={() => loginDemoRole(r)}
                  className={`rounded-md px-2 py-1 text-xs font-medium transition-colors cursor-pointer ${
                    user?.role === r
                      ? "bg-slate-900 text-white"
                      : "text-slate-600 hover:bg-white hover:text-slate-900"
                  }`}
                >
                  {ROLE_LABELS[r].split(" ")[0]}
                </button>
              )
            )}
          </div>

          {user ? (
            <div className="flex items-center gap-2">
              <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-50 border border-emerald-200 px-3 py-1 text-xs font-semibold text-emerald-800">
                <UserCheck className="h-3.5 w-3.5" />
                {user.fullName} ({ROLE_LABELS[user.role]})
              </span>
              <button
                type="button"
                onClick={logout}
                aria-label="Sign out"
                className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-100 cursor-pointer"
              >
                <LogOut className="h-3.5 w-3.5" />
                Sign out
              </button>
            </div>
          ) : (
            <Link
              href="/login"
              className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 px-3.5 py-2 text-xs font-semibold text-white hover:bg-slate-800"
            >
              <LogIn className="h-3.5 w-3.5" />
              Sign In
            </Link>
          )}
        </div>
      </div>

      <nav
        aria-label="Mobile Navigation"
        className="flex lg:hidden items-center gap-1 overflow-x-auto border-t border-slate-100 px-4 py-2"
      >
        {navItems.map((item) => {
          const active =
            item.href === "/" ? pathname === "/" : pathname.startsWith(item.href);
          return (
            <Link
              key={item.href}
              href={item.href}
              className={`whitespace-nowrap rounded-md px-2.5 py-1 text-xs font-medium ${
                active ? "bg-sky-50 text-sky-800" : "text-slate-600"
              }`}
            >
              {item.label}
            </Link>
          );
        })}
      </nav>
    </header>
  );
}
