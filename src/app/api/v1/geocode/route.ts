import { NextRequest } from "next/server";
import { geocodeDestination } from "@/server/booking-service";
import { getRequestId, jsonSuccess } from "@/server/http";

export async function GET(req: NextRequest) {
  const requestId = getRequestId(req);
  const q = req.nextUrl.searchParams.get("q") || "";
  return jsonSuccess({ matches: geocodeDestination(q) }, requestId);
}
