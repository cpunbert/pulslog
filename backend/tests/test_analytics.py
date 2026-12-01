from datetime import datetime, timedelta, timezone

import pytest

from app.analytics import (
    ERROR_RATE_THRESHOLD,
    MIN_EVENTS_FOR_ANOMALY,
    P95_ABSOLUTE_THRESHOLD_MS,
    compute_endpoint_rankings,
    compute_metrics,
    resolve_window_bounds,
)
from tests.helpers import BASE_TS, make_row

START = BASE_TS
END = BASE_TS + timedelta(hours=1)


def _bucket(response, label: str):  # noqa: ANN001, ANN202 - test helper
    return next(bucket for bucket in response.buckets if bucket.bucket == label)


@pytest.mark.parametrize(
    ("window", "duration", "freq", "bucket_seconds", "label", "expected_buckets"),
    [
        ("15m", timedelta(minutes=15), "15s", 15, "15s", 61),
        ("1h", timedelta(hours=1), "1min", 60, "1m", 61),
        ("6h", timedelta(hours=6), "5min", 300, "5m", 73),
        ("24h", timedelta(hours=24), "15min", 900, "15m", 97),
    ],
)
def test_resolve_window_bounds(
    window: str,
    duration: timedelta,
    freq: str,
    bucket_seconds: int,
    label: str,
    expected_buckets: int,
) -> None:
    start, end, resolved_freq, resolved_seconds, resolved_label = resolve_window_bounds(window)

    assert end - start == duration
    assert resolved_freq == freq
    assert resolved_seconds == bucket_seconds
    assert resolved_label == label
    assert len(compute_metrics([], window, start, end).buckets) == expected_buckets


def test_resolve_window_bounds_converts_naive_now_to_utc() -> None:
    now = datetime(2026, 1, 1, 12, 0, 0)
    _, end, _, _, _ = resolve_window_bounds("1h", now=now)
    assert end == datetime(2026, 1, 1, 12, 0, 0, tzinfo=timezone.utc)


def test_compute_metrics_without_rows_returns_zeroed_grid() -> None:
    response = compute_metrics([], "1h", START, END)

    assert response.window == "1h"
    assert response.bucket_size == "1m"
    assert response.service is None
    assert response.start_time == "2026-01-01T12:00:00.000000Z"
    assert response.end_time == "2026-01-01T13:00:00.000000Z"
    assert len(response.buckets) == 61
    assert all(bucket.event_count == 0 and not bucket.is_anomaly for bucket in response.buckets)
    assert response.kpi.model_dump() == {
        "total_events": 0,
        "avg_rps": 0.0,
        "p95_ms": 0.0,
        "error_rate": 0.0,
        "anomalies_count": 0,
    }


def test_compute_metrics_aggregates_buckets_and_percentiles() -> None:
    rows = [
        make_row(timestamp=START + timedelta(seconds=10), duration_ms=100.0, status_code=200),
        make_row(timestamp=START + timedelta(seconds=20), duration_ms=200.0, status_code=500),
        make_row(timestamp=START + timedelta(minutes=1, seconds=5), duration_ms=300.0, status_code=200),
    ]

    response = compute_metrics(rows, "1h", START, END)

    first = _bucket(response, "2026-01-01T12:00:00Z")
    assert first.event_count == 2
    assert first.count_2xx == 1
    assert first.count_4xx == 0
    assert first.count_5xx == 1
    assert first.p50_ms == 150.0
    assert first.p95_ms == 195.0
    assert first.p99_ms == 199.0
    assert first.error_rate == 0.5
    assert first.rps == 0.03

    second = _bucket(response, "2026-01-01T12:01:00Z")
    assert second.event_count == 1
    assert second.p50_ms == second.p95_ms == second.p99_ms == 300.0

    assert response.kpi.total_events == 3
    assert response.kpi.p95_ms == 290.0
    assert response.kpi.error_rate == 0.3333
    assert response.kpi.anomalies_count == 0


def test_compute_metrics_normalizes_service_name() -> None:
    assert compute_metrics([], "1h", START, END, service="all").service is None
    assert compute_metrics([], "1h", START, END, service=None).service is None
    assert compute_metrics([], "1h", START, END, service="auth-service").service == "auth-service"


