import { NextRequest } from "next/server";
import { z } from "zod";
import { registerUser } from "@/server/booking-service";
import { ValidationError } from "@/server/errors";
import { getRequestId, jsonError, jsonSuccess, parseJsonBody, setAuthCookies } from "@/server/http";

const registerSchema = z.object({
  email: z.string().email(),
  password: z.string().min(8),
  fullName: z.string().min(2),
  phone: z.string().optional(),
  role: z.enum(["traveler", "property_manager"]).optional(),
});

export async function POST(req: NextRequest) {
  const requestId = getRequestId(req);
  try {
    const body = await parseJsonBody(req);
    const parsed = registerSchema.safeParse(body);
    if (!parsed.success) {
      throw new ValidationError("Invalid registration payload", parsed.error.issues);
    }
    const result = await registerUser({ ...parsed.data, requestId });
    const res = jsonSuccess(result, requestId, 201);
    setAuthCookies(res, result.accessToken, result.refreshToken);
    return res;
  } catch (err) {
    return jsonError(err, requestId, req.nextUrl.pathname);
  }
}
