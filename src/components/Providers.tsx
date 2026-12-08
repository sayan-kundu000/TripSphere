"use client";

import React, { createContext, useCallback, useContext, useEffect, useState } from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";

export type UserRole = "traveler" | "property_manager" | "support_agent" | "admin";

export interface ClientUser {
  id: string;
  email: string;
  fullName: string;
  role: UserRole;
  phone: string;
}

interface AuthContextValue {
  user: ClientUser | null;
  loading: boolean;
  refreshUser: () => Promise<void>;
  loginDemoRole: (role: UserRole) => Promise<void>;
  logout: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

const DEMO_EMAILS: Record<UserRole, string> = {
  traveler: "maya.lin@tripsphere.demo",
  property_manager: "elena.rossi@tripsphere.demo",
  support_agent: "marcus.vance@tripsphere.demo",
  admin: "aria.patel@tripsphere.demo",
};

export function Providers({ children }: { children: React.ReactNode }) {
  const [queryClient] = useState(
    () =>
      new QueryClient({
        defaultOptions: {
          queries: {
            staleTime: 10_000,
            retry: 1,
          },
        },
      })
  );
  const [user, setUser] = useState<ClientUser | null>(null);
  const [loading, setLoading] = useState(true);

  const refreshUser = useCallback(async () => {
    try {
      const res = await fetch("/api/v1/auth/me", { cache: "no-store" });
      const json = await res.json();
      setUser(json?.data?.user ?? null);
    } catch {
      setUser(null);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    refreshUser();
  }, [refreshUser]);

  const loginDemoRole = useCallback(
    async (role: UserRole) => {
      setLoading(true);
      try {
        const res = await fetch("/api/v1/auth/login", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            email: DEMO_EMAILS[role],
            password: "TripSphere#2026",
          }),
        });
        const json = await res.json();
        if (json?.ok && json?.data?.user) {
          setUser(json.data.user);
        }
      } finally {
        setLoading(false);
      }
    },
    []
  );

  const logout = useCallback(async () => {
    await fetch("/api/v1/auth/logout", { method: "POST" });
    setUser(null);
  }, []);

  return (
    <QueryClientProvider client={queryClient}>
      <AuthContext.Provider value={{ user, loading, refreshUser, loginDemoRole, logout }}>
        {children}
      </AuthContext.Provider>
    </QueryClientProvider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error("useAuth must be used inside Providers");
  return ctx;
}
