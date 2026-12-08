import { NextRequest } from "next/server";
import { requireRole } from "@/server/auth";
import { getNotificationsForActor } from "@/server/booking-service";
import { extractActor, getRequestId, jsonError, jsonSuccess } from "@/server/http";

export async function GET(req: NextRequest) {
  const requestId = getRequestId(req);
  try {
    const actor = requireRole(extractActor(req), [
      "traveler",
      "property_manager",
      "support_agent",
      "admin",
    ]);
    const notifications = await getNotificationsForActor(actor);
    return jsonSuccess({ notifications }, requestId);
  } catch (err) {
    return jsonError(err, requestId, req.nextUrl.pathname);
  }
}
