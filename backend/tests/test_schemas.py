from datetime import datetime, timedelta, timezone

import pytest
from pydantic import ValidationError

from app.schemas import EventBatchIn, EventIn, normalize_utc_iso
from tests.helpers import make_event


def test_method_is_trimmed_and_uppercased() -> None:
    assert make_event(method="  post ").method == "POST"


def test_required_strings_are_trimmed() -> None:
    event = make_event(service=" auth-service ", endpoint=" /api/x ", trace_id=" tr-1 ")
    assert event.service == "auth-service"
    assert event.endpoint == "/api/x"
    assert event.trace_id == "tr-1"


def test_error_message_is_optional() -> None:
    assert make_event().error_message is None
    assert make_event(error_message="boom").error_message == "boom"


@pytest.mark.parametrize("status_code", [100, 599])
def test_status_code_boundaries_are_accepted(status_code: int) -> None:
    assert make_event(status_code=status_code).status_code == status_code


@pytest.mark.parametrize("status_code", [99, 600, 0, -1])
def test_status_code_out_of_range_is_rejected(status_code: int) -> None:
    with pytest.raises(ValidationError):
        make_event(status_code=status_code)


@pytest.mark.parametrize("duration_ms", [0.0, 600000.0])
def test_duration_boundaries_are_accepted(duration_ms: float) -> None:
    assert make_event(duration_ms=duration_ms).duration_ms == duration_ms


@pytest.mark.parametrize("duration_ms", [-0.1, 600000.1, -100.0])
def test_duration_out_of_range_is_rejected(duration_ms: float) -> None:
    with pytest.raises(ValidationError):
        make_event(duration_ms=duration_ms)


@pytest.mark.parametrize("field", ["service", "endpoint", "method", "trace_id"])
def test_blank_required_strings_are_rejected(field: str) -> None:
    with pytest.raises(ValidationError):
        make_event(**{field: "   "})


@pytest.mark.parametrize(
    ("field", "value"),
    [
        ("service", "s" * 101),
        ("endpoint", "/" + "e" * 255),
        ("method", "M" * 17),
        ("trace_id", "t" * 129),
        ("error_message", "e" * 1001),
    ],
)
def test_field_max_lengths_are_enforced(field: str, value: str) -> None:
    with pytest.raises(ValidationError):
        make_event(**{field: value})


def test_timestamp_accepts_iso_string_and_normalizes_to_utc() -> None:
    event = EventIn(
        **{
            **make_event().model_dump(),
            "timestamp": "2026-01-01T14:30:00+02:00",
        }
    )
    assert event.timestamp == datetime(2026, 1, 1, 12, 30, tzinfo=timezone.utc)


def test_normalize_utc_iso_treats_naive_datetimes_as_utc() -> None:
    naive = datetime(2026, 1, 1, 12, 0, 0, 123456)
    assert normalize_utc_iso(naive) == "2026-01-01T12:00:00.123456Z"


def test_normalize_utc_iso_converts_aware_datetimes() -> None:
    aware = datetime(2026, 1, 1, 14, 0, 0, tzinfo=timezone(timedelta(hours=2)))
    assert normalize_utc_iso(aware) == "2026-01-01T12:00:00.000000Z"


def test_batch_requires_at_least_one_event() -> None:
    with pytest.raises(ValidationError):
        EventBatchIn(events=[])


def test_batch_accepts_the_documented_maximum() -> None:
    batch = EventBatchIn(events=[make_event() for _ in range(5000)])
    assert len(batch.events) == 5000


def test_batch_rejects_more_than_the_documented_maximum() -> None:
    with pytest.raises(ValidationError):
        EventBatchIn(events=[make_event() for _ in range(5001)])
