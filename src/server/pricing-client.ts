import type { NightlyRateLine, PricingBreakdown, PropertyRecord, RatePlanRecord, RoomTypeRecord } from "./types";

export function enumerateStayDates(checkIn: string, checkOut: string): string[] {
  const start = new Date(`${checkIn}T00:00:00Z`);
  const end = new Date(`${checkOut}T00:00:00Z`);
  if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime()) || end <= start) {
    throw new Error("checkOut must be strictly after checkIn (YYYY-MM-DD)");
  }
  const dates: string[] = [];
  const cursor = new Date(start);
  while (cursor < end) {
    dates.push(cursor.toISOString().slice(0, 10));
    cursor.setUTCDate(cursor.getUTCDate() + 1);
    if (dates.length > 60) {
      throw new Error("Stay duration cannot exceed 60 nights");
    }
  }
  return dates;
}

function getSeasonMultiplierBps(dateStr: string, baseSeasonalBps: number): number {
  const month = Number(dateStr.slice(5, 7));
  // Peak summer (Jun-Aug) & Dec holiday boost; shoulder seasons slightly lower
  if (month === 7 || month === 8 || month === 12) {
    return Math.round(baseSeasonalBps * 1.12);
  }
  if (month === 1 || month === 2 || month === 11) {
    return Math.round(baseSeasonalBps * 0.92);
  }
  return baseSeasonalBps;
}

export function calculatePricingLocal(params: {
  roomType: RoomTypeRecord;
  ratePlan: RatePlanRecord;
  checkIn: string;
  checkOut: string;
  roomsCount: number;
  guestsCount: number;
}): PricingBreakdown {
  const dates = enumerateStayDates(params.checkIn, params.checkOut);
  const { roomType, ratePlan, roomsCount, guestsCount } = params;

  // Occupancy surcharge when guests exceed 2 per room (up to roomType.maxGuests)
  const guestsPerRoom = Math.ceil(guestsCount / roomsCount);
  const extraGuestsPerRoom = Math.max(0, guestsPerRoom - 2);
  const occupancyMultiplierBps = 10000 + extraGuestsPerRoom * 1500;

  let subtotalCents = 0;
  let occupancySurchargeCents = 0;
  const nightlyLines: NightlyRateLine[] = [];

  for (const date of dates) {
    const day = new Date(`${date}T00:00:00Z`).getUTCDay();
    const isWeekend = day === 5 || day === 6; // Fri / Sat nights
    const seasonalBps = getSeasonMultiplierBps(date, ratePlan.seasonalMultiplierBps);
    const weekendBps = isWeekend ? ratePlan.weekendMultiplierBps : 10000;

    const basePlusSeason = Math.round(
      (roomType.basePriceCents * seasonalBps * weekendBps) / 100_000_000
    );
    const withOccupancy = Math.round((basePlusSeason * occupancyMultiplierBps) / 10_000);
    const nightlyAllRooms = withOccupancy * roomsCount;
    const baseAllRooms = basePlusSeason * roomsCount;

    subtotalCents += baseAllRooms;
    occupancySurchargeCents += nightlyAllRooms - baseAllRooms;

    nightlyLines.push({
      date,
      isWeekend,
      baseCents: roomType.basePriceCents,
      seasonalCents: basePlusSeason,
      occupancyMultiplierBps,
      nightlyCents: nightlyAllRooms,
    });
  }

  const grossBeforeDiscount = subtotalCents + occupancySurchargeCents;
  const longStayDiscountCents =
    dates.length >= 4 ? Math.round((grossBeforeDiscount * ratePlan.longStayDiscountBps) / 10_000) : 0;
  const taxableCents = grossBeforeDiscount - longStayDiscountCents;
  const taxCents = Math.round((taxableCents * ratePlan.taxRateBps) / 10_000);
  const totalCents = taxableCents + taxCents;

  return {
    nights: dates.length,
    roomsCount,
    guestsCount,
    currency: roomType.currency,
    nightlyLines,
    subtotalCents,
    occupancySurchargeCents,
    longStayDiscountCents,
    taxCents,
    totalCents,
    pricingSource: "ts-parity-fallback",
  };
}

