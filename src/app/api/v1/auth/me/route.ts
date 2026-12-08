import { NextRequest } from "next/server";
import { getUserProfile } from "@/server/booking-service";
import { extractActor, getRequestId, jsonError, jsonSuccess } from "@/server/http";

export async function GET(req: NextRequest) {
  const requestId = getRequestId(req);
  try {
    const actor = extractActor(req);
    if (!actor) {
      return jsonSuccess({ user: null }, requestId);
    }
    const user = await getUserProfile(actor.sub);
    return jsonSuccess({ user }, requestId);
  } catch {
    return jsonSuccess({ user: null }, requestId);
  }
}
