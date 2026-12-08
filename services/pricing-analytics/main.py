"""
TripSphere FastAPI Pricing Engine & Search/Recommendation Service (Assessments 05 & 06).
Uses exact integer cents and Decimal arithmetic to eliminate floating-point drift.
"""
from datetime import date, datetime, timedelta, timezone
from decimal import Decimal, ROUND_HALF_UP
from typing import List, Literal, Optional
from fastapi import FastAPI, HTTPException
from pydantic import BaseModel, Field, model_validator

app = FastAPI(
    title="TripSphere Pricing & Search Analytics Service",
    version="1.0.0",
    description="Deterministic hotel pricing engine and weighted property ranking service.",
)

BPS_DIVISOR = Decimal("10000")
BPS_DOUBLE_DIVISOR = Decimal("100000000")


def round_cents(val: Decimal) -> int:
    return int(val.quantize(Decimal("1"), rounding=ROUND_HALF_UP))


def enumerate_stay_dates(check_in: date, check_out: date) -> List[date]:
    if check_out <= check_in:
        raise ValueError("check_out must be strictly after check_in")
    nights = (check_out - check_in).days
    if nights > 60:
        raise ValueError("Stay duration cannot exceed 60 nights")
    return [check_in + timedelta(days=offset) for offset in range(nights)]


def seasonal_multiplier_for_date(stay_date: date, base_seasonal_bps: int) -> int:
    month = stay_date.month
    base = Decimal(base_seasonal_bps)
    if month in (7, 8, 12):
        return round_cents(base * Decimal("1.12"))
    if month in (1, 2, 11):
        return round_cents(base * Decimal("0.92"))
    return base_seasonal_bps


class PricingRequest(BaseModel):
    base_price_cents: int = Field(..., gt=0, le=5_000_000)
    currency: str = Field(default="USD", min_length=3, max_length=3)
    check_in: date
    check_out: date
    rooms_count: int = Field(default=1, ge=1, le=10)
    guests_count: int = Field(default=2, ge=1, le=20)
    seasonal_multiplier_bps: int = Field(default=10000, ge=5000, le=30000)
    weekend_multiplier_bps: int = Field(default=11200, ge=8000, le=25000)
    long_stay_discount_bps: int = Field(default=1000, ge=0, le=5000)
    tax_rate_bps: int = Field(default=1200, ge=0, le=4000)

    @model_validator(mode="after")
    def validate_dates(self):
        if self.check_out <= self.check_in:
            raise ValueError("check_out must be strictly after check_in")
        return self


class NightlyLine(BaseModel):
    date: str
    is_weekend: bool
    base_cents: int
    seasonal_cents: int
    occupancy_multiplier_bps: int
    nightly_cents: int


class PricingResponse(BaseModel):
    nights: int
    rooms_count: int
    guests_count: int
    currency: str
    nightly_lines: List[NightlyLine]
    subtotal_cents: int
    occupancy_surcharge_cents: int
    long_stay_discount_cents: int
    tax_cents: int
    total_cents: int


class CancellationRequest(BaseModel):
    total_cents: int = Field(..., ge=0)
    refundable: bool = True
    free_cancel_hours: int = Field(default=48, ge=0)
    penalty_percent: int = Field(default=25, ge=0, le=100)
    check_in: date
    current_utc: Optional[datetime] = None


class PropertyCandidate(BaseModel):
    property_id: str
    name: str
    city: str
    review_score: float = Field(..., ge=0.0, le=5.0)
    available_rooms: int = Field(..., ge=0)
    min_price_cents: int = Field(..., gt=0)


class RankRequest(BaseModel):
    candidates: List[PropertyCandidate]
    sort_by: Literal["recommended", "price_asc", "price_desc", "rating"] = "recommended"


@app.get("/health")
def health():
    return {"ok": True, "service": "tripsphere-pricing-analytics", "precision": "decimal-cents"}


