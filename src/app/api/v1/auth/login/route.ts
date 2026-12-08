import { NextRequest } from "next/server";
import { z } from "zod";
import { loginUser } from "@/server/booking-service";
import { ValidationError } from "@/server/errors";
import { getRequestId, jsonError, jsonSuccess, parseJsonBody, setAuthCookies } from "@/server/http";

const loginSchema = z.object({
  email: z.string().email(),
  password: z.string().min(1),
});

export async function POST(req: NextRequest) {
  const requestId = getRequestId(req);
  try {
    const body = await parseJsonBody(req);
    const parsed = loginSchema.safeParse(body);
    if (!parsed.success) {
      throw new ValidationError("Please provide a valid email and password");
    }
    const result = await loginUser({ ...parsed.data, requestId });
    const res = jsonSuccess(result, requestId);
    setAuthCookies(res, result.accessToken, result.refreshToken);
    return res;
  } catch (err) {
    return jsonError(err, requestId, req.nextUrl.pathname);
  }
}
