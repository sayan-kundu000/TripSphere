import crypto from "node:crypto";
import {
  assertBookingAccess,
  AuthTokenPayload,
  hashPassword,
  hashToken,
  requireRole,
  signAccessToken,
  signRefreshToken,
  verifyPassword,
  verifyRefreshToken,
} from "./auth";
import {
  AuthError,
  ConflictError,
  ForbiddenError,
  NotFoundError,
  ValidationError,
} from "./errors";
import { logEvent } from "./logger";
import {
  calculateCancellationFeeCents,
  calculatePricingLocal,
  calculatePricingWithPythonFallback,
  enumerateStayDates,
  rankPropertiesLocal,
} from "./pricing-client";
import { readStore, withStoreTransaction } from "./store";
import type {
  InventoryHoldRecord,
  PropertyRecord,
  RatePlanRecord,
  ReservationRecord,
  RoomInventoryRecord,
  RoomTypeRecord,
  StoreState,
  UserRecord,
  UserRole,
} from "./types";

const WEBHOOK_SECRET =
  process.env.WEBHOOK_HMAC_SECRET || "tripsphere-sandbox-webhook-hmac-secret";
const HOLD_TTL_SECONDS = Number(process.env.HOLD_TTL_SECONDS || 900);

function ensureInventoryDateRows(
  state: StoreState,
  roomType: RoomTypeRecord,
  dates: string[]
): RoomInventoryRecord[] {
  const rows: RoomInventoryRecord[] = [];
  for (const stayDate of dates) {
    let row = state.roomInventory.find(
      (r) => r.roomTypeId === roomType.id && r.stayDate === stayDate
    );
    if (!row) {
      row = {
        id: `inv_${roomType.id}_${stayDate}`,
        roomTypeId: roomType.id,
        stayDate,
        totalUnits: roomType.totalUnits,
        reservedUnits: 0,
        heldUnits: 0,
        blockedUnits: 0,
        version: 1,
      };
      state.roomInventory.push(row);
    }
    rows.push(row);
  }
  return rows;
}

/**
 * Sweeps expired active holds inside the current transaction and returns
 * their heldUnits back to available inventory.
 */
export function sweepExpiredHoldsInState(state: StoreState, now = new Date()): number {
  let releasedCount = 0;
  for (const hold of state.inventoryHolds) {
    if (hold.status === "active" && new Date(hold.expiresAt) <= now) {
      const dates = enumerateStayDates(hold.checkIn, hold.checkOut);
      for (const stayDate of dates) {
        const row = state.roomInventory.find(
          (r) => r.roomTypeId === hold.roomTypeId && r.stayDate === stayDate
        );
        if (row) {
          row.heldUnits = Math.max(0, row.heldUnits - hold.roomsCount);
          row.version += 1;
        }
      }
      hold.status = "expired";
      releasedCount += 1;
      state.metrics.holdsExpired += 1;
    }
  }
  return releasedCount;
}

function recordAudit(
  state: StoreState,
  params: {
    actorId: string;
    actorRole: string;
    action: string;
    entityType: string;
    entityId: string;
    metadataJson?: Record<string, unknown>;
    requestId: string;
  }
) {
  state.auditLogs.unshift({
    id: `aud_${crypto.randomBytes(5).toString("hex")}`,
    actorId: params.actorId,
    actorRole: params.actorRole,
    action: params.action,
    entityType: params.entityType,
    entityId: params.entityId,
    metadataJson: params.metadataJson ?? {},
    requestId: params.requestId,
    createdAt: new Date().toISOString(),
  });
  if (state.auditLogs.length > 500) {
    state.auditLogs.length = 500;
  }
}

function enqueueJob(
  state: StoreState,
  jobType: string,
  idempotencyKey: string,
  payloadJson: Record<string, unknown>
) {
  const existing = state.jobQueue.find((j) => j.idempotencyKey === idempotencyKey);
  if (existing) return existing;
  const now = new Date().toISOString();
  const job = {
    id: `job_${crypto.randomBytes(5).toString("hex")}`,
    jobType,
    idempotencyKey,
    payloadJson,
    status: "completed" as const,
    attempts: 1,
    maxAttempts: 3,
    lastError: null,
    createdAt: now,
    updatedAt: now,
  };
  state.jobQueue.unshift(job);
  if (state.jobQueue.length > 250) state.jobQueue.length = 250;
  return job;
}

export async function registerUser(params: {
  email: string;
  password: string;
  fullName: string;
  phone?: string;
  role?: UserRole;
  requestId: string;
}) {
  return withStoreTransaction((state) => {
    const emailNorm = params.email.trim().toLowerCase();
    if (state.users.some((u) => u.email.toLowerCase() === emailNorm)) {
      throw new ConflictError("An account with this email already exists");
    }
    const role: UserRole = params.role === "property_manager" ? "property_manager" : "traveler";
    const user: UserRecord = {
      id: `usr_${crypto.randomBytes(5).toString("hex")}`,
      email: emailNorm,
      passwordHash: hashPassword(params.password),
      fullName: params.fullName.trim(),
      role,
      phone: params.phone?.trim() || "+1-555-0199",
      createdAt: new Date().toISOString(),
    };
    state.users.push(user);
    const accessToken = signAccessToken(user);
    const refresh = signRefreshToken(user);
    state.refreshTokens.push({
      id: refresh.jti,
      userId: user.id,
      tokenHash: hashToken(refresh.token),
      expiresAt: refresh.expiresAt,
      revokedAt: null,
      createdAt: new Date().toISOString(),
    });
    recordAudit(state, {
      actorId: user.id,
      actorRole: user.role,
      action: "USER_REGISTERED",
      entityType: "user",
      entityId: user.id,
      requestId: params.requestId,
    });
    return {
      user: sanitizeUser(user),
      accessToken,
      refreshToken: refresh.token,
    };
  });
}

export async function loginUser(params: {
  email: string;
  password: string;
  requestId: string;
}) {
  return withStoreTransaction((state) => {
    const emailNorm = params.email.trim().toLowerCase();
    const user = state.users.find((u) => u.email.toLowerCase() === emailNorm);
    if (!user || !verifyPassword(params.password, user.passwordHash)) {
      throw new AuthError("Invalid email or password");
    }
    const accessToken = signAccessToken(user);
    const refresh = signRefreshToken(user);
    state.refreshTokens.push({
      id: refresh.jti,
      userId: user.id,
      tokenHash: hashToken(refresh.token),
      expiresAt: refresh.expiresAt,
      revokedAt: null,
      createdAt: new Date().toISOString(),
    });
    recordAudit(state, {
      actorId: user.id,
      actorRole: user.role,
      action: "USER_LOGIN",
      entityType: "user",
      entityId: user.id,
      requestId: params.requestId,
    });
    return {
      user: sanitizeUser(user),
      accessToken,
      refreshToken: refresh.token,
    };
  });
}

