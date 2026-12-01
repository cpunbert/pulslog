import asyncio
import math
import os
import random
import uuid
from datetime import datetime, timedelta, timezone
from typing import Optional

from app.database import count_all_events, insert_events
from app.schemas import EventIn

SERVICE_CATALOG: list[tuple[str, str, str, float]] = [
    ("auth-service", "/api/v1/auth/login", "POST", 68.0),
    ("auth-service", "/api/v1/auth/refresh", "POST", 34.0),
    ("auth-service", "/api/v1/auth/me", "GET", 22.0),
    ("checkout-api", "/api/v1/checkout/confirm", "POST", 145.0),
    ("checkout-api", "/api/v1/cart/items", "POST", 52.0),
    ("checkout-api", "/api/v1/orders", "GET", 84.0),
    ("catalog-service", "/api/v1/products", "GET", 48.0),
    ("catalog-service", "/api/v1/products/details", "GET", 39.0),
    ("payment-gateway", "/api/v1/payments/charge", "POST", 190.0),
    ("payment-gateway", "/api/v1/payments/webhook", "POST", 64.0),
    ("search-engine", "/api/v1/search/query", "GET", 76.0),
    ("search-engine", "/api/v1/search/suggest", "GET", 28.0),
]

ERROR_MESSAGES_4XX = [
    "Nieprawidłowy token autoryzacyjny (JWT wygasł)",
    "Brak wymaganego pola w żądaniu JSON",
    "Przekroczony limit zapytań klienta (429/400)",
    "Zasób nie został znaleziony dla podanego identyfikatora",
]

ERROR_MESSAGES_5XX = [
    "Przekroczenie limitu czasu połączenia z bazą PostgreSQL (timeout 1200ms)",
    "Błąd połączenia z zewnętrznym operatorem płatności (HTTP 502)",
    "Wyczerpana pula wątków roboczych upstream",
    "Nieoczekiwany wyjątek serializacji odpowiedzi (500)",
]


def _make_trace_id() -> str:
    return f"tr-{uuid.uuid4().hex[:16]}"


def _build_event(
    ts: datetime,
    service: str,
    endpoint: str,
    method: str,
    base_ms: float,
    force_spike: bool = False,
    force_error_5xx: bool = False,
) -> EventIn:
    if force_error_5xx:
        status_code = random.choice([500, 502, 503, 504])
        duration_ms = round(base_ms * random.uniform(2.2, 5.5) + random.uniform(180, 650), 1)
        error_message: Optional[str] = random.choice(ERROR_MESSAGES_5XX)
    elif force_spike:
        status_code = random.choices([200, 504], weights=[0.88, 0.12])[0]
        duration_ms = round(base_ms * random.uniform(4.2, 8.8) + random.uniform(320, 900), 1)
        error_message = (
            "Przekroczony czas oczekiwania na odpowiedź serwisu podrzędnego"
            if status_code >= 500
            else None
        )
    else:
        roll = random.random()
        if roll < 0.945:
            status_code = random.choices([200, 201, 204], weights=[0.78, 0.16, 0.06])[0]
            duration_ms = round(max(6.0, random.lognormvariate(math.log(base_ms), 0.35)), 1)
            error_message = None
        elif roll < 0.985:
            status_code = random.choices([400, 401, 404, 422], weights=[0.35, 0.25, 0.25, 0.15])[0]
            duration_ms = round(max(8.0, base_ms * random.uniform(0.45, 0.95)), 1)
            error_message = random.choice(ERROR_MESSAGES_4XX)
        else:
            status_code = random.choices([500, 502, 503], weights=[0.5, 0.3, 0.2])[0]
            duration_ms = round(base_ms * random.uniform(2.0, 4.2), 1)
            error_message = random.choice(ERROR_MESSAGES_5XX)

    return EventIn(
        timestamp=ts,
        service=service,
        endpoint=endpoint,
        method=method,
        status_code=status_code,
        duration_ms=duration_ms,
        trace_id=_make_trace_id(),
        error_message=error_message,
    )


