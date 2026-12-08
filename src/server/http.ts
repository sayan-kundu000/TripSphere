import { NextRequest, NextResponse } from "next/server";
import {
  ACCESS_COOKIE_NAME,
  AuthTokenPayload,
  REFRESH_COOKIE_NAME,
  verifyAccessToken,
} from "./auth";
import { errorPayload, makeRequestId, okPayload, ValidationError } from "./errors";
import { logEvent } from "./logger";

export function getRequestId(req: NextRequest): string {
  return makeRequestId(req.headers.get("x-request-id"));
}

export function extractActor(req: NextRequest): AuthTokenPayload | null {
  const authHeader = req.headers.get("authorization");
  if (authHeader && authHeader.toLowerCase().startsWith("bearer ")) {
    const token = authHeader.slice(7).trim();
    if (token) return verifyAccessToken(token);
  }
  const cookieToken = req.cookies.get(ACCESS_COOKIE_NAME)?.value;
  if (cookieToken) {
    return verifyAccessToken(cookieToken);
  }
  return null;
}

export function extractRefreshCookie(req: NextRequest): string | null {
  return req.cookies.get(REFRESH_COOKIE_NAME)?.value ?? null;
}

export async function parseJsonBody<T>(req: NextRequest): Promise<T> {
  try {
    return (await req.json()) as T;
  } catch {
    throw new ValidationError("Request body must be valid JSON");
  }
}

export function jsonSuccess<T>(
  data: T,
  requestId: string,
  status = 200,
  extraMeta?: Record<string, unknown>
) {
  const res = NextResponse.json(okPayload(data, requestId, extraMeta), { status });
  res.headers.set("x-request-id", requestId);
  return res;
}

export function jsonError(err: unknown, requestId: string, path: string) {
  const formatted = errorPayload(err, requestId);
  if (formatted.status >= 500) {
    logEvent("error", "Unhandled API error", {
      requestId,
      path,
      error: err instanceof Error ? err.message : "unknown",
    });
  }
  const res = NextResponse.json(formatted.body, { status: formatted.status });
  res.headers.set("x-request-id", requestId);
  return res;
}

export function setAuthCookies(
  res: NextResponse,
  accessToken: string,
  refreshToken: string
) {
  const isProd = process.env.NODE_ENV === "production";
  res.cookies.set(ACCESS_COOKIE_NAME, accessToken, {
    httpOnly: true,
    sameSite: "lax",
    secure: isProd,
    path: "/",
    maxAge: 60 * 60 * 2,
  });
  res.cookies.set(REFRESH_COOKIE_NAME, refreshToken, {
    httpOnly: true,
    sameSite: "lax",
    secure: isProd,
    path: "/",
    maxAge: 60 * 60 * 24 * 7,
  });
}

export function clearAuthCookies(res: NextResponse) {
  res.cookies.delete(ACCESS_COOKIE_NAME);
  res.cookies.delete(REFRESH_COOKIE_NAME);
}