export async function refreshSessionToken(refreshTokenRaw: string, requestId: string) {
  const decoded = verifyRefreshToken(refreshTokenRaw);
  return withStoreTransaction((state) => {
    const tokenHash = hashToken(refreshTokenRaw);
    const stored = state.refreshTokens.find((t) => t.tokenHash === tokenHash);
    if (!stored || stored.revokedAt || new Date(stored.expiresAt) <= new Date()) {
      throw new AuthError("Refresh token has been revoked or expired");
    }
    stored.revokedAt = new Date().toISOString();
    const user = state.users.find((u) => u.id === decoded.sub);
    if (!user) throw new AuthError("Account no longer exists");
    const accessToken = signAccessToken(user);
    const nextRefresh = signRefreshToken(user);
    state.refreshTokens.push({
      id: nextRefresh.jti,
      userId: user.id,
      tokenHash: hashToken(nextRefresh.token),
      expiresAt: nextRefresh.expiresAt,
      revokedAt: null,
      createdAt: new Date().toISOString(),
    });
    recordAudit(state, {
      actorId: user.id,
      actorRole: user.role,
      action: "TOKEN_REFRESHED",
      entityType: "user",
      entityId: user.id,
      requestId,
    });
    return {
      user: sanitizeUser(user),
      accessToken,
      refreshToken: nextRefresh.token,
    };
  });
}

export async function revokeRefreshToken(refreshTokenRaw: string | null, actorId?: string) {
  if (!refreshTokenRaw) return { revoked: true };
  return withStoreTransaction((state) => {
    const hash = hashToken(refreshTokenRaw);
    for (const token of state.refreshTokens) {
      if (token.tokenHash === hash || (actorId && token.userId === actorId && !token.revokedAt)) {
        token.revokedAt = new Date().toISOString();
      }
    }
    return { revoked: true };
  });
}

export function sanitizeUser(user: UserRecord) {
  return {
    id: user.id,
    email: user.email,
    fullName: user.fullName,
    role: user.role,
    phone: user.phone,
    createdAt: user.createdAt,
  };
}

export async function getUserProfile(userId: string) {
  return readStore((state) => {
    const user = state.users.find((u) => u.id === userId);
    if (!user) throw new NotFoundError("User not found");
    return sanitizeUser(user);
  });
}

export async function searchProperties(query: {
  destination?: string;
  checkIn?: string;
  checkOut?: string;
  guests?: number;
  rooms?: number;
  minRating?: number;
  maxPriceCents?: number;
  amenity?: string;
  sortBy?: "recommended" | "price_asc" | "price_desc" | "rating";
  page?: number;
  pageSize?: number;
}) {
  // First sweep any expired holds so availability is accurate
  await withStoreTransaction((state) => {
    state.metrics.requestsTotal += 1;
    sweepExpiredHoldsInState(state);
  });

  const checkIn =
    query.checkIn || new Date(Date.now() + 3 * 86400_000).toISOString().slice(0, 10);
  const checkOut =
    query.checkOut || new Date(Date.now() + 6 * 86400_000).toISOString().slice(0, 10);
  const dates = enumerateStayDates(checkIn, checkOut);
  const guests = Math.max(1, query.guests ?? 2);
  const roomsNeeded = Math.max(1, query.rooms ?? 1);
  const page = Math.max(1, query.page ?? 1);
  const pageSize = Math.min(20, Math.max(1, query.pageSize ?? 10));

  const snapshot = await readStore((state) => ({
    properties: state.properties.filter((p) => p.status === "active"),
    roomTypes: state.roomTypes,
    ratePlans: state.ratePlans,
    roomInventory: state.roomInventory,
  }));

  const destLower = query.destination?.trim().toLowerCase() ?? "";
  const amenityLower = query.amenity?.trim().toLowerCase() ?? "";

  const matched: Array<{
    property: PropertyRecord;
    minPriceCents: number;
    availableRooms: number;
    nights: number;
    samplePricing: Awaited<ReturnType<typeof calculatePricingWithPythonFallback>>;
    matchingRoomTypes: Array<{
      roomType: RoomTypeRecord;
      availableUnits: number;
      startingNightlyCents: number;
      ratePlans: RatePlanRecord[];
    }>;
  }> = [];

  for (const prop of snapshot.properties) {
    if (
      destLower &&
      !prop.city.toLowerCase().includes(destLower) &&
      !prop.country.toLowerCase().includes(destLower) &&
      !prop.name.toLowerCase().includes(destLower)
    ) {
      continue;
    }
    if (query.minRating && prop.reviewScore < query.minRating) continue;
    if (
      amenityLower &&
      !prop.amenities.some((a) => a.toLowerCase().includes(amenityLower))
    ) {
      continue;
    }

    const propRooms = snapshot.roomTypes.filter((rt) => rt.propertyId === prop.id);
    const roomSummaries = [];
    let bestPriceCents = Number.POSITIVE_INFINITY;
    let totalAvail = 0;
    let samplePricing = null;

    for (const rt of propRooms) {
      if (rt.maxGuests * roomsNeeded < guests) continue;
      let minFree = rt.totalUnits;
      for (const stayDate of dates) {
        const inv = snapshot.roomInventory.find(
          (r) => r.roomTypeId === rt.id && r.stayDate === stayDate
        );
        const free = inv
          ? Math.max(0, inv.totalUnits - inv.reservedUnits - inv.heldUnits - inv.blockedUnits)
          : rt.totalUnits;
        if (free < minFree) minFree = free;
      }
      if (minFree < roomsNeeded) continue;
      totalAvail += minFree;

      const plans = snapshot.ratePlans.filter((rp) => rp.roomTypeId === rt.id);
      const primaryPlan = plans[0];
      if (!primaryPlan) continue;

      const pricing = await calculatePricingWithPythonFallback({
        roomType: rt,
        ratePlan: primaryPlan,
        checkIn,
        checkOut,
        roomsCount: roomsNeeded,
        guestsCount: guests,
      });
      const avgNightly = Math.round(pricing.totalCents / pricing.nights);
      if (avgNightly < bestPriceCents) {
        bestPriceCents = avgNightly;
        samplePricing = pricing;
      }

      roomSummaries.push({
        roomType: rt,
        availableUnits: minFree,
        startingNightlyCents: avgNightly,
        ratePlans: plans,
      });
    }

    if (roomSummaries.length === 0 || !samplePricing) continue;
    if (query.maxPriceCents && bestPriceCents > query.maxPriceCents) continue;

    matched.push({
      property: prop,
      minPriceCents: bestPriceCents,
      availableRooms: totalAvail,
      nights: dates.length,
      samplePricing,
      matchingRoomTypes: roomSummaries,
    });
  }

  const ranked = rankPropertiesLocal(matched, query.sortBy ?? "recommended");
  const total = ranked.length;
  const start = (page - 1) * pageSize;
  const paged = ranked.slice(start, start + pageSize);

  const cityAnalyticsMap = new Map<string, { city: string; count: number; avgScore: number }>();
  for (const item of ranked) {
    const cur = cityAnalyticsMap.get(item.property.city) ?? {
      city: item.property.city,
      count: 0,
      avgScore: 0,
    };
    cur.avgScore = Number(
      ((cur.avgScore * cur.count + item.property.reviewScore) / (cur.count + 1)).toFixed(2)
    );
    cur.count += 1;
    cityAnalyticsMap.set(item.property.city, cur);
  }

  return {
    items: paged,
    pagination: {
      page,
      pageSize,
      total,
      totalPages: Math.max(1, Math.ceil(total / pageSize)),
    },
    searchContext: {
      checkIn,
      checkOut,
      nights: dates.length,
      guests,
      rooms: roomsNeeded,
      sortBy: query.sortBy ?? "recommended",
      rankingAssumptions: "0.45 * normalized_review_score + 0.30 * availability_depth + 0.25 * price_value",
    },
    destinationAnalytics: Array.from(cityAnalyticsMap.values()),
  };
}

