import { NextRequest } from "next/server";
import { z } from "zod";
import { requireRole } from "@/server/auth";
import { managerAdjustInventory } from "@/server/booking-service";
import { ValidationError } from "@/server/errors";
import { extractActor, getRequestId, jsonError, jsonSuccess, parseJsonBody } from "@/server/http";

const invSchema = z.object({
  roomTypeId: z.string().min(1),
  stayDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  blockedUnits: z.number().int().min(0).max(100),
});

export async function POST(req: NextRequest) {
  const requestId = getRequestId(req);
  try {
    const actor = requireRole(extractActor(req), ["property_manager", "admin"]);
    const body = await parseJsonBody(req);
    const parsed = invSchema.safeParse(body);
    if (!parsed.success) {
      throw new ValidationError("Invalid inventory update payload", parsed.error.issues);
    }
    const row = await managerAdjustInventory(actor, {
      ...parsed.data,
      requestId,
    });
    return jsonSuccess({ inventory: row }, requestId);
  } catch (err) {
    return jsonError(err, requestId, req.nextUrl.pathname);
  }
}
