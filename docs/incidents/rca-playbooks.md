# TripSphere Incident Simulation RCA & Regression Playbooks (Assessment 15)

## Incident 1: Double-Booking Race Condition
- **Symptom**: Two travelers concurrently book the final room unit on overlapping dates (`2026-12-20` to `2026-12-22`), risking negative available capacity.
- **Root Cause (Prevented)**: Non-atomic read-then-write without row locking allows both requests to read `available = 1`.
- **Fix & Guardrail**: All hold creations run inside `withStoreTransaction` (and PostgreSQL `BEGIN ... SELECT FOR UPDATE ... COMMIT`) checking every night in `[checkIn, checkOut)` before incrementing `heldUnits`.
- **Regression Verification**: `tests/integration-concurrency.test.ts` (`Promise.all` race test) & live `/support` Incident Lab (`double_booking_race`).

## Incident 2: Stale / Expired Inventory Holds
- **Symptom**: A traveler abandons checkout after locking 2 suites; capacity remains invisible to new guests.
- **Root Cause (Prevented)**: Missing TTL expiry cleanup leaves `heldUnits` elevated permanently.
- **Fix & Guardrail**: `sweepExpiredHoldsInState` runs both proactively before every search/hold evaluation and periodically inside `backend/src/worker.ts`.

## Incident 3: Payment Failure Leaving Confirmed Booking
- **Symptom**: Sandbox card declines or times out, yet reservation records stay `confirmed` or rooms stay held.
- **Root Cause (Prevented)**: Updating reservation status before payment authorization completes.
- **Fix & Guardrail**: In `confirmReservationAndPay`, non-`success` payment outcomes atomically transition reservation status to `failed`, mark hold `released`, and decrement `heldUnits` in the exact same transaction.

## Incident 4: Duplicate Payment Webhook Replay & Invalid Signature
- **Symptom**: Payment gateway retries an identical `payment.captured` webhook event, risking duplicate processing.
- **Fix & Guardrail**: `handlePaymentWebhook` verifies `x-tripsphere-signature` via `crypto.timingSafeEqual` HMAC-SHA256 and checks `webhookEvents` by `eventId`, recording replays as `duplicate_ignored`.

## Incident 5: External Channel Stale Inventory Drift
- **Symptom**: Cached inventory counters diverge from confirmed bookings after manual overrides or outages.
- **Fix & Guardrail**: `reconcilePropertyInventory` recomputes ground-truth `reservedUnits` and `heldUnits` from authoritative `reservations` and active `inventoryHolds`, repairing drift idempotently.
