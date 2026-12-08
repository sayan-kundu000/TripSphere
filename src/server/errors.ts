import crypto from "node:crypto";

export interface ApiMeta {
  requestId: string;
  timestamp: string;
  version: string;
  [key: string]: unknown;
}

export class AppError extends Error {
  public readonly statusCode: number;
  public readonly code: string;
  public readonly details?: unknown;

  constructor(statusCode: number, code: string, message: string, details?: unknown) {
    super(message);
    this.statusCode = statusCode;
    this.code = code;
    this.details = details;
  }
}

export class ValidationError extends AppError {
  constructor(message: string, details?: unknown) {
    super(400, "VALIDATION_ERROR", message, details);
  }
}

export class AuthError extends AppError {
  constructor(message = "Authentication required") {
    super(401, "UNAUTHORIZED", message);
  }
}

export class ForbiddenError extends AppError {
  constructor(message = "You do not have permission to perform this action") {
    super(403, "FORBIDDEN", message);
  }
}

export class NotFoundError extends AppError {
  constructor(message = "Requested resource was not found") {
    super(404, "NOT_FOUND", message);
  }
}

export class ConflictError extends AppError {
  constructor(message: string, details?: unknown) {
    super(409, "CONFLICT", message, details);
  }
}

export function makeRequestId(existing?: string | null): string {
  if (existing && existing.trim().length > 0 && existing.length <= 64) {
    return existing.trim();
  }
  return `req_${crypto.randomBytes(6).toString("hex")}`;
}

export function okPayload<T>(data: T, requestId: string, extraMeta?: Record<string, unknown>) {
  return {
    ok: true,
    data,
    error: null,
    meta: {
      requestId,
      timestamp: new Date().toISOString(),
      version: "v1",
      ...(extraMeta ?? {}),
    },
  };
}

export function errorPayload(err: unknown, requestId: string) {
  if (err instanceof AppError) {
    return {
      status: err.statusCode,
      body: {
        ok: false,
        data: null,
        error: {
          code: err.code,
          message: err.message,
          ...(err.details ? { details: err.details } : {}),
        },
        meta: {
          requestId,
          timestamp: new Date().toISOString(),
          version: "v1",
        },
      },
    };
  }

  return {
    status: 500,
    body: {
      ok: false,
      data: null,
      error: {
        code: "INTERNAL_ERROR",
        message: "An unexpected error occurred while processing the request.",
      },
      meta: {
        requestId,
        timestamp: new Date().toISOString(),
        version: "v1",
      },
    },
  };
}
