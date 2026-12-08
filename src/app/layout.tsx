import type { Metadata } from "next";
import { Navbar } from "@/components/Navbar";
import { Providers } from "@/components/Providers";
import "./globals.css";

export const metadata: Metadata = {
  title: "TripSphere — Travel Search, Hotel Inventory & Reservation Platform",
  description:
    "Search global destinations, compare room rate plans, hold inventory atomically, pay in sandbox, and manage property portfolios.",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body className="min-h-screen flex flex-col bg-slate-50 text-slate-900 antialiased">
        <Providers>
          <Navbar />
          <main className="flex-1">{children}</main>
          <footer className="border-t border-slate-200 bg-white mt-14">
            <div className="mx-auto flex max-w-7xl flex-col sm:flex-row items-center justify-between gap-3 px-6 py-6 text-xs text-slate-500">
              <p>
                <strong>TripSphere</strong> — Travel Search, Hotel Inventory &amp; Reservation
                Platform (Synthetic Sandbox Environment)
              </p>
              <div className="flex items-center gap-4">
                <a href="/api/v1/health" className="hover:text-slate-800 underline">
                  API Health
                </a>
                <a href="/api-docs" className="hover:text-slate-800 underline">
                  OpenAPI &amp; Architecture
                </a>
                <a href="/support" className="hover:text-slate-800 underline">
                  Incident Lab
                </a>
              </div>
            </div>
          </footer>
        </Providers>
      </body>
    </html>
  );
}
