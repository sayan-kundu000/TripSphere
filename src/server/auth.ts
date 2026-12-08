import crypto from "node:crypto";
import jwt from "jsonwebtoken";
import bcrypt from "bcryptjs";
import { AuthError, ForbiddenError } from "./errors";
import type { UserRecord, UserRole } from "./types";

const ACCESS_SECRET =
  process.env.JWT_ACCESS_SECRET || "tripsphere-dev-access-secret-key-min-32-chars";
const REFRESH_SECRET =
  process.env.JWT_REFRESH_SECRET || "tripsphere-dev-refresh-secret-key-min-32-chars";

export const ACCESS_COOKIE_NAME = "ts_access_token";
export const REFRESH_COOKIE_NAME = "ts_refresh_token";

export interface AuthTokenPayload {
  sub: string;
  email: string;
  fullName: string;
  role: UserRole;
  type: "access" | "refresh";
  jti: string;
}

export function hashPassword(password: string): string {
  return bcrypt.hashSync(password, 10);
}

export function verifyPassword(password: string, hash: string): boolean {
  return bcrypt.compareSync(password, hash);
}

export function hashToken(token: string): string {
  return crypto.createHash("sha256").update(token).digest("hex");
}

export function signAccessToken(user: Pick<UserRecord, "id" | "email" | "fullName" | "role">): string {
  const payload: AuthTokenPayload = {
    sub: user.id,
    email: user.email,
    fullName: user.fullName,
    role: user.role,
    type: "access",
    jti: crypto.randomUUID(),
  };
  return jwt.sign(payload, ACCESS_SECRET, { expiresIn: "2h" });
}

export function signRefreshToken(user: Pick<UserRecord, "id" | "email" | "fullName" | "role">): {
  token: string;
  jti: string;
  expiresAt: string;
} {
  const jti = crypto.randomUUID();
  const payload: AuthTokenPayload = {
    sub: user.id,
    email: user.email,
    fullName: user.fullName,
    role: user.role,
    type: "refresh",
    jti,
  };
  const token = jwt.sign(payload, REFRESH_SECRET, { expiresIn: "7d" });
  const expiresAt = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString();
  return { token, jti, expiresAt };
}

export function verifyAccessToken(token: string): AuthTokenPayload {
  try {
    const decoded = jwt.verify(token, ACCESS_SECRET) as AuthTokenPayload;
    if (decoded.type !== "access") {
      throw new AuthError("Invalid access token type");
    }
    return decoded;
  } catch {
    throw new AuthError("Invalid or expired session token");
  }
}

export function verifyRefreshToken(token: string): AuthTokenPayload {
  try {
    const decoded = jwt.verify(token, REFRESH_SECRET) as AuthTokenPayload;
    if (decoded.type !== "refresh") {
      throw new AuthError("Invalid refresh token type");
    }
    return decoded;
  } catch {
    throw new AuthError("Invalid or expired refresh token");
  }
}

export function requireRole(actor: AuthTokenPayload | null, allowed: UserRole[]): AuthTokenPayload {
  if (!actor) throw new AuthError("Sign in required to access this resource");
  if (!allowed.includes(actor.role)) {
    throw new ForbiddenError(
      `Role '${actor.role}' is not permitted; requires one of: ${allowed.join(", ")}`
    );
  }
  return actor;
}

export function assertBookingAccess(
  actor: AuthTokenPayload | null,
  bookingOwnerId: string,
  propertyOwnerId?: string
): AuthTokenPayload {
  if (!actor) throw new AuthError("Authentication required to inspect booking details");
  if (actor.role === "admin" || actor.role === "support_agent") return actor;
  if (actor.role === "property_manager" && propertyOwnerId && actor.sub === propertyOwnerId) {
    return actor;
  }
  if (actor.sub === bookingOwnerId) return actor;
  throw new ForbiddenError("You are not authorized to access this booking record");
}
