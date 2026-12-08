"use client";

import { useState } from "react";
import { useParams, useRouter, useSearchParams } from "next/navigation";
import { useQuery } from "@tanstack/react-query";
import { ArrowLeft, CheckCircle2, Clock, Compass, Lock, ShieldCheck, Star } from "lucide-react";
import Link from "next/link";
import { useAuth } from "@/components/Providers";

function offsetDay(days: number): string {
  const d = new Date();
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

export default function PropertyDetailPage() {
  const params = useParams<{ id: string }>();
  const sp = useSearchParams();
  const router = useRouter();
  const { user, loginDemoRole } = useAuth();

  const [checkIn, setCheckIn] = useState(sp.get("checkIn") || offsetDay(3));
  const [checkOut, setCheckOut] = useState(sp.get("checkOut") || offsetDay(6));
  const [rooms, setRooms] = useState(Number(sp.get("rooms") || 1));
  const [guests, setGuests] = useState(Number(sp.get("guests") || 2));
  const [holdError, setHoldError] = useState<string | null>(null);
  const [holdingPlanId, setHoldingPlanId] = useState<string | null>(null);

  const { data, isLoading, error } = useQuery({
    queryKey: ["property", params.id, checkIn, checkOut, rooms, guests],
    queryFn: async () => {
      const res = await fetch(
        `/api/v1/properties/${params.id}?checkIn=${checkIn}&checkOut=${checkOut}&rooms=${rooms}&guests=${guests}`
      );
      const json = await res.json();
      if (!json.ok) throw new Error(json?.error?.message || "Property not found");
      return json.data;
    },
  });

  async function handleHoldRoom(roomTypeId: string, ratePlanId: string) {
    setHoldError(null);
    setHoldingPlanId(ratePlanId);
    try {
      if (!user) {
        await loginDemoRole("traveler");
      }
      const res = await fetch("/api/v1/holds", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          propertyId: data.property.id,
          roomTypeId,
          ratePlanId,
          checkIn,
          checkOut,
          roomsCount: rooms,
          guestsCount: guests,
          idempotencyKey: `hold_${data.property.id}_${roomTypeId}_${ratePlanId}_${Date.now()}`,
        }),
      });
      const json = await res.json();
      if (!json.ok) {
        setHoldError(json?.error?.message || "Unable to place inventory hold");
        return;
      }
      router.push(`/checkout/${json.data.hold.id}`);
    } catch (err) {
      setHoldError(err instanceof Error ? err.message : "Hold creation failed");
    } finally {
      setHoldingPlanId(null);
    }
  }

  if (isLoading) {
    return (
      <div className="mx-auto max-w-6xl px-6 py-10">
        <div className="h-96 animate-pulse rounded-2xl bg-white border border-slate-200" />
      </div>
    );
  }

  if (error || !data) {
    return (
      <div className="mx-auto max-w-4xl px-6 py-12">
        <div className="rounded-2xl border border-rose-200 bg-rose-50 p-6 text-rose-800">
          {(error as Error)?.message || "Could not load property"}
        </div>
      </div>
    );
  }

  const prop = data.property;

  return (
    <div className="mx-auto max-w-6xl px-4 py-8 sm:px-6">
      <Link
        href="/"
        className="inline-flex items-center gap-1.5 text-xs font-semibold text-sky-800 hover:underline"
      >
        <ArrowLeft className="h-4 w-4" />
        Back to Destination Search
      </Link>

      {/* Hero Header */}
      <div className="mt-4 grid grid-cols-1 gap-6 lg:grid-cols-3">
        <div className="lg:col-span-2 overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
          <img
            src={prop.imageUrl}
            alt={prop.name}
            className="h-64 w-full object-cover"
          />
          <div className="p-6">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs font-bold uppercase tracking-wider text-sky-700">
                {prop.city}, {prop.country} • {prop.timezone}
              </span>
              <span className="inline-flex items-center gap-1 rounded-full bg-amber-50 border border-amber-200 px-3 py-1 text-xs font-bold text-amber-800">
                <Star className="h-3.5 w-3.5 fill-amber-500 text-amber-500" />
                {prop.reviewScore.toFixed(1)} ({prop.reviewCount} reviews)
              </span>
            </div>
            <h1 className="mt-2 text-2xl sm:text-3xl font-extrabold text-slate-900">
              {prop.name}
            </h1>
            <p className="mt-1 text-sm text-slate-500">{prop.address}</p>
            <p className="mt-4 text-sm leading-relaxed text-slate-700">{prop.description}</p>

            <div className="mt-5 flex flex-wrap gap-2">
              {prop.amenities.map((am: string) => (
                <span
                  key={am}
                  className="inline-flex items-center gap-1 rounded-lg bg-slate-100 px-3 py-1 text-xs font-medium text-slate-700"
                >
                  <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600" />
                  {am}
                </span>
              ))}
            </div>
          </div>
        </div>

        {/* Interactive Geolocation & Date Quote Panel */}
        <div className="space-y-4">
          <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-bold text-slate-900 flex items-center gap-1.5">
                <Compass className="h-4 w-4 text-sky-700" />
                Property Coordinates &amp; Map Pin
              </h2>
              <span className="text-[11px] font-mono text-slate-500">
                {prop.latitude.toFixed(3)}, {prop.longitude.toFixed(3)}
              </span>
            </div>
            <svg
              viewBox="0 0 320 140"
              aria-label={`Location pin map for ${prop.name}`}
              className="mt-3 w-full rounded-xl border border-slate-200 bg-sky-50"
            >
              <defs>
                <pattern id="grid" width="20" height="20" patternUnits="userSpaceOnUse">
                  <path d="M 20 0 L 0 0 0 20" fill="none" stroke="#bae6fd" strokeWidth="0.7" />
                </pattern>
              </defs>
              <rect width="320" height="140" fill="url(#grid)" />
              <path d="M0,95 Q90,70 180,88 T320,76" fill="none" stroke="#38bdf8" strokeWidth="6" opacity="0.5" />
              <circle cx="160" cy="68" r="26" fill="#0284c7" opacity="0.16" />
              <circle cx="160" cy="68" r="8" fill="#ea580c" stroke="#ffffff" strokeWidth="2.5" />
              <text x="160" y="106" textAnchor="middle" fontSize="11" fontWeight="700" fill="#0f172a">
                {prop.name} ({prop.city})
              </text>
            </svg>
          </div>

          <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
            <h2 className="text-sm font-bold text-slate-900">Adjust Stay Dates &amp; Guests</h2>
            <div className="mt-3 grid grid-cols-2 gap-3">
              <div>
                <label htmlFor="prop-ci" className="text-xs font-semibold text-slate-500">
                  Check-in
                </label>
                <input
                  id="prop-ci"
                  type="date"
                  value={checkIn}
                  onChange={(e) => setCheckIn(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs font-medium"
                />
              </div>
              <div>
                <label htmlFor="prop-co" className="text-xs font-semibold text-slate-500">
                  Check-out
                </label>
                <input
                  id="prop-co"
                  type="date"
                  value={checkOut}
                  onChange={(e) => setCheckOut(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs font-medium"
                />
              </div>
              <div>
                <label htmlFor="prop-rooms" className="text-xs font-semibold text-slate-500">
                  Rooms
                </label>
                <select
                  id="prop-rooms"
                  value={rooms}
                  onChange={(e) => setRooms(Number(e.target.value))}
                  className="mt-1 w-full rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs font-medium"
                >
                  {[1, 2, 3].map((n) => (
                    <option key={n} value={n}>
                      {n} Room{n > 1 ? "s" : ""}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label htmlFor="prop-guests" className="text-xs font-semibold text-slate-500">
                  Guests
                </label>
                <select
                  id="prop-guests"
                  value={guests}
                  onChange={(e) => setGuests(Number(e.target.value))}
                  className="mt-1 w-full rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs font-medium"
                >
                  {[1, 2, 3, 4, 5].map((n) => (
                    <option key={n} value={n}>
                      {n} Guest{n > 1 ? "s" : ""}
                    </option>
                  ))}
                </select>
              </div>
            </div>
            <p className="mt-3 text-xs text-slate-500">
              Showing live prices for <strong>{data.nights} night(s)</strong>. Long stays (4+
              nights) automatically receive seasonal discounts.
            </p>
          </div>
        </div>
      </div>

      {holdError && (
        <div
          role="alert"
          className="mt-6 rounded-xl border border-rose-200 bg-rose-50 p-4 text-sm font-medium text-rose-800"
        >
          {holdError}
        </div>
      )}

      {/* Room Types & Rate Plans */}
      <section className="mt-8 space-y-6">
        <h2 className="text-xl font-extrabold text-slate-900">
          Compare Room Options &amp; Rate Plans
        </h2>

        {data.roomOptions.map(
          (opt: {
            roomType: {
              id: string;
              name: string;
              code: string;
              maxGuests: number;
              bedConfig: string;
              sizeSqm: number;
              amenities: string[];
            };
            availableUnits: number;
            quotedPlans: Array<{
              ratePlan: {
                id: string;
                name: string;
                mealPlan: string;
                refundable: boolean;
                freeCancelHours: number;
                penaltyPercent: number;
              };
              pricing: {
                nights: number;
                subtotalCents: number;
                occupancySurchargeCents: number;
                longStayDiscountCents: number;
                taxCents: number;
                totalCents: number;
                currency: string;
                pricingSource: string;
              };
            }>;
          }) => {
            const enoughCapacity = opt.roomType.maxGuests * rooms >= guests;
            const enoughUnits = opt.availableUnits >= rooms;

            return (
              <div
                key={opt.roomType.id}
                className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm"
              >
                <div className="flex flex-wrap items-start justify-between gap-4 border-b border-slate-100 pb-4">
                  <div>
                    <span className="text-xs font-mono font-bold text-slate-400">
                      {opt.roomType.code}
                    </span>
                    <h3 className="text-lg font-bold text-slate-900">{opt.roomType.name}</h3>
                    <p className="mt-1 text-xs text-slate-600">
                      {opt.roomType.bedConfig} • {opt.roomType.sizeSqm} m² • Up to{" "}
                      {opt.roomType.maxGuests} guests/room
                    </p>
                  </div>
                  <span
                    className={`rounded-full px-3 py-1 text-xs font-bold ${
                      enoughUnits
                        ? "bg-emerald-50 text-emerald-800 border border-emerald-200"
                        : "bg-rose-50 text-rose-700 border border-rose-200"
                    }`}
                  >
                    {opt.availableUnits} unit(s) available for selected dates
                  </span>
                </div>

                <div className="mt-4 grid grid-cols-1 gap-4 md:grid-cols-2">
                  {opt.quotedPlans.map((qp) => (
                    <div
                      key={qp.ratePlan.id}
                      className="flex flex-col justify-between rounded-xl border border-slate-200 bg-slate-50/70 p-4"
                    >
                      <div>
                        <div className="flex items-center justify-between gap-2">
                          <h4 className="text-sm font-bold text-slate-900">
                            {qp.ratePlan.name}
                          </h4>
                          <span className="rounded bg-white px-2 py-0.5 text-[10px] font-bold uppercase text-slate-600 border border-slate-200">
                            {qp.ratePlan.mealPlan.replace("_", " ")}
                          </span>
                        </div>
                        <p className="mt-1.5 text-xs text-slate-600 flex items-center gap-1">
                          <ShieldCheck className="h-3.5 w-3.5 text-sky-700" />
                          {qp.ratePlan.refundable
                            ? `Free cancellation up to ${qp.ratePlan.freeCancelHours}h before check-in (${qp.ratePlan.penaltyPercent}% late fee)`
                            : "Non-refundable promotional rate"}
                        </p>

                        <dl className="mt-3 space-y-1 text-xs text-slate-600 border-t border-slate-200 pt-2.5">
                          <div className="flex justify-between">
                            <dt>Room Subtotal ({qp.pricing.nights} nights)</dt>
                            <dd>${(qp.pricing.subtotalCents / 100).toFixed(2)}</dd>
                          </div>
                          {qp.pricing.occupancySurchargeCents > 0 && (
                            <div className="flex justify-between">
                              <dt>Extra Guest Occupancy</dt>
                              <dd>+${(qp.pricing.occupancySurchargeCents / 100).toFixed(2)}</dd>
                            </div>
                          )}
                          {qp.pricing.longStayDiscountCents > 0 && (
                            <div className="flex justify-between text-emerald-700 font-semibold">
                              <dt>Long-Stay Discount</dt>
                              <dd>-${(qp.pricing.longStayDiscountCents / 100).toFixed(2)}</dd>
                            </div>
                          )}
                          <div className="flex justify-between">
                            <dt>Taxes &amp; Hospitality Levies</dt>
                            <dd>${(qp.pricing.taxCents / 100).toFixed(2)}</dd>
                          </div>
                        </dl>
                      </div>

                      <div className="mt-4 flex items-center justify-between border-t border-slate-200 pt-3">
                        <div>
                          <span className="text-[11px] text-slate-500">
                            Total ({qp.pricing.currency})
                          </span>
                          <p className="text-lg font-extrabold text-slate-900">
                            ${(qp.pricing.totalCents / 100).toFixed(2)}
                          </p>
                        </div>

                        <button
                          type="button"
                          disabled={!enoughUnits || !enoughCapacity || holdingPlanId === qp.ratePlan.id}
                          onClick={() => handleHoldRoom(opt.roomType.id, qp.ratePlan.id)}
                          className="inline-flex items-center gap-1.5 rounded-xl bg-orange-600 px-4 py-2 text-xs font-bold text-white hover:bg-orange-700 disabled:bg-slate-300 disabled:cursor-not-allowed cursor-pointer"
                        >
                          <Lock className="h-3.5 w-3.5" />
                          {holdingPlanId === qp.ratePlan.id
                            ? "Locking Inventory..."
                            : !enoughCapacity
                            ? "Exceeds Guest Limit"
                            : !enoughUnits
                            ? "Sold Out"
                            : "Hold & Checkout"}
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            );
          }
        )}
      </section>
    </div>
  );
}
