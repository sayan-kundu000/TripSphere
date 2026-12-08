"use client";

import { useEffect, useState } from "react";
import { useParams, useRouter } from "next/navigation";
import { useQuery } from "@tanstack/react-query";
import { AlertTriangle, CheckCircle2, Clock, CreditCard, ShieldCheck } from "lucide-react";
import Link from "next/link";
import { useAuth } from "@/components/Providers";

export default function CheckoutPage() {
  const params = useParams<{ holdId: string }>();
  const router = useRouter();
  const { user } = useAuth();

  const [firstName, setFirstName] = useState("Maya");
  const [lastName, setLastName] = useState("Lin");
  const [email, setEmail] = useState("maya.lin@tripsphere.demo");
  const [phone, setPhone] = useState("+1-555-0101");
  const [specialRequests, setSpecialRequests] = useState("High floor quiet room");
  const [paymentOutcome, setPaymentOutcome] = useState<
    "success" | "card_declined" | "timeout" | "insufficient_funds"
  >("success");
  const [submitting, setSubmitting] = useState(false);
  const [result, setResult] = useState<{
    failed?: boolean;
    failureReason?: string;
    reservation?: { id: string; bookingReference: string; status: string; totalCents: number };
    payment?: { status: string; providerPaymentId: string };
  } | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const [secondsLeft, setSecondsLeft] = useState<number | null>(null);

  useEffect(() => {
    if (user) {
      const parts = user.fullName.split(" ");
      setFirstName(parts[0] || "Traveler");
      setLastName(parts.slice(1).join(" ") || "Guest");
      setEmail(user.email);
      setPhone(user.phone || "+1-555-0100");
    }
  }, [user]);

  const { data, isLoading, error } = useQuery({
    queryKey: ["hold", params.holdId],
    queryFn: async () => {
      const res = await fetch(`/api/v1/holds/${params.holdId}`);
      const json = await res.json();
      if (!json.ok) throw new Error(json?.error?.message || "Hold not found or unauthorized");
      return json.data;
    },
  });

  useEffect(() => {
    if (!data?.hold?.expiresAt) return;
    const updateTimer = () => {
      const diff = Math.max(
        0,
        Math.floor((new Date(data.hold.expiresAt).getTime() - Date.now()) / 1000)
      );
      setSecondsLeft(diff);
    };
    updateTimer();
    const id = setInterval(updateTimer, 1000);
    return () => clearInterval(id);
  }, [data?.hold?.expiresAt]);

  async function handleConfirm(e: React.FormEvent) {
    e.preventDefault();
    setFormError(null);
    setSubmitting(true);
    try {
      const res = await fetch("/api/v1/reservations", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          holdId: params.holdId,
          guest: { firstName, lastName, email, phone, specialRequests },
          paymentOutcome,
          idempotencyKey: `checkout_${params.holdId}_${paymentOutcome}_${Date.now()}`,
        }),
      });
      const json = await res.json();
      if (!json.ok && !json.data) {
        setFormError(json?.error?.message || "Checkout failed");
        return;
      }
      setResult(json.data);
    } catch (err) {
      setFormError(err instanceof Error ? err.message : "Network error");
    } finally {
      setSubmitting(false);
    }
  }

  async function handleReleaseHold() {
    await fetch(`/api/v1/holds/${params.holdId}`, { method: "DELETE" });
    router.push("/");
  }

  if (isLoading) {
    return (
      <div className="mx-auto max-w-4xl px-6 py-10">
        <div className="h-80 animate-pulse rounded-2xl bg-white border border-slate-200" />
      </div>
    );
  }

  if (error || !data) {
    return (
      <div className="mx-auto max-w-4xl px-6 py-12">
        <div className="rounded-2xl border border-rose-200 bg-rose-50 p-6 text-rose-800">
          <h1 className="text-lg font-bold">Cannot access inventory hold</h1>
          <p className="mt-1 text-sm">{(error as Error)?.message}</p>
          <Link href="/" className="mt-4 inline-block text-xs font-bold underline">
            Return to Search
          </Link>
        </div>
      </div>
    );
  }

  const { hold, property, roomType, ratePlan } = data;

  return (
    <div className="mx-auto max-w-5xl px-4 py-8 sm:px-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <span className="text-xs font-bold uppercase tracking-wider text-sky-700">
            Atomic Hold Checkout
          </span>
          <h1 className="text-2xl font-extrabold text-slate-900">
            Complete Your Stay at {property?.name}
          </h1>
        </div>

        <div className="inline-flex items-center gap-2 rounded-xl bg-amber-50 border border-amber-200 px-4 py-2 text-xs font-bold text-amber-900">
          <Clock className="h-4 w-4 text-amber-600" />
          {hold.status === "active" && secondsLeft !== null
            ? `Hold expires in ${Math.floor(secondsLeft / 60)}m ${secondsLeft % 60}s`
            : `Hold Status: ${hold.status.toUpperCase()}`}
        </div>
      </div>

      {result && !result.failed && result.reservation && (
        <div className="mt-6 rounded-2xl border border-emerald-200 bg-emerald-50 p-6 text-emerald-900 shadow-sm">
          <div className="flex items-start gap-3">
            <CheckCircle2 className="h-7 w-7 text-emerald-600 shrink-0" />
            <div>
              <h2 className="text-xl font-extrabold">
                Reservation Confirmed — {result.reservation.bookingReference}
              </h2>
              <p className="mt-1 text-sm">
                Sandbox payment ({result.payment?.providerPaymentId}) captured{" "}
                <strong>${(result.reservation.totalCents / 100).toFixed(2)}</strong>. Your digital
                itinerary and confirmation email have been generated.
              </p>
              <div className="mt-4 flex gap-3">
                <Link
                  href="/itinerary"
                  className="rounded-xl bg-emerald-700 px-4 py-2 text-xs font-bold text-white hover:bg-emerald-800"
                >
                  Open My Trips &amp; Itinerary
                </Link>
                <Link
                  href="/"
                  className="rounded-xl border border-emerald-300 bg-white px-4 py-2 text-xs font-bold text-emerald-900"
                >
                  Book Another Stay
                </Link>
              </div>
            </div>
          </div>
        </div>
      )}

      {result && result.failed && (
        <div
          role="alert"
          className="mt-6 rounded-2xl border border-rose-200 bg-rose-50 p-6 text-rose-900"
        >
          <div className="flex items-start gap-3">
            <AlertTriangle className="h-6 w-6 text-rose-600 shrink-0" />
            <div>
              <h2 className="text-lg font-extrabold">
                Payment Failed — Inventory Safely Released
              </h2>
              <p className="mt-1 text-sm">
                {result.failureReason}. Per TripSphere&apos;s consistency guarantee, reservation{" "}
                <code>{result.reservation?.bookingReference}</code> remains{" "}
                <strong>{result.reservation?.status}</strong> and held room units were immediately
                returned to public availability.
              </p>
              <Link
                href={`/properties/${property?.slug}`}
                className="mt-4 inline-block rounded-lg bg-rose-700 px-4 py-2 text-xs font-bold text-white"
              >
                Re-select Room &amp; Retry
              </Link>
            </div>
          </div>
        </div>
      )}

      {!result && (
        <div className="mt-6 grid grid-cols-1 gap-6 lg:grid-cols-3">
          <form
            onSubmit={handleConfirm}
            className="lg:col-span-2 space-y-5 rounded-2xl border border-slate-200 bg-white p-6 shadow-sm"
          >
            <h2 className="text-lg font-bold text-slate-900">Primary Guest Details</h2>
            {formError && (
              <div className="rounded-lg bg-rose-50 border border-rose-200 p-3 text-xs font-semibold text-rose-800">
                {formError}
              </div>
            )}

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div>
                <label htmlFor="guest-first" className="text-xs font-semibold text-slate-600">
                  First Name
                </label>
                <input
                  id="guest-first"
                  required
                  value={firstName}
                  onChange={(e) => setFirstName(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label htmlFor="guest-last" className="text-xs font-semibold text-slate-600">
                  Last Name
                </label>
                <input
                  id="guest-last"
                  required
                  value={lastName}
                  onChange={(e) => setLastName(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label htmlFor="guest-email" className="text-xs font-semibold text-slate-600">
                  Confirmation Email
                </label>
                <input
                  id="guest-email"
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label htmlFor="guest-phone" className="text-xs font-semibold text-slate-600">
                  Contact Phone
                </label>
                <input
                  id="guest-phone"
                  required
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm"
                />
              </div>
            </div>

            <div>
              <label htmlFor="guest-notes" className="text-xs font-semibold text-slate-600">
                Special Requests
              </label>
              <input
                id="guest-notes"
                value={specialRequests}
                onChange={(e) => setSpecialRequests(e.target.value)}
                className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm"
              />
            </div>

            <div className="border-t border-slate-100 pt-5">
              <h2 className="text-lg font-bold text-slate-900 flex items-center gap-2">
                <CreditCard className="h-5 w-5 text-sky-700" />
                Sandbox Payment Gateway
              </h2>
              <p className="mt-1 text-xs text-slate-500">
                Educational sandbox only — select an outcome to verify both happy-path confirmation
                and automatic inventory release on payment failure.
              </p>

              <div className="mt-3 grid grid-cols-1 gap-2 sm:grid-cols-2">
                {[
                  { id: "success", label: "Approve Payment (Visa Sandbox •••• 4242)" },
                  { id: "card_declined", label: "Simulate Card Declined (Release Hold)" },
                  { id: "timeout", label: "Simulate Gateway Timeout" },
                  { id: "insufficient_funds", label: "Simulate Insufficient Funds" },
                ].map((opt) => (
                  <label
                    key={opt.id}
                    className={`flex items-center gap-2 rounded-xl border p-3 text-xs font-semibold cursor-pointer ${
                      paymentOutcome === opt.id
                        ? "border-sky-700 bg-sky-50 text-sky-900"
                        : "border-slate-200 text-slate-700"
                    }`}
                  >
                    <input
                      type="radio"
                      name="paymentOutcome"
                      value={opt.id}
                      checked={paymentOutcome === opt.id}
                      onChange={() =>
                        setPaymentOutcome(
                          opt.id as
                            | "success"
                            | "card_declined"
                            | "timeout"
                            | "insufficient_funds"
                        )
                      }
                    />
                    {opt.label}
                  </label>
                ))}
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3 pt-2">
              <button
                type="button"
                onClick={handleReleaseHold}
                className="rounded-xl border border-slate-200 px-4 py-2.5 text-xs font-semibold text-slate-700 hover:bg-slate-100 cursor-pointer"
              >
                Cancel &amp; Release Hold
              </button>
              <button
                type="submit"
                disabled={submitting || hold.status !== "active"}
                className="inline-flex items-center gap-2 rounded-xl bg-orange-600 px-6 py-3 text-sm font-bold text-white hover:bg-orange-700 disabled:bg-slate-300 cursor-pointer"
              >
                <ShieldCheck className="h-4 w-4" />
                {submitting
                  ? "Processing..."
                  : `Pay $${(hold.quotedTotalCents / 100).toFixed(2)} & Confirm`}
              </button>
            </div>
          </form>

          {/* Summary */}
          <aside className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm h-fit">
            <h2 className="text-base font-bold text-slate-900">Booking Summary</h2>
            <p className="mt-1 text-sm font-semibold text-sky-800">{property?.name}</p>
            <p className="text-xs text-slate-500">
              {roomType?.name} • {ratePlan?.name}
            </p>
            <dl className="mt-4 space-y-2 border-t border-slate-100 pt-4 text-xs">
              <div className="flex justify-between">
                <dt className="text-slate-500">Check-in</dt>
                <dd className="font-semibold">{hold.checkIn}</dd>
              </div>
              <div className="flex justify-between">
                <dt className="text-slate-500">Check-out</dt>
                <dd className="font-semibold">{hold.checkOut}</dd>
              </div>
              <div className="flex justify-between">
                <dt className="text-slate-500">Rooms / Guests</dt>
                <dd className="font-semibold">
                  {hold.roomsCount} rm / {hold.guestsCount} guests
                </dd>
              </div>
              <div className="flex justify-between">
                <dt className="text-slate-500">Taxes &amp; Fees</dt>
                <dd className="font-semibold">
                  ${(hold.pricingBreakdown.taxCents / 100).toFixed(2)}
                </dd>
              </div>
              <div className="flex justify-between border-t border-slate-100 pt-2 text-sm font-extrabold text-slate-900">
                <dt>Total Due</dt>
                <dd>${(hold.quotedTotalCents / 100).toFixed(2)}</dd>
              </div>
            </dl>
          </aside>
        </div>
      )}
    </div>
  );
}