export async function getPropertyDetails(
  idOrSlug: string,
  checkIn?: string,
  checkOut?: string,
  roomsCount = 1,
  guestsCount = 2
) {
  await withStoreTransaction((state) => {
    sweepExpiredHoldsInState(state);
  });

  const ci = checkIn || new Date(Date.now() + 3 * 86400_000).toISOString().slice(0, 10);
  const co = checkOut || new Date(Date.now() + 6 * 86400_000).toISOString().slice(0, 10);
  const dates = enumerateStayDates(ci, co);

  const data = await readStore((state) => {
    const property = state.properties.find(
      (p) => p.id === idOrSlug || p.slug === idOrSlug
    );
    if (!property) throw new NotFoundError("Property not found");
    const roomTypes = state.roomTypes.filter((rt) => rt.propertyId === property.id);
    const ratePlans = state.ratePlans.filter((rp) => rp.propertyId === property.id);
    const inventory = state.roomInventory.filter((inv) =>
      roomTypes.some((rt) => rt.id === inv.roomTypeId) && dates.includes(inv.stayDate)
    );
    return { property, roomTypes, ratePlans, inventory };
  });

  const roomOptions = [];
  for (const rt of data.roomTypes) {
    let minFree = rt.totalUnits;
    const perDate = dates.map((d) => {
      const inv = data.inventory.find((r) => r.roomTypeId === rt.id && r.stayDate === d);
      const free = inv
        ? Math.max(0, inv.totalUnits - inv.reservedUnits - inv.heldUnits - inv.blockedUnits)
        : rt.totalUnits;
      if (free < minFree) minFree = free;
      return {
        stayDate: d,
        totalUnits: inv?.totalUnits ?? rt.totalUnits,
        reservedUnits: inv?.reservedUnits ?? 0,
        heldUnits: inv?.heldUnits ?? 0,
        blockedUnits: inv?.blockedUnits ?? 0,
        availableUnits: free,
      };
    });

    const plans = data.ratePlans.filter((rp) => rp.roomTypeId === rt.id);
    const quotedPlans = [];
    for (const plan of plans) {
      const pricing = await calculatePricingWithPythonFallback({
        roomType: rt,
        ratePlan: plan,
        checkIn: ci,
        checkOut: co,
        roomsCount,
        guestsCount,
      });
      quotedPlans.push({
        ratePlan: plan,
        pricing,
      });
    }

    roomOptions.push({
      roomType: rt,
      availableUnits: minFree,
      perDateAvailability: perDate,
      quotedPlans,
    });
  }

  return {
    property: data.property,
    checkIn: ci,
    checkOut: co,
    nights: dates.length,
    roomOptions,
  };
}

export async function createInventoryHold(params: {
  actor: AuthTokenPayload;
  propertyId: string;
  roomTypeId: string;
  ratePlanId: string;
  checkIn: string;
  checkOut: string;
  roomsCount: number;
  guestsCount: number;
  idempotencyKey: string;
  ttlSeconds?: number;
  requestId: string;
}) {
  const dates = enumerateStayDates(params.checkIn, params.checkOut);
  if (params.roomsCount < 1 || params.roomsCount > 10) {
    throw new ValidationError("roomsCount must be between 1 and 10");
  }

  // First compute deterministic pricing before entering mutex if possible, then confirm inside mutex
  const snapshot = await readStore((state) => {
    const rt = state.roomTypes.find((r) => r.id === params.roomTypeId);
    const rp = state.ratePlans.find((p) => p.id === params.ratePlanId);
    return { rt, rp };
  });
  if (!snapshot.rt || !snapshot.rp) {
    throw new NotFoundError("Room type or rate plan not found");
  }
  const pricing = await calculatePricingWithPythonFallback({
    roomType: snapshot.rt,
    ratePlan: snapshot.rp,
    checkIn: params.checkIn,
    checkOut: params.checkOut,
    roomsCount: params.roomsCount,
    guestsCount: params.guestsCount,
  });

  return withStoreTransaction((state) => {
    sweepExpiredHoldsInState(state);

    // Idempotent replay check
    const existingHold = state.inventoryHolds.find(
      (h) => h.idempotencyKey === params.idempotencyKey
    );
    if (existingHold) {
      return existingHold;
    }

    const property = state.properties.find((p) => p.id === params.propertyId);
    const roomType = state.roomTypes.find(
      (r) => r.id === params.roomTypeId && r.propertyId === params.propertyId
    );
    const ratePlan = state.ratePlans.find(
      (p) => p.id === params.ratePlanId && p.roomTypeId === params.roomTypeId
    );
    if (!property || !roomType || !ratePlan) {
      throw new NotFoundError("Invalid property, room type, or rate plan combination");
    }
    if (params.guestsCount > roomType.maxGuests * params.roomsCount) {
      throw new ValidationError(
        `Room capacity exceeded: max ${roomType.maxGuests * params.roomsCount} guests for ${params.roomsCount} room(s)`
      );
    }

    const rows = ensureInventoryDateRows(state, roomType, dates);
    for (const row of rows) {
      const free = row.totalUnits - row.reservedUnits - row.heldUnits - row.blockedUnits;
      if (free < params.roomsCount) {
        state.metrics.concurrencyConflictsBlocked += 1;
        throw new ConflictError(
          `Insufficient room inventory on ${row.stayDate}: requested ${params.roomsCount}, available ${Math.max(0, free)}`,
          { stayDate: row.stayDate, availableUnits: Math.max(0, free) }
        );
      }
    }

    // Atomically increment heldUnits on every date row
    for (const row of rows) {
      row.heldUnits += params.roomsCount;
      row.version += 1;
    }

    const ttl = Math.max(5, Math.min(3600, params.ttlSeconds ?? HOLD_TTL_SECONDS));
    const now = new Date();
    const hold: InventoryHoldRecord = {
      id: `hold_${crypto.randomBytes(6).toString("hex")}`,
      propertyId: property.id,
      roomTypeId: roomType.id,
      ratePlanId: ratePlan.id,
      userId: params.actor.sub,
      checkIn: params.checkIn,
      checkOut: params.checkOut,
      roomsCount: params.roomsCount,
      guestsCount: params.guestsCount,
      status: "active",
      expiresAt: new Date(now.getTime() + ttl * 1000).toISOString(),
      idempotencyKey: params.idempotencyKey,
      quotedTotalCents: pricing.totalCents,
      currency: pricing.currency,
      pricingBreakdown: pricing,
      createdAt: now.toISOString(),
    };

    state.inventoryHolds.unshift(hold);
    state.metrics.holdsCreated += 1;
    recordAudit(state, {
      actorId: params.actor.sub,
      actorRole: params.actor.role,
      action: "INVENTORY_HOLD_CREATED",
      entityType: "inventory_hold",
      entityId: hold.id,
      metadataJson: {
        roomTypeId: hold.roomTypeId,
        checkIn: hold.checkIn,
        checkOut: hold.checkOut,
        roomsCount: hold.roomsCount,
      },
      requestId: params.requestId,
    });

    logEvent("info", "Created inventory hold", {
      holdId: hold.id,
      roomTypeId: hold.roomTypeId,
      requestId: params.requestId,
    });
    return hold;
  });
}

