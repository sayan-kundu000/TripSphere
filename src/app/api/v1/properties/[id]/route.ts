import { NextRequest } from "next/server";
import { getPropertyDetails } from "@/server/booking-service";
import { getRequestId, jsonError, jsonSuccess } from "@/server/http";

export async function GET(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const requestId = getRequestId(req);
  try {
    const { id } = await context.params;
    const sp = req.nextUrl.searchParams;
    const data = await getPropertyDetails(
      id,
      sp.get("checkIn") || undefined,
      sp.get("checkOut") || undefined,
      sp.get("rooms") ? Number(sp.get("rooms")) : 1,
      sp.get("guests") ? Number(sp.get("guests")) : 2
    );
    return jsonSuccess(data, requestId);
  } catch (err) {
    return jsonError(err, requestId, req.nextUrl.pathname);
  }
}
