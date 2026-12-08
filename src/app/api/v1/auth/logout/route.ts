import { NextRequest } from "next/server";
import { revokeRefreshToken } from "@/server/booking-service";
import {
  clearAuthCookies,
  extractActor,
  extractRefreshCookie,
  getRequestId,
  jsonError,
  jsonSuccess,
} from "@/server/http";

export async function POST(req: NextRequest) {
  const requestId = getRequestId(req);
  try {
    let actorId: string | undefined;
    try {
      actorId = extractActor(req)?.sub;
    } catch {
      // Ignore invalid access token during logout
    }
    const refresh = extractRefreshCookie(req);
    const data = await revokeRefreshToken(refresh, actorId);
    const res = jsonSuccess(data, requestId);
    clearAuthCookies(res);
    return res;
  } catch (err) {
    return jsonError(err, requestId, req.nextUrl.pathname);
  }
}
