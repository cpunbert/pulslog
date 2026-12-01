from datetime import datetime, timezone
from typing import Any

from app.schemas import EventIn, normalize_utc_iso

BASE_TS = datetime(2026, 1, 1, 12, 0, 0, tzinfo=timezone.utc)


def make_event(**overrides: Any) -> EventIn:
    """Build a valid event, allowing individual fields to be overridden."""
    values: dict[str, Any] = {
        "timestamp": BASE_TS,
        "service": "auth-service",
        "endpoint": "/api/v1/auth/login",
        "method": "GET",
        "status_code": 200,
        "duration_ms": 120.0,
        "trace_id": "tr-0000000000000001",
        "error_message": None,
    }
    values.update(overrides)
    return EventIn(**values)


def make_row(*, row_id: int = 1, **overrides: Any) -> dict[str, Any]:
    """Build a database-shaped row dict for analytics/DB-facing tests."""
    event = make_event(**overrides)
    row = event.model_dump()
    row["timestamp"] = normalize_utc_iso(event.timestamp)
    row["id"] = row_id
    return row
