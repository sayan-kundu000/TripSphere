import request from "supertest";
import { beforeEach, describe, expect, it } from "vitest";
import { createExpressApp } from "../backend/src/server";
import { signWebhookPayload, sweepExpiredHoldsInState } from "../src/server/booking-service";
import { resetStoreForTests, withStoreTransaction } from "../src/server/store";

const app = createExpressApp();

async function loginAs(email: string): Promise<{ accessToken: string; refreshToken: string }> {
  const res = await request(app)
    .post("/api/v1/auth/login")
    .send({ email, password: "TripSphere#2026" });
  expect(res.status).toBe(200);
  return {
    accessToken: res.body.data.accessToken,
    refreshToken: res.body.data.refreshToken,
  };
}

describe("TripSphere API Integration, Concurrency & Failure-Path Tests", () => {
  beforeEach(() => {
    resetStoreForTests();
  });

  it("blocks concurrent double-booking for the last remaining room on overlapping dates", async () => {
    const t1 = await loginAs("maya.lin@tripsphere.demo");
    const t2 = await loginAs("liam.chen@tripsphere.demo");

    const checkIn = new Date(Date.now() + 20 * 86400_000).toISOString().slice(0, 10);
    const checkOut = new Date(Date.now() + 22 * 86400_000).toISOString().slice(0, 10);

    // rt_tokyo_suite has totalUnits=2; ask for 2 units concurrently from two travelers
    const [res1, res2] = await Promise.all([
      request(app)
        .post("/api/v1/holds")
        .set("Authorization", `Bearer ${t1.accessToken}`)
        .send({
          propertyId: "prop_tokyo_1",
          roomTypeId: "rt_tokyo_suite",
          ratePlanId: "rp_rt_tokyo_suite_flex",
          checkIn,
          checkOut,
          roomsCount: 2,
          guestsCount: 2,
          idempotencyKey: "race_hold_1",
        }),
      request(app)
        .post("/api/v1/holds")
        .set("Authorization", `Bearer ${t2.accessToken}`)
        .send({
          propertyId: "prop_tokyo_1",
          roomTypeId: "rt_tokyo_suite",
          ratePlanId: "rp_rt_tokyo_suite_flex",
          checkIn,
          checkOut,
          roomsCount: 2,
          guestsCount: 2,
          idempotencyKey: "race_hold_2",
        }),
    ]);

    const statuses = [res1.status, res2.status].sort();
    expect(statuses).toEqual([201, 409]);
  });

  it("releases inventory cleanly when a hold expires or when payment fails", async () => {
    const { accessToken } = await loginAs("maya.lin@tripsphere.demo");
    const checkIn = new Date(Date.now() + 14 * 86400_000).toISOString().slice(0, 10);
    const checkOut = new Date(Date.now() + 16 * 86400_000).toISOString().slice(0, 10);

    const holdRes = await request(app)
      .post("/api/v1/holds")
      .set("Authorization", `Bearer ${accessToken}`)
      .send({
        propertyId: "prop_paris_1",
        roomTypeId: "rt_paris_atelier",
        ratePlanId: "rp_rt_paris_atelier_flex",
        checkIn,
        checkOut,
        roomsCount: 5,
        guestsCount: 2,
        idempotencyKey: "fail_pay_hold_1",
      });
    expect(holdRes.status).toBe(201);
    const holdId = holdRes.body.data.hold.id;

    // Trigger card_declined -> reservation MUST NOT confirm, and all 5 rooms must free!
    const payFail = await request(app)
      .post("/api/v1/reservations")
      .set("Authorization", `Bearer ${accessToken}`)
      .send({
        holdId,
        guest: {
          firstName: "Maya",
          lastName: "Lin",
          email: "maya.lin@tripsphere.demo",
          phone: "+1-555-0101",
        },
        paymentOutcome: "card_declined",
        idempotencyKey: "fail_pay_res_1",
      });
    expect(payFail.status).toBe(402);
    expect(payFail.body.data.reservation.status).toBe("failed");

    // Verify all 5 rooms are immediately available again
    const propAfter = await request(app).get(
      `/api/v1/properties/prop_paris_1?checkIn=${checkIn}&checkOut=${checkOut}`
    );
    const atelier = propAfter.body.data.roomOptions.find(
      (o: { roomType: { id: string } }) => o.roomType.id === "rt_paris_atelier"
    );
    expect(atelier.availableUnits).toBe(5);

    // Also test expired hold sweeping
    await withStoreTransaction((state) => {
      state.inventoryHolds.push({
        id: "hold_exp_test",
        propertyId: "prop_paris_1",
        roomTypeId: "rt_paris_atelier",
        ratePlanId: "rp_rt_paris_atelier_flex",
        userId: "usr_traveler_1",
        checkIn,
        checkOut,
        roomsCount: 1,
        guestsCount: 1,
        status: "active",
        expiresAt: new Date(Date.now() - 1000).toISOString(),
        idempotencyKey: "exp_test_key",
        quotedTotalCents: 40000,
        currency: "USD",
        pricingBreakdown: holdRes.body.data.hold.pricingBreakdown,
        createdAt: new Date().toISOString(),
      });
      const row = state.roomInventory.find(
        (r) => r.roomTypeId === "rt_paris_atelier" && r.stayDate === checkIn
      )!;
      row.heldUnits += 1;
      const swept = sweepExpiredHoldsInState(state);
      expect(swept).toBeGreaterThanOrEqual(1);
      expect(row.heldUnits).toBe(0);
    });
  });

  it("verifies HMAC webhooks, deduplicates replays, and enforces JWT refresh revocation", async () => {
    const payload = JSON.stringify({
      eventId: "evt_unique_991",
      eventType: "payment.captured",
      amountCents: 50000,
    });
    const validSig = signWebhookPayload(payload);

    const badSigRes = await request(app)
      .post("/api/v1/webhooks/payments")
      .set("Content-Type", "application/json")
      .set("x-tripsphere-signature", "0000invalid")
      .send(payload);
    expect(badSigRes.status).toBe(403);

    const first = await request(app)
      .post("/api/v1/webhooks/payments")
      .set("Content-Type", "application/json")
      .set("x-tripsphere-signature", validSig)
      .send(payload);
    expect(first.status).toBe(200);
    expect(first.body.data.status).toBe("processed");

    const replay = await request(app)
      .post("/api/v1/webhooks/payments")
      .set("Content-Type", "application/json")
      .set("x-tripsphere-signature", validSig)
      .send(payload);
    expect(replay.status).toBe(200);
    expect(replay.body.data.status).toBe("duplicate_ignored");

    // Refresh token rotation & revocation check
    const { accessToken, refreshToken } = await loginAs("maya.lin@tripsphere.demo");
    await request(app)
      .post("/api/v1/auth/logout")
      .set("Authorization", `Bearer ${accessToken}`)
      .send({ refreshToken });
    const afterRevoke = await request(app)
      .post("/api/v1/auth/refresh")
      .send({ refreshToken });
    expect(afterRevoke.status).toBe(401);
  });

  it("completes full happy-path booking, cancellation refund, and incident simulation suite", async () => {
    const { accessToken } = await loginAs("maya.lin@tripsphere.demo");
    const checkIn = new Date(Date.now() + 10 * 86400_000).toISOString().slice(0, 10);
    const checkOut = new Date(Date.now() + 12 * 86400_000).toISOString().slice(0, 10);

    const hold = await request(app)
      .post("/api/v1/holds")
      .set("Authorization", `Bearer ${accessToken}`)
      .send({
        propertyId: "prop_lisbon_1",
        roomTypeId: "rt_lisbon_terrace",
        ratePlanId: "rp_rt_lisbon_terrace_flex",
        checkIn,
        checkOut,
        roomsCount: 1,
        guestsCount: 2,
        idempotencyKey: "happy_hold_1",
      });
    expect(hold.status).toBe(201);

    const res = await request(app)
      .post("/api/v1/reservations")
      .set("Authorization", `Bearer ${accessToken}`)
      .send({
        holdId: hold.body.data.hold.id,
        guest: {
          firstName: "Maya",
          lastName: "Lin",
          email: "maya.lin@tripsphere.demo",
          phone: "+1-555-0101",
        },
        paymentOutcome: "success",
        idempotencyKey: "happy_res_1",
      });
    expect(res.status).toBe(201);
    expect(res.body.data.reservation.status).toBe("confirmed");

    const cancel = await request(app)
      .post(`/api/v1/reservations/${res.body.data.reservation.id}/cancel`)
      .set("Authorization", `Bearer ${accessToken}`)
      .send({ reason: "Plans changed" });
    expect(cancel.status).toBe(200);
    expect(cancel.body.data.reservation.status).toBe("refunded");
    expect(cancel.body.data.refund.amountCents).toBe(res.body.data.reservation.totalCents);

    // Admin incident simulation proof
    const admin = await loginAs("aria.patel@tripsphere.demo");
    const sim = await request(app)
      .post("/api/v1/admin/incidents/simulate")
      .set("Authorization", `Bearer ${admin.accessToken}`)
      .send({ scenario: "stale_inventory_sync" });
    expect(sim.status).toBe(200);
    expect(sim.body.data.passed).toBe(true);
  });
});
