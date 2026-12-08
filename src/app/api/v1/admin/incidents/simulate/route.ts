import { NextRequest } from "next/server";
import { z } from "zod";
import { requireRole } from "@/server/auth";
import { runIncidentSimulation } from "@/server/booking-service";
import { ValidationError } from "@/server/errors";
import { extractActor, getRequestId, jsonError, jsonSuccess, parseJsonBody } from "@/server/http";

const simSchema = z.object({
  scenario: z.enum([
    "double_booking_race",
    "expired_hold_leak",
    "payment_failure_orphan",
    "duplicate_webhook_replay",
    "stale_inventory_sync",
  ]),
});

export async function POST(req: NextRequest) {
  const requestId = getRequestId(req);
  try {
    const actor = requireRole(extractActor(req), [
      "property_manager",
      "support_agent",
      "admin",
    ]);
    const body = await parseJsonBody(req);
    const parsed = simSchema.safeParse(body);
    if (!parsed.success) {
      throw new ValidationError("Unknown incident simulation scenario");
    }
    const result = await runIncidentSimulation(actor, parsed.data.scenario, requestId);
    return jsonSuccess(result, requestId);
  } catch (err) {
    return jsonError(err, requestId, req.nextUrl.pathname);
  }
}
