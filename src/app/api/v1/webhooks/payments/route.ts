import { NextRequest } from "next/server";
import { handlePaymentWebhook } from "@/server/booking-service";
import { getRequestId, jsonError, jsonSuccess } from "@/server/http";

export async function POST(req: NextRequest) {
  const requestId = getRequestId(req);
  try {
    const rawBody = await req.text();
    const signatureHeader = req.headers.get("x-tripsphere-signature");
    const data = await handlePaymentWebhook({
      rawBody,
      signatureHeader,
      requestId,
    });
    return jsonSuccess(data, requestId);
  } catch (err) {
    return jsonError(err, requestId, req.nextUrl.pathname);
  }
}
