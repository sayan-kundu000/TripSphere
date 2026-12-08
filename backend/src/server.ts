import cors from "cors";
import express, { Request, Response, NextFunction } from "express";
import helmet from "helmet";
import { z } from "zod";
import { AuthTokenPayload, requireRole, verifyAccessToken } from "../../src/server/auth";
import {
  cancelReservationAndRefund,
  confirmReservationAndPay,
  createInventoryHold,
  geocodeDestination,
  getAdminTelemetry,
  getHoldDetails,
  getNotificationsForActor,
  getPropertyDetails,
  getReservationById,
  handlePaymentWebhook,
  listReservationsForActor,
  loginUser,
  managerAdjustInventory,
  managerUpsertProperty,
  reconcilePropertyInventory,
  refreshSessionToken,
  registerUser,
  releaseHold,
  revokeRefreshToken,
  runIncidentSimulation,
  searchProperties,
} from "../../src/server/booking-service";
import { errorPayload, makeRequestId, okPayload, ValidationError } from "../../src/server/errors";
import { logEvent } from "../../src/server/logger";
import { getStorageMode, readStore } from "../../src/server/store";

export function createExpressApp() {
  const app = express();
  app.use(helmet());
  app.use(cors({ origin: true, credentials: true }));
  app.use(
    express.json({
      verify: (req, _res, buf) => {
        (req as Request & { rawBody?: string }).rawBody = buf.toString("utf8");
      },
    })
  );

  app.use((req, res, next) => {
    const requestId = makeRequestId(req.header("x-request-id"));
    (req as Request & { requestId: string }).requestId = requestId;
    res.setHeader("x-request-id", requestId);
    next();
  });

  function getActor(req: Request): AuthTokenPayload | null {
    const auth = req.header("authorization");
    if (auth && auth.toLowerCase().startsWith("bearer ")) {
      return verifyAccessToken(auth.slice(7).trim());
    }
    return null;
  }

  function reqId(req: Request): string {
    return (req as Request & { requestId?: string }).requestId ?? makeRequestId();
  }

  app.get("/health", (_req, res) => {
    res.json({ ok: true, service: "tripsphere-express-api", status: "healthy" });
  });

  app.get("/ready", async (req, res) => {
    const counts = await readStore((s) => ({
      properties: s.properties.length,
      storage: getStorageMode(),
    }));
    res.json(okPayload({ ready: true, ...counts }, reqId(req)));
  });

  app.get("/metrics", async (req, res) => {
    const metrics = await readStore((s) => s.metrics);
    res.json(okPayload(metrics, reqId(req)));
  });

  app.post("/api/v1/auth/register", async (req, res, next) => {
    try {
      const parsed = z
        .object({
          email: z.string().email(),
          password: z.string().min(8),
          fullName: z.string().min(2),
          phone: z.string().optional(),
          role: z.enum(["traveler", "property_manager"]).optional(),
        })
        .safeParse(req.body);
      if (!parsed.success) throw new ValidationError("Invalid registration payload", parsed.error.issues);
      const data = await registerUser({ ...parsed.data, requestId: reqId(req) });
      res.status(201).json(okPayload(data, reqId(req)));
    } catch (e) {
      next(e);
    }
  });

  app.post("/api/v1/auth/login", async (req, res, next) => {
    try {
      const parsed = z.object({ email: z.string().email(), password: z.string().min(1) }).safeParse(req.body);
      if (!parsed.success) throw new ValidationError("Invalid login credentials");
      const data = await loginUser({ ...parsed.data, requestId: reqId(req) });
      res.json(okPayload(data, reqId(req)));
    } catch (e) {
      next(e);
    }
  });

  app.post("/api/v1/auth/refresh", async (req, res, next) => {
    try {
      const token = String(req.body?.refreshToken || "");
      const data = await refreshSessionToken(token, reqId(req));
      res.json(okPayload(data, reqId(req)));
    } catch (e) {
      next(e);
    }
  });

  app.post("/api/v1/auth/logout", async (req, res, next) => {
    try {
      const actor = getActor(req);
      const data = await revokeRefreshToken(req.body?.refreshToken ?? null, actor?.sub);
      res.json(okPayload(data, reqId(req)));
    } catch (e) {
      next(e);
    }
  });

  app.get("/api/v1/properties", async (req, res, next) => {
    try {
      const data = await searchProperties({
        destination: req.query.destination ? String(req.query.destination) : undefined,
        checkIn: req.query.checkIn ? String(req.query.checkIn) : undefined,
        checkOut: req.query.checkOut ? String(req.query.checkOut) : undefined,
        guests: req.query.guests ? Number(req.query.guests) : undefined,
        rooms: req.query.rooms ? Number(req.query.rooms) : undefined,
        minRating: req.query.minRating ? Number(req.query.minRating) : undefined,
        maxPriceCents: req.query.maxPriceCents ? Number(req.query.maxPriceCents) : undefined,
        amenity: req.query.amenity ? String(req.query.amenity) : undefined,
        sortBy: (req.query.sortBy as "recommended" | "price_asc" | "price_desc" | "rating") || "recommended",
        page: req.query.page ? Number(req.query.page) : 1,
        pageSize: req.query.pageSize ? Number(req.query.pageSize) : 10,
      });
      res.json(okPayload(data, reqId(req)));
    } catch (e) {
      next(e);
    }
  });

  app.get("/api/v1/properties/:id", async (req, res, next) => {
    try {
      const data = await getPropertyDetails(
        req.params.id,
        req.query.checkIn ? String(req.query.checkIn) : undefined,
        req.query.checkOut ? String(req.query.checkOut) : undefined,
        req.query.rooms ? Number(req.query.rooms) : 1,
        req.query.guests ? Number(req.query.guests) : 2
      );
      res.json(okPayload(data, reqId(req)));
    } catch (e) {
      next(e);
    }
  });

  app.get("/api/v1/geocode", (req, res) => {
    const q = req.query.q ? String(req.query.q) : "";
    res.json(okPayload({ matches: geocodeDestination(q) }, reqId(req)));
  });

  app.post("/api/v1/holds", async (req, res, next) => {
    try {
      const actor = requireRole(getActor(req), ["traveler", "property_manager", "support_agent", "admin"]);
      const parsed = z
        .object({
          propertyId: z.string().min(1),
          roomTypeId: z.string().min(1),
          ratePlanId: z.string().min(1),
          checkIn: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
          checkOut: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
          roomsCount: z.number().int().min(1).max(10),
          guestsCount: z.number().int().min(1).max(20),
          idempotencyKey: z.string().min(4),
          ttlSeconds: z.number().int().min(5).max(3600).optional(),
        })
        .safeParse(req.body);
      if (!parsed.success) throw new ValidationError("Invalid hold payload", parsed.error.issues);
      const hold = await createInventoryHold({
        actor,
        ...parsed.data,
        requestId: reqId(req),
      });
      res.status(201).json(okPayload({ hold }, reqId(req)));
    } catch (e) {
      next(e);
    }
  });

  app.get("/api/v1/holds/:id", async (req, res, next) => {
    try {
      const actor = requireRole(getActor(req), ["traveler", "property_manager", "support_agent", "admin"]);
      const data = await getHoldDetails(actor, req.params.id);
      res.json(okPayload(data, reqId(req)));
    } catch (e) {
      next(e);
    }
  });

  app.delete("/api/v1/holds/:id", async (req, res, next) => {
    try {
      const actor = requireRole(getActor(req), ["traveler", "property_manager", "support_agent", "admin"]);
      const data = await releaseHold(actor, req.params.id, reqId(req));
      res.json(okPayload(data, reqId(req)));
    } catch (e) {
      next(e);
    }
  });

  app.post("/api/v1/reservations", async (req, res, next) => {
    try {
      const actor = requireRole(getActor(req), ["traveler", "property_manager", "support_agent", "admin"]);
      const parsed = z
        .object({
          holdId: z.string().min(1),
          guest: z.object({
            firstName: z.string().min(1),
            lastName: z.string().min(1),
            email: z.string().email(),
            phone: z.string().min(5),
            specialRequests: z.string().optional(),
          }),
          paymentOutcome: z
            .enum(["success", "card_declined", "timeout", "insufficient_funds"])
            .optional(),
          idempotencyKey: z.string().min(4),
        })
        .safeParse(req.body);
      if (!parsed.success) throw new ValidationError("Invalid reservation payload", parsed.error.issues);
      const result = await confirmReservationAndPay({
        actor,
        ...parsed.data,
        requestId: reqId(req),
      });
      res.status(result.failed ? 402 : 201).json(okPayload(result, reqId(req)));
    } catch (e) {
      next(e);
    }
  });

  app.get("/api/v1/reservations", async (req, res, next) => {
    try {
      const actor = requireRole(getActor(req), ["traveler", "property_manager", "support_agent", "admin"]);
      const data = await listReservationsForActor(actor);
      res.json(okPayload({ reservations: data }, reqId(req)));
    } catch (e) {
      next(e);
    }
  });

  app.get("/api/v1/reservations/:id", async (req, res, next) => {
    try {
      const actor = requireRole(getActor(req), ["traveler", "property_manager", "support_agent", "admin"]);
      const data = await getReservationById(actor, req.params.id);
      res.json(okPayload(data, reqId(req)));
    } catch (e) {
      next(e);
    }
  });

  app.post("/api/v1/reservations/:id/cancel", async (req, res, next) => {
    try {
      const actor = requireRole(getActor(req), ["traveler", "property_manager", "support_agent", "admin"]);
      const reason = String(req.body?.reason || "Traveler requested cancellation");
      const data = await cancelReservationAndRefund({
        actor,
        reservationId: req.params.id,
        reason,
        requestId: reqId(req),
      });
      res.json(okPayload(data, reqId(req)));
    } catch (e) {
      next(e);
    }
  });

  app.post("/api/v1/webhooks/payments", async (req, res, next) => {
    try {
      const rawBody = (req as Request & { rawBody?: string }).rawBody ?? JSON.stringify(req.body);
      const sig = req.header("x-tripsphere-signature") ?? null;
      const data = await handlePaymentWebhook({ rawBody, signatureHeader: sig, requestId: reqId(req) });
      res.json(okPayload(data, reqId(req)));
    } catch (e) {
      next(e);
    }
  });

  app.post("/api/v1/portal/properties", async (req, res, next) => {
    try {
      const actor = requireRole(getActor(req), ["property_manager", "admin"]);
      const data = await managerUpsertProperty(actor, req.body, reqId(req));
      res.status(201).json(okPayload(data, reqId(req)));
    } catch (e) {
      next(e);
    }
  });

  app.post("/api/v1/portal/inventory", async (req, res, next) => {
    try {
      const actor = requireRole(getActor(req), ["property_manager", "admin"]);
      const data = await managerAdjustInventory(actor, { ...req.body, requestId: reqId(req) });
      res.json(okPayload({ inventory: data }, reqId(req)));
    } catch (e) {
      next(e);
    }
  });

  app.post("/api/v1/portal/reconcile/:propertyId", async (req, res, next) => {
    try {
      const actor = requireRole(getActor(req), ["property_manager", "support_agent", "admin"]);
      const data = await reconcilePropertyInventory(actor, req.params.propertyId, reqId(req));
      res.json(okPayload(data, reqId(req)));
    } catch (e) {
      next(e);
    }
  });

  app.get("/api/v1/notifications", async (req, res, next) => {
    try {
      const actor = requireRole(getActor(req), ["traveler", "property_manager", "support_agent", "admin"]);
      const data = await getNotificationsForActor(actor);
      res.json(okPayload({ notifications: data }, reqId(req)));
    } catch (e) {
      next(e);
    }
  });

  app.get("/api/v1/admin/telemetry", async (req, res, next) => {
    try {
      const actor = requireRole(getActor(req), ["property_manager", "support_agent", "admin"]);
      const data = await getAdminTelemetry(actor);
      res.json(okPayload(data, reqId(req)));
    } catch (e) {
      next(e);
    }
  });

  app.post("/api/v1/admin/incidents/simulate", async (req, res, next) => {
    try {
      const actor = requireRole(getActor(req), ["property_manager", "support_agent", "admin"]);
      const scenario = req.body?.scenario;
      const data = await runIncidentSimulation(actor, scenario, reqId(req));
      res.json(okPayload(data, reqId(req)));
    } catch (e) {
      next(e);
    }
  });

  app.use((err: unknown, req: Request, res: Response, _next: NextFunction) => {
    const requestId = reqId(req);
    const formatted = errorPayload(err, requestId);
    if (formatted.status >= 500) {
      logEvent("error", "Express API error", {
        requestId,
        path: req.path,
        message: err instanceof Error ? err.message : "unknown",
      });
    }
    res.status(formatted.status).json(formatted.body);
  });

  return app;
}

if (require.main === module) {
  const port = Number(process.env.PORT || 4000);
  const app = createExpressApp();
  const server = app.listen(port, () => {
    logEvent("info", `TripSphere Express API listening on port ${port}`);
  });
  const shutdown = () => {
    logEvent("info", "Gracefully shutting down Express API server");
    server.close(() => process.exit(0));
  };
  process.on("SIGINT", shutdown);
  process.on("SIGTERM", shutdown);
}
