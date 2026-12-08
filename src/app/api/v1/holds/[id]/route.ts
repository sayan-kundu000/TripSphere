import { NextRequest } from "next/server";
import { requireRole } from "@/server/auth";
import { getHoldDetails, releaseHold } from "@/server/booking-service";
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
    const data = await getHoldDetails(actor, id);
    return jsonSuccess(data, requestId);
  } catch (err) {
    return jsonError(err, requestId, req.nextUrl.pathname);
  }
}

export async function DELETE(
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
    const data = await releaseHold(actor, id, requestId);
    return jsonSuccess(data, requestId);
  } catch (err) {
    return jsonError(err, requestId, req.nextUrl.pathname);
  }
}
