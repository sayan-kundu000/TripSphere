import { NextRequest } from "next/server";
import { getRequestId, jsonError, jsonSuccess } from "@/server/http";
import { getStorageMode, readStore } from "@/server/store";

export async function GET(req: NextRequest) {
  const requestId = getRequestId(req);
  try {
    const info = await readStore((state) => ({
      status: "healthy",
      service: "tripsphere-web-api",
      storageMode: getStorageMode(),
      pythonServiceConfigured: Boolean(process.env.PYTHON_SERVICE_URL),
      counts: {
        properties: state.properties.length,
        roomTypes: state.roomTypes.length,
        reservations: state.reservations.length,
      },
      metrics: state.metrics,
    }));
    return jsonSuccess(info, requestId);
  } catch (err) {
    return jsonError(err, requestId, req.nextUrl.pathname);
  }
}
