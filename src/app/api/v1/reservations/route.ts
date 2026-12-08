import { NextRequest } from "next/server";
import { z } from "zod";
import { requireRole } from "@/server/auth";
import { confirmReservationAndPay, listReservationsForActor } from "@/server/booking-service";
import { ValidationError } from "@/server/errors";
import { extractActor, getRequestId, jsonError, jsonSuccess, parseJsonBody } from "@/server/http";

const reservationSchema = z.object({
  holdId: z.string().min(1),
  guest: z.object({
    firstName: z.string().min(1),
    lastName: z.string().min(1),
    email: z.string().email(),
    phone: z.string().min(5),
    specialRequests: z.string().optional(),
  }),
  paymentOutcome: z
    .enum(["success", "card_declined", "timeout", "insufficient_funds"])
    .optional(),
  idempotencyKey: z.string().min(4),
});

export async function GET(req: NextRequest) {
  const requestId = getRequestId(req);
  try {
    const actor = requireRole(extractActor(req), [
      "traveler",
      "property_manager",
      "support_agent",
      "admin",
    ]);
    const reservations = await listReservationsForActor(actor);
    return jsonSuccess({ reservations }, requestId);
  } catch (err) {
    return jsonError(err, requestId, req.nextUrl.pathname);
  }
}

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
    const parsed = reservationSchema.safeParse(body);
    if (!parsed.success) {
      throw new ValidationError("Invalid booking checkout payload", parsed.error.issues);
    }
    const result = await confirmReservationAndPay({
      actor,
      ...parsed.data,
      requestId,
    });
    return jsonSuccess(result, requestId, result.failed ? 402 : 201);
  } catch (err) {
    return jsonError(err, requestId, req.nextUrl.pathname);
  }
}
