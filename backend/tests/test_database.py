from datetime import timedelta

from app.database import (
    count_all_events,
    fetch_events_slice,
    fetch_logs,
    fetch_services,
    insert_events,
)
from app.schemas import normalize_utc_iso
from tests.helpers import BASE_TS, make_event

T0 = BASE_TS
T1 = BASE_TS + timedelta(minutes=1)
T2 = BASE_TS + timedelta(minutes=2)


def _iso(value) -> str:  # noqa: ANN001 - small test helper
    return normalize_utc_iso(value)


def test_insert_events_returns_number_of_rows() -> None:
    assert insert_events([make_event(timestamp=T0), make_event(timestamp=T1)]) == 2
    assert count_all_events() == 2


def test_insert_empty_list_is_a_noop() -> None:
    assert insert_events([]) == 0
    assert count_all_events() == 0


def test_insert_events_normalizes_timestamps() -> None:
    insert_events([make_event(timestamp=T0)])
    rows = fetch_events_slice(_iso(T0), _iso(T0))
    assert len(rows) == 1
    assert rows[0]["timestamp"] == _iso(T0)


def test_fetch_events_slice_is_inclusive_and_sorted_ascending() -> None:
    insert_events(
        [
            make_event(timestamp=T2, trace_id="tr-2"),
            make_event(timestamp=T0, trace_id="tr-0"),
            make_event(timestamp=T1, trace_id="tr-1"),
        ]
    )

    rows = fetch_events_slice(_iso(T0), _iso(T2))

    assert [row["trace_id"] for row in rows] == ["tr-0", "tr-1", "tr-2"]


def test_fetch_events_slice_respects_time_bounds() -> None:
    insert_events([make_event(timestamp=T0), make_event(timestamp=T2)])

    rows = fetch_events_slice(_iso(T0), _iso(T1))

    assert len(rows) == 1
    assert rows[0]["timestamp"] == _iso(T0)


def test_fetch_events_slice_filters_by_service() -> None:
    insert_events(
        [
            make_event(timestamp=T0, service="auth-service"),
            make_event(timestamp=T1, service="catalog-service"),
        ]
    )

    rows = fetch_events_slice(_iso(T0), _iso(T2), service="catalog-service")
    assert [row["service"] for row in rows] == ["catalog-service"]

    all_rows = fetch_events_slice(_iso(T0), _iso(T2), service="all")
    assert len(all_rows) == 2


def test_fetch_services_returns_distinct_sorted_names() -> None:
    insert_events(
        [
            make_event(timestamp=T0, service="catalog-service"),
            make_event(timestamp=T0, service="auth-service"),
            make_event(timestamp=T1, service="catalog-service"),
        ]
    )

    assert fetch_services() == ["auth-service", "catalog-service"]


def test_fetch_logs_returns_total_and_newest_first() -> None:
    insert_events(
        [
            make_event(timestamp=T0, trace_id="tr-oldest"),
            make_event(timestamp=T2, trace_id="tr-newest"),
            make_event(timestamp=T1, trace_id="tr-middle"),
        ]
    )

    total, items = fetch_logs(_iso(T0), _iso(T2))

    assert total == 3
    assert [item["trace_id"] for item in items] == ["tr-newest", "tr-middle", "tr-oldest"]


def test_fetch_logs_paginates_without_changing_total() -> None:
    insert_events(
        [
            make_event(timestamp=T0 + timedelta(seconds=offset), trace_id=f"tr-{offset}")
            for offset in range(5)
        ]
    )

    total, page_two = fetch_logs(_iso(T0), _iso(T2), page=2, page_size=2)

    assert total == 5
    assert [item["trace_id"] for item in page_two] == ["tr-2", "tr-1"]


def test_fetch_logs_filters_by_service_and_status_classes() -> None:
    insert_events(
        [
            make_event(timestamp=T0, service="auth-service", status_code=200, trace_id="tr-2xx"),
            make_event(timestamp=T1, service="auth-service", status_code=404, trace_id="tr-4xx"),
            make_event(timestamp=T2, service="catalog-service", status_code=503, trace_id="tr-5xx"),
        ]
    )

    assert fetch_logs(_iso(T0), _iso(T2), status_filter="2xx")[1][0]["trace_id"] == "tr-2xx"
    assert fetch_logs(_iso(T0), _iso(T2), status_filter="4xx")[1][0]["trace_id"] == "tr-4xx"
    assert fetch_logs(_iso(T0), _iso(T2), status_filter="5xx")[1][0]["trace_id"] == "tr-5xx"
    assert fetch_logs(_iso(T0), _iso(T2), status_filter="503")[1][0]["trace_id"] == "tr-5xx"
    assert fetch_logs(_iso(T0), _iso(T2), status_filter="all")[0] == 3

    total, catalog = fetch_logs(_iso(T0), _iso(T2), service="catalog-service")
    assert total == 1
    assert catalog[0]["trace_id"] == "tr-5xx"


def test_fetch_logs_filters_by_endpoint_and_trace_id_substring() -> None:
    insert_events(
        [
            make_event(timestamp=T0, endpoint="/api/v1/auth/login", trace_id="tr-aaaa"),
            make_event(timestamp=T1, endpoint="/api/v1/orders", trace_id="tr-bbbb"),
        ]
    )

    assert fetch_logs(_iso(T0), _iso(T2), endpoint_filter="login")[1][0]["trace_id"] == "tr-aaaa"
    assert fetch_logs(_iso(T0), _iso(T2), trace_id_filter="bbb")[1][0]["trace_id"] == "tr-bbbb"
    assert fetch_logs(_iso(T0), _iso(T2), endpoint_filter="   ")[0] == 2


def test_fetch_logs_treats_sql_metacharacters_as_literals() -> None:
    insert_events([make_event(timestamp=T0, endpoint="/api/v1/auth/login")])

    total, items = fetch_logs(_iso(T0), _iso(T2), endpoint_filter="' OR 1=1 --")

    assert total == 0
    assert items == []


def test_fetch_logs_returns_empty_slice_when_page_is_beyond_data() -> None:
    insert_events([make_event(timestamp=T0)])

    total, items = fetch_logs(_iso(T0), _iso(T2), page=99, page_size=5)

    assert total == 1
    assert items == []
