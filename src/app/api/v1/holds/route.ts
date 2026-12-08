import { NextRequest } from "next/server";
import { z } from "zod";
import { requireRole } from "@/server/auth";
import { createInventoryHold } from "@/server/booking-service";
import { ValidationError } from "@/server/errors";
import { extractActor, getRequestId, jsonError, jsonSuccess, parseJsonBody } from "@/server/http";

const holdSchema = z.object({
  propertyId: z.string().min(1),
  roomTypeId: z.string().min(1),
  ratePlanId: z.string().min(1),
  checkIn: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  checkOut: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  roomsCount: z.number().int().min(1).max(10),
  guestsCount: z.number().int().min(1).max(20),
  idempotencyKey: z.string().min(4),
  ttlSeconds: z.number().int().min(5).max(3600).optional(),
});

export async function POST(req: NextRequest) {
  const requestId = getRequestId(req);
  try {
    const actor = requireRole(extractActor(req), [
      "traveler",
      "property_manager",
      "support_agent",
      "admin",
    ]);
    const body = await parseJsonBody(req);
    const parsed = holdSchema.safeParse(body);
    if (!parsed.success) {
      throw new ValidationError("Invalid inventory hold payload", parsed.error.issues);
    }
    const hold = await createInventoryHold({
      actor,
      ...parsed.data,
      requestId,
    });
    return jsonSuccess({ hold }, requestId, 201);
  } catch (err) {
    return jsonError(err, requestId, req.nextUrl.pathname);
  }
}
