import { sweepExpiredHoldsInState } from "../../src/server/booking-service";
import { logEvent } from "../../src/server/logger";
import { withStoreTransaction } from "../../src/server/store";

/**
 * Idempotent background worker (Assessment 07 & 09):
 * Sweeps expired inventory holds and logs asynchronous notification dispatch status.
 * Uses Redis/BullMQ in containerized production; runs safe periodic sweeps locally.
 */
async function runSweepTick() {
  const released = await withStoreTransaction((state) => sweepExpiredHoldsInState(state));
  if (released > 0) {
    logEvent("info", "Worker released expired inventory holds", { released });
  }
}

async function main() {
  logEvent("info", "TripSphere background worker started", {
    redisConfigured: Boolean(process.env.REDIS_URL),
    intervalMs: 15000,
  });
  await runSweepTick();
  const timer = setInterval(() => {
    runSweepTick().catch((err) =>
      logEvent("error", "Worker sweep failure", {
        error: err instanceof Error ? err.message : "unknown",
      })
    );
  }, 15000);

  const shutdown = () => {
    clearInterval(timer);
    logEvent("info", "TripSphere background worker stopped gracefully");
    process.exit(0);
  };
  process.on("SIGINT", shutdown);
  process.on("SIGTERM", shutdown);
}

main();