export async function calculatePricingWithPythonFallback(params: {
  roomType: RoomTypeRecord;
  ratePlan: RatePlanRecord;
  checkIn: string;
  checkOut: string;
  roomsCount: number;
  guestsCount: number;
}): Promise<PricingBreakdown> {
  const pythonUrl = process.env.PYTHON_SERVICE_URL;
  if (pythonUrl) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 1800);
    try {
      const res = await fetch(`${pythonUrl.replace(/\/$/, "")}/api/pricing/calculate`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        signal: controller.signal,
        body: JSON.stringify({
          base_price_cents: params.roomType.basePriceCents,
          currency: params.roomType.currency,
          check_in: params.checkIn,
          check_out: params.checkOut,
          rooms_count: params.roomsCount,
          guests_count: params.guestsCount,
          seasonal_multiplier_bps: params.ratePlan.seasonalMultiplierBps,
          weekend_multiplier_bps: params.ratePlan.weekendMultiplierBps,
          long_stay_discount_bps: params.ratePlan.longStayDiscountBps,
          tax_rate_bps: params.ratePlan.taxRateBps,
        }),
      });
      if (res.ok) {
        const json = (await res.json()) as {
          nights: number;
          rooms_count: number;
          guests_count: number;
          currency: string;
          nightly_lines: Array<{
            date: string;
            is_weekend: boolean;
            base_cents: number;
            seasonal_cents: number;
            occupancy_multiplier_bps: number;
            nightly_cents: number;
          }>;
          subtotal_cents: number;
          occupancy_surcharge_cents: number;
          long_stay_discount_cents: number;
          tax_cents: number;
          total_cents: number;
        };
        return {
          nights: json.nights,
          roomsCount: json.rooms_count,
          guestsCount: json.guests_count,
          currency: json.currency,
          nightlyLines: json.nightly_lines.map((l) => ({
            date: l.date,
            isWeekend: l.is_weekend,
            baseCents: l.base_cents,
            seasonalCents: l.seasonal_cents,
            occupancyMultiplierBps: l.occupancy_multiplier_bps,
            nightlyCents: l.nightly_cents,
          })),
          subtotalCents: json.subtotal_cents,
          occupancySurchargeCents: json.occupancy_surcharge_cents,
          longStayDiscountCents: json.long_stay_discount_cents,
          taxCents: json.tax_cents,
          totalCents: json.total_cents,
          pricingSource: "fastapi",
        };
      }
    } catch {
      // Graceful circuit-breaker fallback to deterministic parity calculation
    } finally {
      clearTimeout(timer);
    }
  }
  return calculatePricingLocal(params);
}

export function calculateCancellationFeeCents(params: {
  totalCents: number;
  ratePlan: RatePlanRecord;
  checkIn: string;
  timezone?: string;
  now?: Date;
}): { cancellationFeeCents: number; refundCents: number; freeCancellationEligible: boolean } {
  const now = params.now ?? new Date();
  // Check-in 15:00 property local approximated safely via UTC comparison window
  const checkInDate = new Date(`${params.checkIn}T15:00:00Z`);
  const hoursUntilCheckIn = (checkInDate.getTime() - now.getTime()) / (1000 * 60 * 60);
  const freeEligible =
    params.ratePlan.refundable && hoursUntilCheckIn >= params.ratePlan.freeCancelHours;

  if (freeEligible) {
    return {
      cancellationFeeCents: 0,
      refundCents: params.totalCents,
      freeCancellationEligible: true,
    };
  }

  const penaltyPercent = params.ratePlan.refundable
    ? params.ratePlan.penaltyPercent
    : 100;
  const cancellationFeeCents = Math.round((params.totalCents * penaltyPercent) / 100);
  const refundCents = Math.max(0, params.totalCents - cancellationFeeCents);

  return {
    cancellationFeeCents,
    refundCents,
    freeCancellationEligible: false,
  };
}

export function rankPropertiesLocal(
  items: Array<{
    property: PropertyRecord;
    minPriceCents: number;
    availableRooms: number;
  }>,
  sortBy: "recommended" | "price_asc" | "price_desc" | "rating" = "recommended"
) {
  const scored = items.map((item) => {
    // Documented transparent ranking score: 45% rating, 30% availability depth, 25% value
    const ratingNorm = item.property.reviewScore / 5.0;
    const availNorm = Math.min(item.availableRooms, 8) / 8.0;
    const valueNorm = Math.max(0, 1 - item.minPriceCents / 90_000);
    const score = Number((0.45 * ratingNorm + 0.3 * availNorm + 0.25 * valueNorm).toFixed(4));
    return { ...item, rankScore: score };
  });

  if (sortBy === "price_asc") {
    return scored.sort((a, b) => a.minPriceCents - b.minPriceCents);
  }
  if (sortBy === "price_desc") {
    return scored.sort((a, b) => b.minPriceCents - a.minPriceCents);
  }
  if (sortBy === "rating") {
    return scored.sort((a, b) => b.property.reviewScore - a.property.reviewScore);
  }
  return scored.sort((a, b) => b.rankScore - a.rankScore);
}