def generate_live_batch(
    batch_size: int = 12,
    now: Optional[datetime] = None,
) -> list[EventIn]:
    ref_now = now or datetime.now(timezone.utc)
    # 6% szans na mikro-incydent w generowanym ruchu w tle
    incident_roll = random.random()
    is_spike = incident_roll < 0.035
    is_error_wave = 0.035 <= incident_roll < 0.06
    target_service = random.choice(["payment-gateway", "checkout-api", "search-engine"])

    events: list[EventIn] = []
    for _ in range(batch_size):
        service, endpoint, method, base_ms = random.choice(SERVICE_CATALOG)
        jitter = timedelta(seconds=random.uniform(0, 4.5))
        ts = ref_now - jitter
        hit_target = service == target_service
        events.append(
            _build_event(
                ts=ts,
                service=service,
                endpoint=endpoint,
                method=method,
                base_ms=base_ms,
                force_spike=is_spike and hit_target,
                force_error_5xx=is_error_wave and hit_target,
            )
        )
    return events


def seed_initial_data_if_empty() -> int:
    existing = count_all_events()
    if existing > 0:
        return 0

    total_target = int(os.getenv("SEED_EVENTS_COUNT", "5000"))
    now = datetime.now(timezone.utc)
    start_24h = now - timedelta(hours=24)

    # 4 historyczne okna anomalii rozłożone na ostatnie 24h (w tym jedno w ostatnich 12 minutach)
    anomaly_windows = [
        (now - timedelta(hours=18, minutes=20), timedelta(minutes=18), "payment-gateway", "error"),
        (now - timedelta(hours=10, minutes=45), timedelta(minutes=15), "search-engine", "spike"),
        (now - timedelta(hours=3, minutes=15), timedelta(minutes=12), "checkout-api", "spike"),
        (now - timedelta(minutes=8), timedelta(minutes=2), "payment-gateway", "error"),
    ]

    events: list[EventIn] = []
    # Większa gęstość w ostatniej godzinie, by wykresy 15m i 1h były bogate na start
    recent_count = min(total_target // 4, 1200)
    older_count = total_target - recent_count

    for i in range(older_count):
        progress = i / max(1, older_count - 1)
        # Krzywa dobowa ruchu + losowy szum
        ts = start_24h + timedelta(seconds=progress * (23 * 3600)) + timedelta(
            seconds=random.uniform(-45, 45)
        )
        ts = min(ts, now - timedelta(hours=1))
        service, endpoint, method, base_ms = random.choice(SERVICE_CATALOG)

        force_spike = False
        force_error = False
        for win_start, win_dur, win_svc, win_kind in anomaly_windows:
            if win_start <= ts <= (win_start + win_dur) and service == win_svc:
                if win_kind == "spike" and random.random() < 0.72:
                    force_spike = True
                elif win_kind == "error" and random.random() < 0.55:
                    force_error = True

        events.append(
            _build_event(
                ts=ts,
                service=service,
                endpoint=endpoint,
                method=method,
                base_ms=base_ms,
                force_spike=force_spike,
                force_error_5xx=force_error,
            )
        )

    hour_start = now - timedelta(hours=1)
    for i in range(recent_count):
        progress = i / max(1, recent_count - 1)
        ts = hour_start + timedelta(seconds=progress * 3600) + timedelta(
            seconds=random.uniform(-5, 5)
        )
        ts = min(ts, now)
        service, endpoint, method, base_ms = random.choice(SERVICE_CATALOG)

        force_spike = False
        force_error = False
        for win_start, win_dur, win_svc, win_kind in anomaly_windows:
            if win_start <= ts <= (win_start + win_dur) and service == win_svc:
                if win_kind == "spike" and random.random() < 0.75:
                    force_spike = True
                elif win_kind == "error" and random.random() < 0.58:
                    force_error = True

        events.append(
            _build_event(
                ts=ts,
                service=service,
                endpoint=endpoint,
                method=method,
                base_ms=base_ms,
                force_spike=force_spike,
                force_error_5xx=force_error,
            )
        )

    return insert_events(events)


async def run_background_generator(stop_event: asyncio.Event) -> None:
    interval = max(2, int(os.getenv("GENERATOR_INTERVAL_SECONDS", "5")))
    while not stop_event.is_set():
        try:
            await asyncio.wait_for(stop_event.wait(), timeout=interval)
            break
        except asyncio.TimeoutError:
            batch = generate_live_batch(batch_size=random.randint(8, 16))
            await asyncio.to_thread(insert_events, batch)
