import { NextRequest } from "next/server";
import { requireRole } from "@/server/auth";
import { cancelReservationAndRefund } from "@/server/booking-service";
import { extractActor, getRequestId, jsonError, jsonSuccess } from "@/server/http";

export async function POST(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const requestId = getRequestId(req);
  try {
    const { id } = await context.params;
    const actor = requireRole(extractActor(req), [
      "traveler",
      "property_manager",
      "support_agent",
      "admin",
    ]);
    let reason = "Traveler requested cancellation";
    try {
      const json = (await req.json()) as { reason?: string };
      if (json?.reason) reason = json.reason;
    } catch {
      // Optional body
    }
    const data = await cancelReservationAndRefund({
      actor,
      reservationId: id,
      reason,
      requestId,
    });
    return jsonSuccess(data, requestId);
  } catch (err) {
    return jsonError(err, requestId, req.nextUrl.pathname);
  }
}