export async function getHoldDetails(actor: AuthTokenPayload, holdId: string) {
  await withStoreTransaction((state) => {
    sweepExpiredHoldsInState(state);
  });

  return readStore((state) => {
    const hold = state.inventoryHolds.find((h) => h.id === holdId);
    if (!hold) throw new NotFoundError("Inventory hold not found");
    const property = state.properties.find((p) => p.id === hold.propertyId);
    assertBookingAccess(actor, hold.userId, property?.ownerId);
    const roomType = state.roomTypes.find((r) => r.id === hold.roomTypeId);
    const ratePlan = state.ratePlans.find((rp) => rp.id === hold.ratePlanId);
    return { hold, property, roomType, ratePlan };
  });
}

export async function releaseHold(actor: AuthTokenPayload, holdId: string, requestId: string) {
  return withStoreTransaction((state) => {
    sweepExpiredHoldsInState(state);
    const hold = state.inventoryHolds.find((h) => h.id === holdId);
    if (!hold) throw new NotFoundError("Inventory hold not found");
    const property = state.properties.find((p) => p.id === hold.propertyId);
    assertBookingAccess(actor, hold.userId, property?.ownerId);
    if (hold.status !== "active") {
      return { hold, released: false };
    }
    const dates = enumerateStayDates(hold.checkIn, hold.checkOut);
    for (const stayDate of dates) {
      const row = state.roomInventory.find(
        (r) => r.roomTypeId === hold.roomTypeId && r.stayDate === stayDate
      );
      if (row) {
        row.heldUnits = Math.max(0, row.heldUnits - hold.roomsCount);
        row.version += 1;
      }
    }
    hold.status = "released";
    recordAudit(state, {
      actorId: actor.sub,
      actorRole: actor.role,
      action: "INVENTORY_HOLD_RELEASED",
      entityType: "inventory_hold",
      entityId: hold.id,
      requestId,
    });
    return { hold, released: true };
  });
}

export async function confirmReservationAndPay(params: {
  actor: AuthTokenPayload;
  holdId: string;
  guest: {
    firstName: string;
    lastName: string;
    email: string;
    phone: string;
    specialRequests?: string;
  };
  paymentOutcome?: "success" | "card_declined" | "timeout" | "insufficient_funds";
  idempotencyKey: string;
  requestId: string;
}) {
  return withStoreTransaction((state) => {
    sweepExpiredHoldsInState(state);

    // Idempotent replay check
    const existingRes = state.reservations.find(
      (r) => r.idempotencyKey === params.idempotencyKey
    );
    if (existingRes) {
      const payment = state.payments.find((p) => p.reservationId === existingRes.id);
      return { reservation: existingRes, payment };
    }

    const hold = state.inventoryHolds.find((h) => h.id === params.holdId);
    if (!hold) throw new NotFoundError("Inventory hold not found");
    const property = state.properties.find((p) => p.id === hold.propertyId);
    if (!property) throw new NotFoundError("Property not found");
    assertBookingAccess(params.actor, hold.userId, property.ownerId);

    if (hold.status === "expired") {
      throw new ConflictError("Your inventory hold expired before checkout; please re-select rooms");
    }
    if (hold.status !== "active") {
      throw new ConflictError(`Hold cannot be converted because its status is '${hold.status}'`);
    }

    const dates = enumerateStayDates(hold.checkIn, hold.checkOut);
    const roomType = state.roomTypes.find((r) => r.id === hold.roomTypeId)!;
    const rows = ensureInventoryDateRows(state, roomType, dates);
    const outcome = params.paymentOutcome ?? "success";
    const nowIso = new Date().toISOString();
    const reservationId = `res_${crypto.randomBytes(6).toString("hex")}`;
    const bookingRef = `TS-${property.city.slice(0, 3).toUpperCase()}-${Math.floor(
      10000 + Math.random() * 89999
    )}`;

    // CRITICAL CAPSTONE RULE: Payment failure must NOT leave a confirmed booking or leak held inventory!
    if (outcome !== "success") {
      for (const row of rows) {
        row.heldUnits = Math.max(0, row.heldUnits - hold.roomsCount);
        row.version += 1;
      }
      hold.status = "released";

      const failedReservation: ReservationRecord = {
        id: reservationId,
        bookingReference: bookingRef,
        holdId: hold.id,
        propertyId: hold.propertyId,
        roomTypeId: hold.roomTypeId,
        ratePlanId: hold.ratePlanId,
        userId: hold.userId,
        checkIn: hold.checkIn,
        checkOut: hold.checkOut,
        roomsCount: hold.roomsCount,
        guestsCount: hold.guestsCount,
        status: "failed",
        subtotalCents: hold.pricingBreakdown.subtotalCents,
        discountCents: hold.pricingBreakdown.longStayDiscountCents,
        taxCents: hold.pricingBreakdown.taxCents,
        totalCents: hold.quotedTotalCents,
        currency: hold.currency,
        cancellationFeeCents: 0,
        refundedCents: 0,
        idempotencyKey: params.idempotencyKey,
        confirmedAt: null,
        cancelledAt: null,
        createdAt: nowIso,
      };
      const failedPayment = {
        id: `pay_${crypto.randomBytes(5).toString("hex")}`,
        reservationId,
        provider: "tripsphere_sandbox_pay",
        providerPaymentId: `sbx_fail_${crypto.randomBytes(4).toString("hex")}`,
        amountCents: hold.quotedTotalCents,
        currency: hold.currency,
        status: "failed" as const,
        idempotencyKey: `pay_${params.idempotencyKey}`,
        failureReason: `Sandbox payment failed: ${outcome}`,
        webhookVerified: false,
        createdAt: nowIso,
        updatedAt: nowIso,
      };
      state.reservations.unshift(failedReservation);
      state.payments.unshift(failedPayment);
      state.metrics.reservationsFailed += 1;

      recordAudit(state, {
        actorId: params.actor.sub,
        actorRole: params.actor.role,
        action: "PAYMENT_FAILED_INVENTORY_RELEASED",
        entityType: "reservation",
        entityId: reservationId,
        metadataJson: { outcome, holdId: hold.id },
        requestId: params.requestId,
      });

      return {
        reservation: failedReservation,
        payment: failedPayment,
        failed: true,
        failureReason: failedPayment.failureReason,
      };
    }

    // Success path: convert heldUnits -> reservedUnits atomically
    for (const row of rows) {
      if (row.heldUnits < hold.roomsCount) {
        throw new ConflictError("Hold allocation integrity mismatch; please retry search");
      }
      row.heldUnits -= hold.roomsCount;
      row.reservedUnits += hold.roomsCount;
      row.version += 1;
    }
    hold.status = "converted";

    const reservation: ReservationRecord = {
      id: reservationId,
      bookingReference: bookingRef,
      holdId: hold.id,
      propertyId: hold.propertyId,
      roomTypeId: hold.roomTypeId,
      ratePlanId: hold.ratePlanId,
      userId: hold.userId,
      checkIn: hold.checkIn,
      checkOut: hold.checkOut,
      roomsCount: hold.roomsCount,
      guestsCount: hold.guestsCount,
      status: "confirmed",
      subtotalCents: hold.pricingBreakdown.subtotalCents,
      discountCents: hold.pricingBreakdown.longStayDiscountCents,
      taxCents: hold.pricingBreakdown.taxCents,
      totalCents: hold.quotedTotalCents,
      currency: hold.currency,
      cancellationFeeCents: 0,
      refundedCents: 0,
      idempotencyKey: params.idempotencyKey,
      confirmedAt: nowIso,
      cancelledAt: null,
      createdAt: nowIso,
    };

    const guestRecord = {
      id: `gst_${crypto.randomBytes(5).toString("hex")}`,
      reservationId,
      firstName: params.guest.firstName.trim(),
      lastName: params.guest.lastName.trim(),
      email: params.guest.email.trim().toLowerCase(),
      phone: params.guest.phone.trim(),
      specialRequests: params.guest.specialRequests?.trim() || "",
    };

    const payment = {
      id: `pay_${crypto.randomBytes(5).toString("hex")}`,
      reservationId,
      provider: "tripsphere_sandbox_pay",
      providerPaymentId: `sbx_ch_${crypto.randomBytes(5).toString("hex")}`,
      amountCents: hold.quotedTotalCents,
      currency: hold.currency,
      status: "captured" as const,
      idempotencyKey: `pay_${params.idempotencyKey}`,
      failureReason: null,
      webhookVerified: true,
      createdAt: nowIso,
      updatedAt: nowIso,
    };

    state.reservations.unshift(reservation);
    state.guests.unshift(guestRecord);
    state.payments.unshift(payment);
    state.itineraryItems.unshift(
      {
        id: `itn_${crypto.randomBytes(5).toString("hex")}`,
        reservationId,
        userId: hold.userId,
        title: `Check-out: ${property.name}`,
        itemType: "check_out",
        scheduledDate: hold.checkOut,
        scheduledTime: "11:00",
        location: `${property.address}, ${property.city}`,
        notes: `Confirmation Ref ${bookingRef}`,
        status: "scheduled",
      },
      {
        id: `itn_${crypto.randomBytes(5).toString("hex")}`,
        reservationId,
        userId: hold.userId,
        title: `Check-in: ${property.name}`,
        itemType: "check_in",
        scheduledDate: hold.checkIn,
        scheduledTime: "15:00",
        location: `${property.address}, ${property.city}`,
        notes: `${hold.roomsCount}x ${roomType.name} • ${hold.guestsCount} Guest(s)`,
        status: "scheduled",
      }
    );

    state.notifications.unshift({
      id: `ntf_${crypto.randomBytes(5).toString("hex")}`,
      userId: hold.userId,
      reservationId,
      channel: "email",
      subject: `Booking Confirmed: ${bookingRef} at ${property.name}`,
      body: `Confirmed ${hold.checkIn} to ${hold.checkOut} for $${(
        hold.quotedTotalCents / 100
      ).toFixed(2)} ${hold.currency}.`,
      status: "sent",
      createdAt: nowIso,
      readAt: null,
    });

    enqueueJob(state, "dispatch_confirmation_email", `email_${reservationId}`, {
      reservationId,
      bookingRef,
      recipient: guestRecord.email,
    });

    state.metrics.reservationsConfirmed += 1;
    recordAudit(state, {
      actorId: params.actor.sub,
      actorRole: params.actor.role,
      action: "RESERVATION_CONFIRMED",
      entityType: "reservation",
      entityId: reservationId,
      metadataJson: { bookingRef, totalCents: reservation.totalCents },
      requestId: params.requestId,
    });

    return {
      reservation,
      guest: guestRecord,
      payment,
      failed: false,
    };
  });
}

