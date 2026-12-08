import { NextRequest } from "next/server";
import { z } from "zod";
import { requireRole } from "@/server/auth";
import { managerUpsertProperty } from "@/server/booking-service";
import { ValidationError } from "@/server/errors";
import { extractActor, getRequestId, jsonError, jsonSuccess, parseJsonBody } from "@/server/http";

const propertySchema = z.object({
  name: z.string().min(3),
  city: z.string().min(2),
  country: z.string().min(2),
  timezone: z.string().min(2).default("UTC"),
  address: z.string().min(3),
  latitude: z.number().min(-90).max(90).default(35.6895),
  longitude: z.number().min(-180).max(180).default(139.6917),
  starRating: z.number().int().min(1).max(5).default(4),
  description: z.string().min(10),
  amenities: z.array(z.string()).default(["High-Speed WiFi"]),
  roomTypeName: z.string().min(3),
  roomCode: z.string().min(2).max(12),
  maxGuests: z.number().int().min(1).max(10),
  totalUnits: z.number().int().min(1).max(100),
  basePriceCents: z.number().int().min(1000).max(500000),
});

export async function POST(req: NextRequest) {
  const requestId = getRequestId(req);
  try {
    const actor = requireRole(extractActor(req), ["property_manager", "admin"]);
    const body = await parseJsonBody(req);
    const parsed = propertySchema.safeParse(body);
    if (!parsed.success) {
      throw new ValidationError("Invalid property payload", parsed.error.issues);
    }
    const data = await managerUpsertProperty(actor, parsed.data, requestId);
    return jsonSuccess(data, requestId, 201);
  } catch (err) {
    return jsonError(err, requestId, req.nextUrl.pathname);
  }
}
