import { NextRequest } from "next/server";
import { searchProperties } from "@/server/booking-service";
import { getRequestId, jsonError, jsonSuccess } from "@/server/http";

export async function GET(req: NextRequest) {
  const requestId = getRequestId(req);
  try {
    const sp = req.nextUrl.searchParams;
    const data = await searchProperties({
      destination: sp.get("destination") || undefined,
      checkIn: sp.get("checkIn") || undefined,
      checkOut: sp.get("checkOut") || undefined,
      guests: sp.get("guests") ? Number(sp.get("guests")) : undefined,
      rooms: sp.get("rooms") ? Number(sp.get("rooms")) : undefined,
      minRating: sp.get("minRating") ? Number(sp.get("minRating")) : undefined,
      maxPriceCents: sp.get("maxPriceCents") ? Number(sp.get("maxPriceCents")) : undefined,
      amenity: sp.get("amenity") || undefined,
      sortBy:
        (sp.get("sortBy") as "recommended" | "price_asc" | "price_desc" | "rating") ||
        "recommended",
      page: sp.get("page") ? Number(sp.get("page")) : 1,
      pageSize: sp.get("pageSize") ? Number(sp.get("pageSize")) : 10,
    });
    return jsonSuccess(data, requestId);
  } catch (err) {
    return jsonError(err, requestId, req.nextUrl.pathname);
  }
}
