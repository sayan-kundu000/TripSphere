import { NextRequest } from "next/server";
import { requireRole } from "@/server/auth";
import { getAdminTelemetry } from "@/server/booking-service";
import { extractActor, getRequestId, jsonError, jsonSuccess } from "@/server/http";

export async function GET(req: NextRequest) {
  const requestId = getRequestId(req);
  try {
    const actor = requireRole(extractActor(req), [
      "property_manager",
      "support_agent",
      "admin",
    ]);
    const telemetry = await getAdminTelemetry(actor);
    return jsonSuccess(telemetry, requestId);
  } catch (err) {
    return jsonError(err, requestId, req.nextUrl.pathname);
  }
}