def test_latency_anomaly_is_detected_above_absolute_threshold() -> None:
    rows = [
        make_row(timestamp=START + timedelta(seconds=i), duration_ms=duration)
        for i, duration in enumerate([100.0, 600.0, 700.0, 800.0])
    ]

    response = compute_metrics(rows, "1h", START, END)
    bucket = _bucket(response, "2026-01-01T12:00:00Z")

    assert bucket.p95_ms >= P95_ABSOLUTE_THRESHOLD_MS
    assert bucket.is_anomaly is True
    assert bucket.anomaly_reason is not None
    assert "p95" in bucket.anomaly_reason
    assert response.kpi.anomalies_count == 1


def test_error_wave_anomaly_is_detected_from_5xx_share() -> None:
    rows = [
        make_row(timestamp=START + timedelta(seconds=i), status_code=status)
        for i, status in enumerate([500, 500, 500, 200])
    ]

    response = compute_metrics(rows, "1h", START, END)
    bucket = _bucket(response, "2026-01-01T12:00:00Z")

    assert bucket.error_rate == 0.75
    assert bucket.error_rate >= ERROR_RATE_THRESHOLD
    assert bucket.is_anomaly is True
    assert bucket.anomaly_reason is not None
    assert "5xx" in bucket.anomaly_reason


def test_combined_latency_and_error_anomaly_uses_combined_reason() -> None:
    rows = [
        make_row(timestamp=START + timedelta(seconds=i), duration_ms=700.0, status_code=status)
        for i, status in enumerate([500, 500, 500, 200])
    ]

    bucket = _bucket(compute_metrics(rows, "1h", START, END), "2026-01-01T12:00:00Z")

    assert bucket.is_anomaly is True
    assert bucket.anomaly_reason is not None
    assert "p95" in bucket.anomaly_reason
    assert "5xx" in bucket.anomaly_reason


def test_low_volume_bucket_is_not_flagged_as_anomaly() -> None:
    rows = [
        make_row(timestamp=START + timedelta(seconds=i), duration_ms=1000.0)
        for i in range(MIN_EVENTS_FOR_ANOMALY - 1)
    ]

    bucket = _bucket(compute_metrics(rows, "1h", START, END), "2026-01-01T12:00:00Z")

    assert bucket.event_count == MIN_EVENTS_FOR_ANOMALY - 1
    assert bucket.is_anomaly is False
    assert bucket.anomaly_reason is None


def test_normal_traffic_is_not_flagged_as_anomaly() -> None:
    rows = [
        make_row(timestamp=START + timedelta(seconds=i), duration_ms=100.0 + i, status_code=200)
        for i in range(4)
    ]

    bucket = _bucket(compute_metrics(rows, "1h", START, END), "2026-01-01T12:00:00Z")

    assert bucket.is_anomaly is False
    assert bucket.anomaly_reason is None


def test_endpoint_rankings_are_sorted_and_limited() -> None:
    rows = [
        make_row(row_id=1, endpoint="/x", duration_ms=100.0, status_code=200),
        make_row(row_id=2, endpoint="/x", duration_ms=200.0, status_code=200),
        make_row(row_id=3, endpoint="/y", duration_ms=500.0, status_code=500),
        make_row(row_id=4, endpoint="/y", duration_ms=600.0, status_code=200),
    ]

    response = compute_endpoint_rankings(rows, "1h", limit=1)

    assert [item.endpoint for item in response.slowest] == ["/y"]
    slowest = response.slowest[0]
    assert slowest.request_count == 2
    assert slowest.avg_ms == 550.0
    assert slowest.p95_ms == 595.0
    assert slowest.p99_ms == 599.0
    assert slowest.error_count == 1
    assert slowest.error_rate == 0.5

    assert [item.endpoint for item in response.most_erroneous] == ["/y"]

    full = compute_endpoint_rankings(rows, "1h", limit=2)
    assert [item.endpoint for item in full.slowest] == ["/y", "/x"]
    assert [item.endpoint for item in full.most_erroneous] == ["/y", "/x"]


def test_endpoint_rankings_without_rows_are_empty() -> None:
    response = compute_endpoint_rankings([], "1h", service="auth-service")

    assert response.service == "auth-service"
    assert response.slowest == []
    assert response.most_erroneous == []
