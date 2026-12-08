export type UserRole = "traveler" | "property_manager" | "support_agent" | "admin";

export interface UserRecord {
  id: string;
  email: string;
  passwordHash: string;
  fullName: string;
  role: UserRole;
  phone: string;
  createdAt: string;
}

export interface RefreshTokenRecord {
  id: string;
  userId: string;
  tokenHash: string;
  expiresAt: string;
  revokedAt: string | null;
  createdAt: string;
}

export interface PropertyRecord {
  id: string;
  slug: string;
  name: string;
  city: string;
  country: string;
  timezone: string;
  address: string;
  latitude: number;
  longitude: number;
  starRating: number;
  reviewScore: number;
  reviewCount: number;
  amenities: string[];
  description: string;
  imageUrl: string;
  ownerId: string;
  status: "active" | "maintenance" | "archived";
  createdAt: string;
}

export interface RoomTypeRecord {
  id: string;
  propertyId: string;
  name: string;
  code: string;
  maxGuests: number;
  bedConfig: string;
  sizeSqm: number;
  totalUnits: number;
  basePriceCents: number;
  currency: string;
  amenities: string[];
  imageUrl: string;
}

export interface RatePlanRecord {
  id: string;
  propertyId: string;
  roomTypeId: string;
  name: string;
  mealPlan: "room_only" | "breakfast_included" | "half_board" | "all_inclusive";
  refundable: boolean;
  freeCancelHours: number;
  penaltyPercent: number;
  seasonalMultiplierBps: number;
  weekendMultiplierBps: number;
  longStayDiscountBps: number;
  taxRateBps: number;
}

export interface RoomInventoryRecord {
  id: string;
  roomTypeId: string;
  stayDate: string; // YYYY-MM-DD
  totalUnits: number;
  reservedUnits: number;
  heldUnits: number;
  blockedUnits: number;
  version: number;
}

export interface InventoryHoldRecord {
  id: string;
  propertyId: string;
  roomTypeId: string;
  ratePlanId: string;
  userId: string;
  checkIn: string;
  checkOut: string;
  roomsCount: number;
  guestsCount: number;
  status: "active" | "converted" | "expired" | "released";
  expiresAt: string;
  idempotencyKey: string;
  quotedTotalCents: number;
  currency: string;
  pricingBreakdown: PricingBreakdown;
  createdAt: string;
}

export interface GuestRecord {
  id: string;
  reservationId: string;
  firstName: string;
  lastName: string;
  email: string;
  phone: string;
  specialRequests: string;
}

export interface ReservationRecord {
  id: string;
  bookingReference: string;
  holdId: string | null;
  propertyId: string;
  roomTypeId: string;
  ratePlanId: string;
  userId: string;
  checkIn: string;
  checkOut: string;
  roomsCount: number;
  guestsCount: number;
  status: "pending_payment" | "confirmed" | "cancelled" | "refunded" | "failed";
  subtotalCents: number;
  discountCents: number;
  taxCents: number;
  totalCents: number;
  currency: string;
  cancellationFeeCents: number;
  refundedCents: number;
  idempotencyKey: string;
  confirmedAt: string | null;
  cancelledAt: string | null;
  createdAt: string;
}

export interface PaymentRecord {
  id: string;
  reservationId: string;
  provider: string;
  providerPaymentId: string;
  amountCents: number;
  currency: string;
  status: "initiated" | "authorized" | "captured" | "failed" | "refunded";
  idempotencyKey: string;
  failureReason: string | null;
  webhookVerified: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface RefundRecord {
  id: string;
  reservationId: string;
  paymentId: string;
  amountCents: number;
  feeCents: number;
  reason: string;
  status: "pending" | "processed" | "failed";
  createdAt: string;
}

export interface ItineraryItemRecord {
  id: string;
  reservationId: string;
  userId: string;
  title: string;
  itemType: "check_in" | "transfer" | "dining" | "activity" | "check_out";
  scheduledDate: string;
  scheduledTime: string;
  location: string;
  notes: string;
  status: "scheduled" | "completed" | "cancelled";
}

export interface NotificationRecord {
  id: string;
  userId: string;
  reservationId: string | null;
  channel: "email" | "in_app" | "webhook";
  subject: string;
  body: string;
  status: "queued" | "sent" | "failed";
  createdAt: string;
  readAt: string | null;
}

export interface WebhookEventRecord {
  id: string;
  eventId: string;
  provider: string;
  eventType: string;
  signatureValid: boolean;
  payloadJson: Record<string, unknown>;
  status: "processed" | "duplicate_ignored" | "rejected";
  receivedAt: string;
}

export interface AuditLogRecord {
  id: string;
  actorId: string;
  actorRole: string;
  action: string;
  entityType: string;
  entityId: string;
  metadataJson: Record<string, unknown>;
  requestId: string;
  createdAt: string;
}

export interface JobQueueRecord {
  id: string;
  jobType: string;
  idempotencyKey: string;
  payloadJson: Record<string, unknown>;
  status: "queued" | "processing" | "completed" | "dead_letter";
  attempts: number;
  maxAttempts: number;
  lastError: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface NightlyRateLine {
  date: string;
  isWeekend: boolean;
  baseCents: number;
  seasonalCents: number;
  occupancyMultiplierBps: number;
  nightlyCents: number;
}

export interface PricingBreakdown {
  nights: number;
  roomsCount: number;
  guestsCount: number;
  currency: string;
  nightlyLines: NightlyRateLine[];
  subtotalCents: number;
  occupancySurchargeCents: number;
  longStayDiscountCents: number;
  taxCents: number;
  totalCents: number;
  pricingSource: "fastapi" | "ts-parity-fallback";
}

export interface StoreState {
  schemaVersion: number;
  users: UserRecord[];
  refreshTokens: RefreshTokenRecord[];
  properties: PropertyRecord[];
  roomTypes: RoomTypeRecord[];
  ratePlans: RatePlanRecord[];
  roomInventory: RoomInventoryRecord[];
  inventoryHolds: InventoryHoldRecord[];
  reservations: ReservationRecord[];
  guests: GuestRecord[];
  payments: PaymentRecord[];
  refunds: RefundRecord[];
  itineraryItems: ItineraryItemRecord[];
  notifications: NotificationRecord[];
  webhookEvents: WebhookEventRecord[];
  auditLogs: AuditLogRecord[];
  jobQueue: JobQueueRecord[];
  metrics: {
    requestsTotal: number;
    holdsCreated: number;
    holdsExpired: number;
    reservationsConfirmed: number;
    reservationsFailed: number;
    concurrencyConflictsBlocked: number;
    duplicateWebhooksIgnored: number;
  };
}
