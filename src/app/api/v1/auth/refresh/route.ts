import { NextRequest } from "next/server";
import { refreshSessionToken } from "@/server/booking-service";
import { AuthError } from "@/server/errors";
import {
  extractRefreshCookie,
  getRequestId,
  jsonError,
  jsonSuccess,
  setAuthCookies,
} from "@/server/http";

export async function POST(req: NextRequest) {
  const requestId = getRequestId(req);
  try {
    let bodyToken: string | null = null;
    try {
      const json = (await req.json()) as { refreshToken?: string };
      bodyToken = json?.refreshToken ?? null;
    } catch {
      // Cookie fallback
    }
    const token = bodyToken || extractRefreshCookie(req);
    if (!token) throw new AuthError("Refresh token missing");
    const result = await refreshSessionToken(token, requestId);
    const res = jsonSuccess(result, requestId);
    setAuthCookies(res, result.accessToken, result.refreshToken);
    return res;
  } catch (err) {
    return jsonError(err, requestId, req.nextUrl.pathname);
  }
}
