import asyncio
from datetime import datetime, timedelta, timezone

from app.database import count_all_events, insert_events
from app.generator import (
    SERVICE_CATALOG,
    generate_live_batch,
    run_background_generator,
    seed_initial_data_if_empty,
)
from app.schemas import EventIn
from tests.helpers import make_event

SERVICES = {service for service, _, _, _ in SERVICE_CATALOG}


def test_generate_live_batch_returns_valid_events() -> None:
    now = datetime.now(timezone.utc)

    events = generate_live_batch(batch_size=25, now=now)

    assert len(events) == 25
    assert all(isinstance(event, EventIn) for event in events)
    for event in events:
        assert event.service in SERVICES
        assert 100 <= event.status_code <= 599
        assert event.duration_ms >= 0
        assert event.trace_id.startswith("tr-")
        assert now - timedelta(seconds=5) <= event.timestamp <= now


def test_generate_live_batch_honours_requested_size() -> None:
    assert len(generate_live_batch(batch_size=1)) == 1
    assert len(generate_live_batch(batch_size=40)) == 40


def test_seed_is_skipped_when_database_already_has_events(monkeypatch) -> None:
    insert_events([make_event()])
    monkeypatch.setenv("SEED_EVENTS_COUNT", "50")

    assert seed_initial_data_if_empty() == 0
    assert count_all_events() == 1


def test_seed_populates_an_empty_database(monkeypatch) -> None:
    monkeypatch.setenv("SEED_EVENTS_COUNT", "40")

    assert seed_initial_data_if_empty() == 40
    assert count_all_events() == 40


def test_background_generator_exits_immediately_when_stopped() -> None:
    stop_event = asyncio.Event()
    stop_event.set()

    asyncio.run(asyncio.wait_for(run_background_generator(stop_event), timeout=1.0))

    assert count_all_events() == 0