@app.post("/api/pricing/calculate", response_model=PricingResponse)
def calculate_pricing(req: PricingRequest):
    try:
        dates = enumerate_stay_dates(req.check_in, req.check_out)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc))

    guests_per_room = (req.guests_count + req.rooms_count - 1) // req.rooms_count
    extra_guests = max(0, guests_per_room - 2)
    occupancy_bps = 10000 + extra_guests * 1500

    subtotal_cents = 0
    surcharge_cents = 0
    lines: List[NightlyLine] = []

    for d in dates:
        # Python weekday(): Monday=0 .. Friday=4, Saturday=5, Sunday=6
        is_weekend = d.weekday() in (4, 5)
        season_bps = seasonal_multiplier_for_date(d, req.seasonal_multiplier_bps)
        wknd_bps = req.weekend_multiplier_bps if is_weekend else 10000

        base_plus_season = round_cents(
            (Decimal(req.base_price_cents) * Decimal(season_bps) * Decimal(wknd_bps))
            / BPS_DOUBLE_DIVISOR
        )
        with_occ = round_cents(
            (Decimal(base_plus_season) * Decimal(occupancy_bps)) / BPS_DIVISOR
        )
        nightly_all = with_occ * req.rooms_count
        base_all = base_plus_season * req.rooms_count

        subtotal_cents += base_all
        surcharge_cents += nightly_all - base_all
        lines.append(
            NightlyLine(
                date=d.isoformat(),
                is_weekend=is_weekend,
                base_cents=req.base_price_cents,
                seasonal_cents=base_plus_season,
                occupancy_multiplier_bps=occupancy_bps,
                nightly_cents=nightly_all,
            )
        )

    gross = subtotal_cents + surcharge_cents
    discount_cents = (
        round_cents((Decimal(gross) * Decimal(req.long_stay_discount_bps)) / BPS_DIVISOR)
        if len(dates) >= 4
        else 0
    )
    taxable = gross - discount_cents
    tax_cents = round_cents((Decimal(taxable) * Decimal(req.tax_rate_bps)) / BPS_DIVISOR)
    total_cents = taxable + tax_cents

    return PricingResponse(
        nights=len(dates),
        rooms_count=req.rooms_count,
        guests_count=req.guests_count,
        currency=req.currency.upper(),
        nightly_lines=lines,
        subtotal_cents=subtotal_cents,
        occupancy_surcharge_cents=surcharge_cents,
        long_stay_discount_cents=discount_cents,
        tax_cents=tax_cents,
        total_cents=total_cents,
    )


@app.post("/api/pricing/cancellation")
def calculate_cancellation(req: CancellationRequest):
    now = req.current_utc or datetime.now(timezone.utc)
    if now.tzinfo is None:
        now = now.replace(tzinfo=timezone.utc)
    check_in_dt = datetime(
        req.check_in.year, req.check_in.month, req.check_in.day, 15, 0, 0, tzinfo=timezone.utc
    )
    hours_left = (check_in_dt - now).total_seconds() / 3600.0
    free_eligible = req.refundable and hours_left >= req.free_cancel_hours

    if free_eligible:
        return {
            "free_cancellation_eligible": True,
            "cancellation_fee_cents": 0,
            "refund_cents": req.total_cents,
        }

    penalty_pct = req.penalty_percent if req.refundable else 100
    fee = round_cents((Decimal(req.total_cents) * Decimal(penalty_pct)) / Decimal("100"))
    refund = max(0, req.total_cents - fee)
    return {
        "free_cancellation_eligible": False,
        "cancellation_fee_cents": fee,
        "refund_cents": refund,
    }


@app.post("/api/search/rank")
def rank_properties(req: RankRequest):
    """
    Ranks candidate properties using documented weighted assumptions:
    - 45% normalized guest review score (review_score / 5.0)
    - 30% availability depth (min(available_rooms, 8) / 8.0)
    - 25% price value attractiveness (max(0, 1 - min_price_cents / 90000))
    """
    scored = []
    city_stats = {}

    for c in req.candidates:
        rating_norm = c.review_score / 5.0
        avail_norm = min(c.available_rooms, 8) / 8.0
        value_norm = max(0.0, 1.0 - (c.min_price_cents / 90000.0))
        score = round(0.45 * rating_norm + 0.30 * avail_norm + 0.25 * value_norm, 4)

        item = c.model_dump()
        item["rank_score"] = score
        scored.append(item)

        bucket = city_stats.setdefault(c.city, {"city": c.city, "properties": 0, "avg_price_cents": 0})
        prev_total = bucket["avg_price_cents"] * bucket["properties"]
        bucket["properties"] += 1
        bucket["avg_price_cents"] = round((prev_total + c.min_price_cents) / bucket["properties"])

    if req.sort_by == "price_asc":
        scored.sort(key=lambda x: x["min_price_cents"])
    elif req.sort_by == "price_desc":
        scored.sort(key=lambda x: x["min_price_cents"], reverse=True)
    elif req.sort_by == "rating":
        scored.sort(key=lambda x: x["review_score"], reverse=True)
    else:
        scored.sort(key=lambda x: x["rank_score"], reverse=True)

    return {
        "ranked": scored,
        "ranking_assumptions": "0.45 * rating + 0.30 * availability + 0.25 * value",
        "destination_analytics": list(city_stats.values()),
    }