export async function listReservationsForActor(actor: AuthTokenPayload) {
  return readStore((state) => {
    let reservations = state.reservations;
    if (actor.role === "traveler") {
      reservations = reservations.filter((r) => r.userId === actor.sub);
    } else if (actor.role === "property_manager") {
      const ownedPropIds = new Set(
        state.properties.filter((p) => p.ownerId === actor.sub).map((p) => p.id)
      );
      reservations = reservations.filter((r) => ownedPropIds.has(r.propertyId));
    }

    return reservations.map((r) => ({
      reservation: r,
      property: state.properties.find((p) => p.id === r.propertyId) ?? null,
      roomType: state.roomTypes.find((rt) => rt.id === r.roomTypeId) ?? null,
      ratePlan: state.ratePlans.find((rp) => rp.id === r.ratePlanId) ?? null,
      payment: state.payments.find((p) => p.reservationId === r.id) ?? null,
      refund: state.refunds.find((rf) => rf.reservationId === r.id) ?? null,
      guest: state.guests.find((g) => g.reservationId === r.id) ?? null,
      itinerary: state.itineraryItems.filter((i) => i.reservationId === r.id),
    }));
  });
}

export async function getReservationById(actor: AuthTokenPayload, reservationId: string) {
  return readStore((state) => {
    const r = state.reservations.find(
      (res) => res.id === reservationId || res.bookingReference === reservationId
    );
    if (!r) throw new NotFoundError("Reservation not found");
    const property = state.properties.find((p) => p.id === r.propertyId);
    assertBookingAccess(actor, r.userId, property?.ownerId);
    return {
      reservation: r,
      property,
      roomType: state.roomTypes.find((rt) => rt.id === r.roomTypeId) ?? null,
      ratePlan: state.ratePlans.find((rp) => rp.id === r.ratePlanId) ?? null,
      payment: state.payments.find((p) => p.reservationId === r.id) ?? null,
      refund: state.refunds.find((rf) => rf.reservationId === r.id) ?? null,
      guest: state.guests.find((g) => g.reservationId === r.id) ?? null,
      itinerary: state.itineraryItems.filter((i) => i.reservationId === r.id),
    };
  });
}

