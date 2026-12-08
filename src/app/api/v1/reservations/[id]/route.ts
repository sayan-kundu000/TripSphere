import { NextRequest } from "next/server";
import { requireRole } from "@/server/auth";
import { getReservationById } from "@/server/booking-service";
import { extractActor, getRequestId, jsonError, jsonSuccess } from "@/server/http";

export async function GET(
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
    const data = await getReservationById(actor, id);
    return jsonSuccess(data, requestId);
  } catch (err) {
    return jsonError(err, requestId, req.nextUrl.pathname);
  }
}
