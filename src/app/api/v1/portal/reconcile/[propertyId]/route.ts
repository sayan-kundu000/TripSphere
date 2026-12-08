import { NextRequest } from "next/server";
import { requireRole } from "@/server/auth";
import { reconcilePropertyInventory } from "@/server/booking-service";
import { extractActor, getRequestId, jsonError, jsonSuccess } from "@/server/http";

export async function POST(
  req: NextRequest,
  context: { params: Promise<{ propertyId: string }> }
) {
  const requestId = getRequestId(req);
  try {
    const { propertyId } = await context.params;
    const actor = requireRole(extractActor(req), ["property_manager", "support_agent", "admin"]);
    const data = await reconcilePropertyInventory(actor, propertyId, requestId);
    return jsonSuccess(data, requestId);
  } catch (err) {
    return jsonError(err, requestId, req.nextUrl.pathname);
  }
}