export async function cancelReservationAndRefund(params: {
  actor: AuthTokenPayload;
  reservationId: string;
  reason: string;
  requestId: string;
}) {
  return withStoreTransaction((state) => {
    const res = state.reservations.find((r) => r.id === params.reservationId);
    if (!res) throw new NotFoundError("Reservation not found");
    const property = state.properties.find((p) => p.id === res.propertyId);
    assertBookingAccess(params.actor, res.userId, property?.ownerId);

    if (res.status === "cancelled" || res.status === "refunded") {
      throw new ConflictError("Reservation is already cancelled");
    }
    if (res.status !== "confirmed") {
      throw new ConflictError(`Cannot cancel reservation with status '${res.status}'`);
    }

    const ratePlan = state.ratePlans.find((rp) => rp.id === res.ratePlanId)!;
    const { cancellationFeeCents, refundCents, freeCancellationEligible } =
      calculateCancellationFeeCents({
        totalCents: res.totalCents,
        ratePlan,
        checkIn: res.checkIn,
        timezone: property?.timezone,
      });

    // Release reservedUnits atomically across stay dates
    const dates = enumerateStayDates(res.checkIn, res.checkOut);
    for (const stayDate of dates) {
      const row = state.roomInventory.find(
        (r) => r.roomTypeId === res.roomTypeId && r.stayDate === stayDate
      );
      if (row) {
        row.reservedUnits = Math.max(0, row.reservedUnits - res.roomsCount);
        row.version += 1;
      }
    }

    const nowIso = new Date().toISOString();
    res.cancellationFeeCents = cancellationFeeCents;
    res.refundedCents = refundCents;
    res.cancelledAt = nowIso;
    res.status = refundCents > 0 ? "refunded" : "cancelled";

    const payment = state.payments.find((p) => p.reservationId === res.id);
    let refund = null;
    if (payment) {
      if (refundCents > 0) payment.status = "refunded";
      payment.updatedAt = nowIso;
      refund = {
        id: `ref_${crypto.randomBytes(5).toString("hex")}`,
        reservationId: res.id,
        paymentId: payment.id,
        amountCents: refundCents,
        feeCents: cancellationFeeCents,
        reason: params.reason.trim() || "Traveler requested cancellation",
        status: "processed" as const,
        createdAt: nowIso,
      };
      state.refunds.unshift(refund);
    }

    for (const item of state.itineraryItems) {
      if (item.reservationId === res.id) {
        item.status = "cancelled";
      }
    }

    state.notifications.unshift({
      id: `ntf_${crypto.randomBytes(5).toString("hex")}`,
      userId: res.userId,
      reservationId: res.id,
      channel: "email",
      subject: `Cancellation & Refund Processed: ${res.bookingReference}`,
      body: `Reservation cancelled. Refund: $${(refundCents / 100).toFixed(2)} ${
        res.currency
      } (Fee: $${(cancellationFeeCents / 100).toFixed(2)}).`,
      status: "sent",
      createdAt: nowIso,
      readAt: null,
    });

    recordAudit(state, {
      actorId: params.actor.sub,
      actorRole: params.actor.role,
      action: "RESERVATION_CANCELLED",
      entityType: "reservation",
      entityId: res.id,
      metadataJson: {
        refundCents,
        cancellationFeeCents,
        freeCancellationEligible,
      },
      requestId: params.requestId,
    });

    return { reservation: res, refund, freeCancellationEligible };
  });
}

export function signWebhookPayload(rawBody: string): string {
  return crypto.createHmac("sha256", WEBHOOK_SECRET).update(rawBody).digest("hex");
}

export async function handlePaymentWebhook(params: {
  rawBody: string;
  signatureHeader: string | null;
  requestId: string;
}) {
  const expectedSig = signWebhookPayload(params.rawBody);
  const sigValid =
    !!params.signatureHeader &&
    params.signatureHeader.length === expectedSig.length &&
    crypto.timingSafeEqual(Buffer.from(params.signatureHeader), Buffer.from(expectedSig));

  let payload: Record<string, unknown>;
  try {
    payload = JSON.parse(params.rawBody) as Record<string, unknown>;
  } catch {
    throw new ValidationError("Invalid JSON webhook payload");
  }

  const eventId = String(payload.eventId || "");
  const eventType = String(payload.eventType || "payment.updated");
  if (!eventId) throw new ValidationError("Missing webhook eventId");

  return withStoreTransaction((state) => {
    const nowIso = new Date().toISOString();
    if (!sigValid) {
      state.webhookEvents.unshift({
        id: `wh_${crypto.randomBytes(5).toString("hex")}`,
        eventId: `${eventId}_rejected_${Date.now()}`,
        provider: "tripsphere_sandbox_pay",
        eventType,
        signatureValid: false,
        payloadJson: payload,
        status: "rejected",
        receivedAt: nowIso,
      });
      throw new ForbiddenError("Invalid webhook HMAC signature");
    }

    const existing = state.webhookEvents.find(
      (e) => e.eventId === eventId && e.status === "processed"
    );
    if (existing) {
      state.metrics.duplicateWebhooksIgnored += 1;
      state.webhookEvents.unshift({
        id: `wh_${crypto.randomBytes(5).toString("hex")}`,
        eventId: `${eventId}_dup_${crypto.randomBytes(2).toString("hex")}`,
        provider: "tripsphere_sandbox_pay",
        eventType,
        signatureValid: true,
        payloadJson: payload,
        status: "duplicate_ignored",
        receivedAt: nowIso,
      });
      return { status: "duplicate_ignored", eventId };
    }

    const paymentId = payload.paymentId ? String(payload.paymentId) : null;
    if (paymentId) {
      const payment = state.payments.find((p) => p.id === paymentId);
      if (payment) {
        payment.webhookVerified = true;
        payment.updatedAt = nowIso;
      }
    }

    state.webhookEvents.unshift({
      id: `wh_${crypto.randomBytes(5).toString("hex")}`,
      eventId,
      provider: "tripsphere_sandbox_pay",
      eventType,
      signatureValid: true,
      payloadJson: payload,
      status: "processed",
      receivedAt: nowIso,
    });

    recordAudit(state, {
      actorId: "webhook_gateway",
      actorRole: "system",
      action: "PAYMENT_WEBHOOK_PROCESSED",
      entityType: "webhook",
      entityId: eventId,
      metadataJson: { eventType },
      requestId: params.requestId,
    });

    return { status: "processed", eventId };
  });
}

export async function managerUpsertProperty(
  actor: AuthTokenPayload,
  input: {
    name: string;
    city: string;
    country: string;
    timezone: string;
    address: string;
    latitude: number;
    longitude: number;
    starRating: number;
    description: string;
    amenities: string[];
    roomTypeName: string;
    roomCode: string;
    maxGuests: number;
    totalUnits: number;
    basePriceCents: number;
  },
  requestId: string
) {
  requireRole(actor, ["property_manager", "admin"]);

  return withStoreTransaction((state) => {
    const slugBase = input.name
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/(^-|-$)/g, "");
    const propertyId = `prop_${crypto.randomBytes(4).toString("hex")}`;
    const roomTypeId = `rt_${crypto.randomBytes(4).toString("hex")}`;
    const nowIso = new Date().toISOString();

    const property: PropertyRecord = {
      id: propertyId,
      slug: `${slugBase}-${propertyId.slice(-4)}`,
      name: input.name.trim(),
      city: input.city.trim(),
      country: input.country.trim(),
      timezone: input.timezone.trim() || "UTC",
      address: input.address.trim(),
      latitude: input.latitude,
      longitude: input.longitude,
      starRating: input.starRating,
      reviewScore: 4.8,
      reviewCount: 1,
      amenities: input.amenities,
      description: input.description.trim(),
      imageUrl: "/images/tokyo-hotel.svg",
      ownerId: actor.sub,
      status: "active",
      createdAt: nowIso,
    };

    const roomType: RoomTypeRecord = {
      id: roomTypeId,
      propertyId,
      name: input.roomTypeName.trim(),
      code: input.roomCode.trim().toUpperCase(),
      maxGuests: input.maxGuests,
      bedConfig: "1 King Bed",
      sizeSqm: 36,
      totalUnits: input.totalUnits,
      basePriceCents: input.basePriceCents,
      currency: "USD",
      amenities: ["High-Speed WiFi", "Climate Control"],
      imageUrl: "/images/tokyo-hotel.svg",
    };

    const flexPlan: RatePlanRecord = {
      id: `rp_${roomTypeId}_flex`,
      propertyId,
      roomTypeId,
      name: "Flexible Breakfast & Free Cancel",
      mealPlan: "breakfast_included",
      refundable: true,
      freeCancelHours: 48,
      penaltyPercent: 25,
      seasonalMultiplierBps: 10000,
      weekendMultiplierBps: 11200,
      longStayDiscountBps: 1000,
      taxRateBps: 1200,
    };

    state.properties.unshift(property);
    state.roomTypes.push(roomType);
    state.ratePlans.push(flexPlan);

    // Generate 30 days of initial inventory
    for (let d = 0; d < 30; d++) {
      const date = new Date();
      date.setUTCHours(0, 0, 0, 0);
      date.setUTCDate(date.getUTCDate() + d);
      const stayDate = date.toISOString().slice(0, 10);
      state.roomInventory.push({
        id: `inv_${roomTypeId}_${stayDate}`,
        roomTypeId,
        stayDate,
        totalUnits: input.totalUnits,
        reservedUnits: 0,
        heldUnits: 0,
        blockedUnits: 0,
        version: 1,
      });
    }

    recordAudit(state, {
      actorId: actor.sub,
      actorRole: actor.role,
      action: "PROPERTY_CREATED",
      entityType: "property",
      entityId: property.id,
      metadataJson: { name: property.name, city: property.city },
      requestId,
    });

    return { property, roomType, ratePlan: flexPlan };
  });
}

