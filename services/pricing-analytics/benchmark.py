import time
from datetime import date
from main import PricingRequest, calculate_pricing


def run_benchmark(iterations: int = 1000):
    req = PricingRequest(
        base_price_cents=24000,
        currency="USD",
        check_in=date(2026, 7, 10),
        check_out=date(2026, 7, 15),
        rooms_count=2,
        guests_count=4,
    )
    t0 = time.perf_counter()
    last_res = None
    for _ in range(iterations):
        last_res = calculate_pricing(req)
    elapsed_ms = (time.perf_counter() - t0) * 1000.0
    print(
        f"Completed {iterations} deterministic 5-night Decimal quotes in {elapsed_ms:.2f} ms "
        f"({elapsed_ms / iterations:.4f} ms/quote). Sample total_cents={last_res.total_cents}"
    )


if __name__ == "__main__":
    run_benchmark()
