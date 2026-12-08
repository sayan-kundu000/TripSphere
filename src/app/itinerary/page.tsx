"use client";

import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Bell, CalendarCheck, MapPin, RefreshCw, XCircle } from "lucide-react";
import Link from "next/link";
import { useAuth } from "@/components/Providers";

export default function ItineraryPage() {
  const { user, loginDemoRole } = useAuth();
  const [cancellingId, setCancellingId] = useState<string | null>(null);
  const [cancelBanner, setCancelBanner] = useState<string | null>(null);

  const resQuery = useQuery({
    queryKey: ["reservations", user?.id],
    enabled: Boolean(user),
    queryFn: async () => {
      const res = await fetch("/api/v1/reservations");
      const json = await res.json();
      if (!json.ok) throw new Error(json?.error?.message || "Failed to load trips");
      return json.data.reservations;
    },
  });

  const notifQuery = useQuery({
    queryKey: ["notifications", user?.id],
    enabled: Boolean(user),
    queryFn: async () => {
      const res = await fetch("/api/v1/notifications");
      const json = await res.json();
      return json?.data?.notifications ?? [];
    },
  });

  async function handleCancel(reservationId: string) {
    setCancellingId(reservationId);
    setCancelBanner(null);
    try {
      const res = await fetch(`/api/v1/reservations/${reservationId}/cancel`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ reason: "Traveler cancelled via My Trips portal" }),
      });
      const json = await res.json();
      if (!json.ok) {
        setCancelBanner(json?.error?.message || "Could not cancel booking");
      } else {
        const refundAmt = ((json.data.refund?.amountCents ?? 0) / 100).toFixed(2);
        const feeAmt = ((json.data.refund?.feeCents ?? 0) / 100).toFixed(2);
        setCancelBanner(
          `Cancelled reservation cleanly. Refund processed: $${refundAmt} (Cancellation fee: $${feeAmt}). Room inventory released.`
        );
        resQuery.refetch();
        notifQuery.refetch();
      }
    } finally {
      setCancellingId(null);
    }
  }

  if (!user) {
    return (
      <div className="mx-auto max-w-3xl px-6 py-12">
        <div className="rounded-2xl border border-slate-200 bg-white p-8 text-center shadow-sm">
          <h1 className="text-xl font-extrabold text-slate-900">
            Sign in to view your Trips &amp; Digital Itinerary
          </h1>
          <p className="mt-2 text-sm text-slate-600">
            Traveler bookings, refunds, and notifications are protected by server-side JWT
            authorization.
          </p>
          <button
            type="button"
            onClick={() => loginDemoRole("traveler")}
            className="mt-5 rounded-xl bg-slate-900 px-5 py-2.5 text-xs font-bold text-white hover:bg-slate-800 cursor-pointer"
          >
            Sign In as Demo Traveler (Maya Lin)
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-6xl px-4 py-8 sm:px-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <span className="text-xs font-bold uppercase tracking-wider text-sky-700">
            Traveler Portal
          </span>
          <h1 className="text-2xl font-extrabold text-slate-900">
            My Trips, Digital Itinerary &amp; Refunds
          </h1>
        </div>
        <button
          type="button"
          onClick={() => {
            resQuery.refetch();
            notifQuery.refetch();
          }}
          className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
        >
          <RefreshCw className="h-3.5 w-3.5" />
          Refresh
        </button>
      </div>

      {cancelBanner && (
        <div className="mt-4 rounded-xl border border-emerald-200 bg-emerald-50 p-4 text-sm font-medium text-emerald-900">
          {cancelBanner}
        </div>
      )}

      <div className="mt-6 grid grid-cols-1 gap-6 lg:grid-cols-3">
        <div className="lg:col-span-2 space-y-5">
          {resQuery.isLoading && (
            <div className="h-48 animate-pulse rounded-2xl border border-slate-200 bg-white" />
          )}

          {resQuery.data && resQuery.data.length === 0 && (
            <div className="rounded-2xl border border-slate-200 bg-white p-8 text-center">
              <p className="text-sm font-semibold text-slate-700">No reservations found yet.</p>
              <Link
                href="/"
                className="mt-3 inline-block rounded-lg bg-orange-600 px-4 py-2 text-xs font-bold text-white"
              >
                Explore Destinations
              </Link>
            </div>
          )}

          {resQuery.data?.map(
            (entry: {
              reservation: {
                id: string;
                bookingReference: string;
                status: string;
                checkIn: string;
                checkOut: string;
                roomsCount: number;
                guestsCount: number;
                totalCents: number;
                refundedCents: number;
                cancellationFeeCents: number;
                currency: string;
              };
              property: { name: string; city: string; country: string; timezone: string } | null;
              roomType: { name: string } | null;
              ratePlan: { name: string; refundable: boolean; freeCancelHours: number } | null;
              itinerary: Array<{
                id: string;
                title: string;
                scheduledDate: string;
                scheduledTime: string;
                location: string;
                notes: string;
                status: string;
              }>;
            }) => {
              const r = entry.reservation;
              return (
                <article
                  key={r.id}
                  className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm"
                >
                  <div className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-100 pb-4">
                    <div>
                      <span className="font-mono text-xs font-bold text-slate-500">
                        {r.bookingReference}
                      </span>
                      <h2 className="text-lg font-extrabold text-slate-900">
                        {entry.property?.name || "Property"} —{" "}
                        <span className="font-semibold text-slate-600">
                          {entry.property?.city}
                        </span>
                      </h2>
                      <p className="text-xs text-slate-500">
                        {entry.roomType?.name} • {entry.ratePlan?.name}
                      </p>
                    </div>
                    <span
                      className={`rounded-full px-3 py-1 text-xs font-bold uppercase ${
                        r.status === "confirmed"
                          ? "bg-emerald-50 text-emerald-800 border border-emerald-200"
                          : r.status === "refunded" || r.status === "cancelled"
                          ? "bg-amber-50 text-amber-800 border border-amber-200"
                          : "bg-rose-50 text-rose-800 border border-rose-200"
                      }`}
                    >
                      {r.status}
                    </span>
                  </div>

                  <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-4 text-xs">
                    <div>
                      <span className="text-slate-500">Check-in</span>
                      <p className="font-bold text-slate-900">{r.checkIn}</p>
                    </div>
                    <div>
                      <span className="text-slate-500">Check-out</span>
                      <p className="font-bold text-slate-900">{r.checkOut}</p>
                    </div>
                    <div>
                      <span className="text-slate-500">Total Paid</span>
                      <p className="font-bold text-slate-900">
                        ${(r.totalCents / 100).toFixed(2)} {r.currency}
                      </p>
                    </div>
                    <div>
                      <span className="text-slate-500">Refund / Fee</span>
                      <p className="font-bold text-slate-900">
                        ${(r.refundedCents / 100).toFixed(2)} / $
                        {(r.cancellationFeeCents / 100).toFixed(2)}
                      </p>
                    </div>
                  </div>

                  {entry.itinerary.length > 0 && (
                    <div className="mt-4 rounded-xl bg-slate-50 p-3.5">
                      <h3 className="text-xs font-bold uppercase tracking-wider text-slate-500 flex items-center gap-1.5">
                        <CalendarCheck className="h-3.5 w-3.5 text-sky-700" />
                        Itinerary Schedule ({entry.property?.timezone})
                      </h3>
                      <ul className="mt-2 space-y-2 text-xs">
                        {entry.itinerary.map((item) => (
                          <li
                            key={item.id}
                            className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-white px-3 py-2 border border-slate-200"
                          >
                            <div>
                              <span className="font-bold text-slate-900">{item.title}</span>
                              <p className="text-slate-500 flex items-center gap-1">
                                <MapPin className="h-3 w-3" /> {item.location} — {item.notes}
                              </p>
                            </div>
                            <span className="font-mono font-semibold text-slate-700">
                              {item.scheduledDate} {item.scheduledTime} ({item.status})
                            </span>
                          </li>
                        ))}
                      </ul>
                    </div>
                  )}

                  {r.status === "confirmed" && (
                    <div className="mt-4 flex items-center justify-between border-t border-slate-100 pt-3">
                      <p className="text-xs text-slate-500">
                        {entry.ratePlan?.refundable
                          ? `Refundable up to ${entry.ratePlan.freeCancelHours}h before check-in`
                          : "Non-refundable advance rate (100% penalty applies)"}
                      </p>
                      <button
                        type="button"
                        disabled={cancellingId === r.id}
                        onClick={() => handleCancel(r.id)}
                        className="inline-flex items-center gap-1.5 rounded-lg border border-rose-200 bg-rose-50 px-3 py-1.5 text-xs font-bold text-rose-800 hover:bg-rose-100 cursor-pointer"
                      >
                        <XCircle className="h-3.5 w-3.5" />
                        {cancellingId === r.id ? "Cancelling..." : "Cancel & Process Refund"}
                      </button>
                    </div>
                  )}
                </article>
              );
            }
          )}
        </div>

        {/* Notifications Panel */}
        <aside className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm h-fit">
          <h2 className="text-sm font-bold text-slate-900 flex items-center gap-1.5">
            <Bell className="h-4 w-4 text-orange-600" />
            Notifications &amp; Receipts
          </h2>
          <div className="mt-4 space-y-3">
            {notifQuery.data?.slice(0, 8).map(
              (n: {
                id: string;
                channel: string;
                subject: string;
                body: string;
                createdAt: string;
              }) => (
                <div
                  key={n.id}
                  className="rounded-xl border border-slate-100 bg-slate-50 p-3 text-xs"
                >
                  <span className="font-mono text-[10px] uppercase text-sky-700 font-bold">
                    {n.channel}
                  </span>
                  <p className="font-bold text-slate-900 mt-0.5">{n.subject}</p>
                  <p className="text-slate-600 mt-1">{n.body}</p>
                </div>
              )
            )}
          </div>
        </aside>
      </div>
    </div>
  );
}