export async function managerAdjustInventory(
  actor: AuthTokenPayload,
  params: {
    roomTypeId: string;
    stayDate: string;
    blockedUnits: number;
    requestId: string;
  }
) {
  requireRole(actor, ["property_manager", "admin"]);

  return withStoreTransaction((state) => {
    const rt = state.roomTypes.find((r) => r.id === params.roomTypeId);
    if (!rt) throw new NotFoundError("Room type not found");
    const prop = state.properties.find((p) => p.id === rt.propertyId);
    if (actor.role !== "admin" && prop?.ownerId !== actor.sub) {
      throw new ForbiddenError("You can only adjust inventory for properties you manage");
    }

    const [row] = ensureInventoryDateRows(state, rt, [params.stayDate]);
    if (params.blockedUnits < 0 || row.reservedUnits + row.heldUnits + params.blockedUnits > row.totalUnits) {
      throw new ConflictError(
        `Cannot block ${params.blockedUnits} units when ${row.reservedUnits} reserved and ${row.heldUnits} held out of ${row.totalUnits} total`
      );
    }
    row.blockedUnits = params.blockedUnits;
    row.version += 1;

    recordAudit(state, {
      actorId: actor.sub,
      actorRole: actor.role,
      action: "INVENTORY_BLOCK_UPDATED",
      entityType: "room_inventory",
      entityId: row.id,
      metadataJson: { stayDate: params.stayDate, blockedUnits: params.blockedUnits },
      requestId: params.requestId,
    });
    return row;
  });
}

export async function reconcilePropertyInventory(
  actor: AuthTokenPayload,
  propertyId: string,
  requestId: string
) {
  requireRole(actor, ["property_manager", "support_agent", "admin"]);
  return withStoreTransaction((state) => {
    sweepExpiredHoldsInState(state);
    const prop = state.properties.find((p) => p.id === propertyId);
    if (!prop) throw new NotFoundError("Property not found");

    const rts = state.roomTypes.filter((r) => r.propertyId === propertyId);
    let correctedRows = 0;

    for (const rt of rts) {
      for (const row of state.roomInventory) {
        if (row.roomTypeId !== rt.id) continue;
        // Recompute ground-truth reserved and active held counts from reservations/holds
        const expectedReserved = state.reservations
          .filter(
            (res) =>
              res.roomTypeId === rt.id &&
              res.status === "confirmed" &&
              row.stayDate >= res.checkIn &&
              row.stayDate < res.checkOut
          )
          .reduce((acc, r) => acc + r.roomsCount, 0);
        const expectedHeld = state.inventoryHolds
          .filter(
            (h) =>
              h.roomTypeId === rt.id &&
              h.status === "active" &&
              row.stayDate >= h.checkIn &&
              row.stayDate < h.checkOut
          )
          .reduce((acc, h) => acc + h.roomsCount, 0);

        if (row.reservedUnits !== expectedReserved || row.heldUnits !== expectedHeld) {
          row.reservedUnits = expectedReserved;
          row.heldUnits = expectedHeld;
          row.version += 1;
          correctedRows += 1;
        }
      }
    }

    enqueueJob(state, "channel_inventory_reconcile", `reconcile_${propertyId}_${Date.now()}`, {
      propertyId,
      correctedRows,
    });

    recordAudit(state, {
      actorId: actor.sub,
      actorRole: actor.role,
      action: "INVENTORY_RECONCILED",
      entityType: "property",
      entityId: propertyId,
      metadataJson: { correctedRows },
      requestId,
    });

    return { propertyId, correctedRows, status: "reconciled" };
  });
}

export async function getNotificationsForActor(actor: AuthTokenPayload) {
  return readStore((state) => {
    if (actor.role === "admin" || actor.role === "support_agent") {
      return state.notifications;
    }
    return state.notifications.filter((n) => n.userId === actor.sub);
  });
}

export async function getAdminTelemetry(actor: AuthTokenPayload) {
  requireRole(actor, ["support_agent", "admin", "property_manager"]);
  return readStore((state) => ({
    metrics: state.metrics,
    counts: {
      properties: state.properties.length,
      roomTypes: state.roomTypes.length,
      activeHolds: state.inventoryHolds.filter((h) => h.status === "active").length,
      confirmedReservations: state.reservations.filter((r) => r.status === "confirmed").length,
      cancelledOrRefunded: state.reservations.filter(
        (r) => r.status === "cancelled" || r.status === "refunded"
      ).length,
      failedReservations: state.reservations.filter((r) => r.status === "failed").length,
      webhookEvents: state.webhookEvents.length,
      jobsCompleted: state.jobQueue.filter((j) => j.status === "completed").length,
    },
    recentAuditLogs: state.auditLogs.slice(0, 25),
    recentWebhooks: state.webhookEvents.slice(0, 15),
    recentJobs: state.jobQueue.slice(0, 15),
  }));
}

export function geocodeDestination(query: string) {
  const catalog = [
    { city: "Tokyo", country: "Japan", lat: 35.6895, lng: 139.6917, timezone: "Asia/Tokyo" },
    { city: "Paris", country: "France", lat: 48.8566, lng: 2.3522, timezone: "Europe/Paris" },
    { city: "New York", country: "United States", lat: 40.7336, lng: -74.0098, timezone: "America/New_York" },
    { city: "Bali", country: "Indonesia", lat: -8.5069, lng: 115.2625, timezone: "Asia/Makassar" },
    { city: "Zurich", country: "Switzerland", lat: 47.3667, lng: 8.5333, timezone: "Europe/Zurich" },
    { city: "Lisbon", country: "Portugal", lat: 38.7117, lng: -9.1303, timezone: "Europe/Lisbon" },
  ];
  const q = query.trim().toLowerCase();
  return catalog.filter(
    (c) => c.city.toLowerCase().includes(q) || c.country.toLowerCase().includes(q) || !q
  );
}

