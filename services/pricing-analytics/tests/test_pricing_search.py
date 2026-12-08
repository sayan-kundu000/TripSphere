from datetime import date, datetime, timezone
from fastapi.testclient import TestClient
from main import app

client = TestClient(app)


def test_health_endpoint():
    res = client.get("/health")
    assert res.status_code == 200
    assert res.json()["ok"] is True


def test_long_stay_and_peak_season_pricing_precision():
    res = client.post(
        "/api/pricing/calculate",
        json={
            "base_price_cents": 20000,
            "currency": "USD",
            "check_in": "2026-07-02",
            "check_out": "2026-07-06",
            "rooms_count": 1,
            "guests_count": 3,
            "seasonal_multiplier_bps": 10000,
            "weekend_multiplier_bps": 11000,
            "long_stay_discount_bps": 1000,
            "tax_rate_bps": 1200,
        },
    )
    assert res.status_code == 200
    body = res.json()
    assert body["nights"] == 4
    assert body["occupancy_surcharge_cents"] > 0
    assert body["long_stay_discount_cents"] > 0
    assert isinstance(body["total_cents"], int)


def test_invalid_date_range_rejected():
    res = client.post(
        "/api/pricing/calculate",
        json={
            "base_price_cents": 20000,
            "currency": "USD",
            "check_in": "2026-07-10",
            "check_out": "2026-07-10",
        },
    )
    assert res.status_code == 422


def test_cancellation_free_vs_late_penalty():
    free_res = client.post(
        "/api/pricing/cancellation",
        json={
            "total_cents": 100000,
            "refundable": True,
            "free_cancel_hours": 48,
            "penalty_percent": 25,
            "check_in": "2026-08-20",
            "current_utc": datetime(2026, 8, 10, 12, 0, tzinfo=timezone.utc).isoformat(),
        },
    )
    assert free_res.status_code == 200
    assert free_res.json()["free_cancellation_eligible"] is True
    assert free_res.json()["refund_cents"] == 100000

    late_res = client.post(
        "/api/pricing/cancellation",
        json={
            "total_cents": 100000,
            "refundable": True,
            "free_cancel_hours": 48,
            "penalty_percent": 25,
            "check_in": "2026-08-20",
            "current_utc": datetime(2026, 8, 19, 20, 0, tzinfo=timezone.utc).isoformat(),
        },
    )
    assert late_res.status_code == 200
    assert late_res.json()["free_cancellation_eligible"] is False
    assert late_res.json()["cancellation_fee_cents"] == 25000
    assert late_res.json()["refund_cents"] == 75000


def test_search_ranking_and_analytics():
    res = client.post(
        "/api/search/rank",
        json={
            "sort_by": "recommended",
            "candidates": [
                {
                    "property_id": "p1",
                    "name": "Budget Stay",
                    "city": "Lisbon",
                    "review_score": 4.2,
                    "available_rooms": 2,
                    "min_price_cents": 15000,
                },
                {
                    "property_id": "p2",
                    "name": "Luxury Skyline",
                    "city": "Tokyo",
                    "review_score": 4.9,
                    "available_rooms": 7,
                    "min_price_cents": 24000,
                },
            ],
        },
    )
    assert res.status_code == 200
    data = res.json()
    assert data["ranked"][0]["property_id"] == "p2"
    assert len(data["destination_analytics"]) == 2
