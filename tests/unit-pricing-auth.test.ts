import { beforeEach, describe, expect, it } from "vitest";
import {
  assertBookingAccess,
  requireRole,
  signAccessToken,
  verifyAccessToken,
} from "../src/server/auth";
import { ForbiddenError } from "../src/server/errors";
import {
  calculateCancellationFeeCents,
  calculatePricingLocal,
  enumerateStayDates,
} from "../src/server/pricing-client";
import { createInitialStoreState } from "../src/server/seed-data";
import { resetStoreForTests } from "../src/server/store";

describe("TripSphere Pricing, Timezone & Auth Unit Tests", () => {
  beforeEach(() => {
    resetStoreForTests();
  });

  it("enumerates leap-year and month-boundary dates accurately", () => {
    const dates = enumerateStayDates("2028-02-28", "2028-03-02");
    expect(dates).toEqual(["2028-02-28", "2028-02-29", "2028-03-01"]);
  });

  it("rejects invalid stay ranges where checkOut <= checkIn", () => {
    expect(() => enumerateStayDates("2026-09-10", "2026-09-10")).toThrow();
    expect(() => enumerateStayDates("2026-09-12", "2026-09-10")).toThrow();
  });

  it("computes seasonal pricing, occupancy surcharge, long-stay discount, and tax in integer cents", () => {
    const seed = createInitialStoreState();
    const rt = seed.roomTypes[0];
    const rp = seed.ratePlans[0];
    const pricing = calculatePricingLocal({
      roomType: rt,
      ratePlan: rp,
      checkIn: "2026-07-10",
      checkOut: "2026-07-14", // 4 nights in peak summer -> triggers long-stay discount
      roomsCount: 1,
      guestsCount: 3, // extra guest occupancy multiplier
    });
    expect(pricing.nights).toBe(4);
    expect(pricing.occupancySurchargeCents).toBeGreaterThan(0);
    expect(pricing.longStayDiscountCents).toBeGreaterThan(0);
    expect(Number.isInteger(pricing.totalCents)).toBe(true);
  });

  it("enforces timezone-safe cancellation fee cutoff boundary", () => {
    const seed = createInitialStoreState();
    const flexPlan = seed.ratePlans.find((p) => p.refundable)!;
    const freeRes = calculateCancellationFeeCents({
      totalCents: 100000,
      ratePlan: flexPlan,
      checkIn: "2026-10-15",
      now: new Date("2026-10-10T10:00:00Z"),
    });
    expect(freeRes.freeCancellationEligible).toBe(true);
    expect(freeRes.refundCents).toBe(100000);

    const lateRes = calculateCancellationFeeCents({
      totalCents: 100000,
      ratePlan: flexPlan,
      checkIn: "2026-10-15",
      now: new Date("2026-10-15T10:00:00Z"), // Only 5h before 15:00 check-in
    });
    expect(lateRes.freeCancellationEligible).toBe(false);
    expect(lateRes.cancellationFeeCents).toBe(25000);
    expect(lateRes.refundCents).toBe(75000);
  });

  it("enforces RBAC and booking ownership guards server-side", () => {
    const seed = createInitialStoreState();
    const traveler = seed.users.find((u) => u.role === "traveler")!;
    const manager = seed.users.find((u) => u.role === "property_manager")!;

    const tToken = verifyAccessToken(signAccessToken(traveler));
    const mToken = verifyAccessToken(signAccessToken(manager));

    expect(() => requireRole(tToken, ["property_manager", "admin"])).toThrow(ForbiddenError);
    expect(() => assertBookingAccess(tToken, "other_user_id")).toThrow(ForbiddenError);
    expect(assertBookingAccess(mToken, "other_user_id", manager.id).sub).toBe(manager.id);
  });
});