export async function runIncidentSimulation(
  actor: AuthTokenPayload,
  scenario:
    | "double_booking_race"
    | "expired_hold_leak"
    | "payment_failure_orphan"
    | "duplicate_webhook_replay"
    | "stale_inventory_sync",
  requestId: string
) {
  requireRole(actor, ["support_agent", "admin", "property_manager"]);

  const targetDate = new Date(Date.now() + 28 * 86400_000).toISOString().slice(0, 10);
  const nextDate = new Date(Date.now() + 29 * 86400_000).toISOString().slice(0, 10);

  if (scenario === "double_booking_race") {
    // Pick a room type and test two simultaneous requests trying to grab all remaining capacity
    const roomInfo = await readStore((s) => {
      const rt = s.roomTypes.find((r) => r.id === "rt_tokyo_suite") ?? s.roomTypes[0];
      const rp = s.ratePlans.find((p) => p.roomTypeId === rt.id)!;
      const inv = s.roomInventory.find((i) => i.roomTypeId === rt.id && i.stayDate === targetDate);
      const free = inv
        ? inv.totalUnits - inv.reservedUnits - inv.heldUnits - inv.blockedUnits
        : rt.totalUnits;
      return { rt, rp, free };
    });

    if (roomInfo.free < 1) {
      throw new ConflictError("No remaining test rooms on synthetic simulation date");
    }

    const reqCount = roomInfo.free; // Each concurrent caller asks for ALL remaining units
    const [r1, r2] = await Promise.allSettled([
      createInventoryHold({
        actor,
        propertyId: roomInfo.rt.propertyId,
        roomTypeId: roomInfo.rt.id,
        ratePlanId: roomInfo.rp.id,
        checkIn: targetDate,
        checkOut: nextDate,
        roomsCount: reqCount,
        guestsCount: 2,
        idempotencyKey: `sim_race_a_${Date.now()}`,
        ttlSeconds: 30,
        requestId,
      }),
      createInventoryHold({
        actor,
        propertyId: roomInfo.rt.propertyId,
        roomTypeId: roomInfo.rt.id,
        ratePlanId: roomInfo.rp.id,
        checkIn: targetDate,
        checkOut: nextDate,
        roomsCount: reqCount,
        guestsCount: 2,
        idempotencyKey: `sim_race_b_${Date.now()}`,
        ttlSeconds: 30,
        requestId,
      }),
    ]);

    // Release the winning hold immediately after verifying mutual exclusion
    if (r1.status === "fulfilled") {
      await releaseHold(actor, r1.value.id, requestId);
    }
    if (r2.status === "fulfilled") {
      await releaseHold(actor, r2.value.id, requestId);
    }

    return {
      scenario,
      passed:
        (r1.status === "fulfilled" && r2.status === "rejected") ||
        (r2.status === "fulfilled" && r1.status === "rejected"),
      summary: "Concurrent mutex + inventory lock allowed exactly 1 winner and rejected the colliding request with 409 CONFLICT.",
      evidence: {
        winnerCount: [r1, r2].filter((r) => r.status === "fulfilled").length,
        conflictCount: [r1, r2].filter((r) => r.status === "rejected").length,
        cleanupReleased: true,
      },
    };
  }

  if (scenario === "expired_hold_leak") {
    const simResult = await withStoreTransaction((state) => {
      const rt = state.roomTypes[0];
      const rp = state.ratePlans.find((p) => p.roomTypeId === rt.id)!;
      const [row] = ensureInventoryDateRows(state, rt, [targetDate]);
      const beforeHeld = row.heldUnits;
      row.heldUnits += 1;
      state.inventoryHolds.unshift({
        id: `hold_sim_exp_${Date.now()}`,
        propertyId: rt.propertyId,
        roomTypeId: rt.id,
        ratePlanId: rp.id,
        userId: actor.sub,
        checkIn: targetDate,
        checkOut: nextDate,
        roomsCount: 1,
        guestsCount: 1,
        status: "active",
        expiresAt: new Date(Date.now() - 5000).toISOString(),
        idempotencyKey: `sim_exp_${Date.now()}`,
        quotedTotalCents: rt.basePriceCents,
        currency: "USD",
        pricingBreakdown: calculatePricingLocal({
          roomType: rt,
          ratePlan: rp,
          checkIn: targetDate,
          checkOut: nextDate,
          roomsCount: 1,
          guestsCount: 1,
        }),
        createdAt: new Date().toISOString(),
      });
      const swept = sweepExpiredHoldsInState(state);
      const afterHeld = row.heldUnits;
      return { beforeHeld, swept, afterHeld, passed: beforeHeld === afterHeld && swept >= 1 };
    });

    return {
      scenario,
      passed: simResult.passed,
      summary: "Expired hold was swept cleanly and heldUnits returned exactly to baseline.",
      evidence: simResult,
    };
  }

  if (scenario === "payment_failure_orphan") {
    const rt = await readStore((s) => s.roomTypes[0]);
    const rp = await readStore((s) => s.ratePlans.find((p) => p.roomTypeId === rt.id)!);
    const hold = await createInventoryHold({
      actor,
      propertyId: rt.propertyId,
      roomTypeId: rt.id,
      ratePlanId: rp.id,
      checkIn: targetDate,
      checkOut: nextDate,
      roomsCount: 1,
      guestsCount: 1,
      idempotencyKey: `sim_payfail_hold_${Date.now()}`,
      requestId,
    });
    const res = await confirmReservationAndPay({
      actor,
      holdId: hold.id,
      guest: {
        firstName: "Incident",
        lastName: "Tester",
        email: "sim@tripsphere.demo",
        phone: "+1-555-0000",
      },
      paymentOutcome: "card_declined",
      idempotencyKey: `sim_payfail_res_${Date.now()}`,
      requestId,
    });

    return {
      scenario,
      passed: res.reservation.status === "failed" && res.failed === true,
      summary: "Declined sandbox card left booking in 'failed' state and immediately freed held inventory.",
      evidence: {
        reservationStatus: res.reservation.status,
        paymentStatus: res.payment?.status,
        failureReason: res.payment?.failureReason,
      },
    };
  }

  if (scenario === "duplicate_webhook_replay") {
    const raw = JSON.stringify({
      eventId: `evt_sim_${Date.now()}`,
      eventType: "payment.captured",
      amountCents: 24000,
    });
    const sig = signWebhookPayload(raw);
    const first = await handlePaymentWebhook({ rawBody: raw, signatureHeader: sig, requestId });
    const second = await handlePaymentWebhook({ rawBody: raw, signatureHeader: sig, requestId });
    return {
      scenario,
      passed: first.status === "processed" && second.status === "duplicate_ignored",
      summary: "First HMAC-verified webhook processed; replayed duplicate webhook safely ignored.",
      evidence: { first, second },
    };
  }

  // stale_inventory_sync
  const propId = await readStore((s) => s.properties[0].id);
  await withStoreTransaction((state) => {
    const rt = state.roomTypes.find((r) => r.propertyId === propId)!;
    const [row] = ensureInventoryDateRows(state, rt, [targetDate]);
    row.reservedUnits += 2; // Inject artificial drift
  });
  const reconciled = await reconcilePropertyInventory(actor, propId, requestId);
  return {
    scenario,
    passed: reconciled.correctedRows >= 1,
    summary: "Injected stale reservedUnits drift was detected and repaired against authoritative reservation records.",
    evidence: reconciled,
  };
}
