import json
import os
import socket
import subprocess
import sys
import time
from datetime import datetime, timedelta, timezone
from pathlib import Path

import httpx
import pytest
from fastapi.testclient import TestClient

from app.schemas import EventIn
from tests.helpers import make_event

BACKEND_DIR = Path(__file__).resolve().parents[1]


def _free_port() -> int:
    with socket.socket(socket.AF_INET, socket.SOCK_STREAM) as sock:
        sock.bind(("127.0.0.1", 0))
        return int(sock.getsockname()[1])


@pytest.fixture(scope="module")
def live_server() -> str:
    """Run the real ASGI app so SSE streaming can be read incrementally."""
    port = _free_port()
    process = subprocess.Popen(
        [
            sys.executable,
            "-m",
            "uvicorn",
            "app.main:app",
            "--host",
            "127.0.0.1",
            "--port",
            str(port),
            "--log-level",
            "warning",
        ],
        cwd=BACKEND_DIR,
        env=os.environ.copy(),
        stdout=subprocess.DEVNULL,
        stderr=subprocess.DEVNULL,
    )
    base_url = f"http://127.0.0.1:{port}"
    try:
        deadline = time.monotonic() + 15
        while time.monotonic() < deadline:
            if process.poll() is not None:
                raise RuntimeError("uvicorn exited during startup")
            try:
                if httpx.get(f"{base_url}/api/health", timeout=0.5).status_code == 200:
                    break
            except httpx.HTTPError:
                time.sleep(0.1)
        else:
            raise RuntimeError("uvicorn did not become ready in time")
        yield base_url
    finally:
        process.terminate()
        try:
            process.wait(timeout=5)
        except subprocess.TimeoutExpired:
            process.kill()
            process.wait()


def _payload(event: EventIn) -> dict:
    return event.model_dump(mode="json")


def _recent(offset_seconds: int = 5, **overrides) -> EventIn:  # noqa: ANN003
    return make_event(
        timestamp=datetime.now(timezone.utc) - timedelta(seconds=offset_seconds),
        **overrides,
    )


def test_root_describes_the_api(client: TestClient) -> None:
    response = client.get("/")

    assert response.status_code == 200
    body = response.json()
    assert body["service"] == "PulsLog API"
    assert "POST /api/events" in body["endpoints"]


def test_health_reports_stored_event_count(client: TestClient) -> None:
    assert client.get("/api/health").json() == {"status": "ok", "total_events": 0}

    client.post("/api/events", json=_payload(make_event()))

    assert client.get("/api/health").json()["total_events"] == 1


def test_ingest_accepts_a_single_event(client: TestClient) -> None:
    response = client.post("/api/events", json=_payload(_recent()))

    assert response.status_code == 201
    assert response.json() == {"accepted": 1}
    assert client.get("/api/health").json()["total_events"] == 1


def test_ingest_accepts_a_bare_list(client: TestClient) -> None:
    response = client.post(
        "/api/events",
        json=[_payload(_recent()), _payload(_recent())],
    )

    assert response.status_code == 201
    assert response.json() == {"accepted": 2}


def test_ingest_accepts_a_batch_envelope(client: TestClient) -> None:
    response = client.post(
        "/api/events",
        json={"events": [_payload(_recent()), _payload(_recent()), _payload(_recent())]},
    )

    assert response.status_code == 201
    assert response.json() == {"accepted": 3}


def test_ingest_rejects_invalid_events_without_storing_them(client: TestClient) -> None:
    invalid = _payload(_recent())
    invalid["status_code"] = 99

    response = client.post("/api/events", json=invalid)

    assert response.status_code == 422
    assert client.get("/api/health").json()["total_events"] == 0


def test_ingest_rejects_empty_batch_envelope(client: TestClient) -> None:
    response = client.post("/api/events", json={"events": []})
    assert response.status_code == 422


def test_ingest_rejects_missing_required_fields(client: TestClient) -> None:
    payload = _payload(_recent())
    del payload["trace_id"]

    response = client.post("/api/events", json=payload)

    assert response.status_code == 422


def test_services_lists_ingested_services(client: TestClient) -> None:
    client.post(
        "/api/events",
        json=[
            _payload(_recent(service="catalog-service")),
            _payload(_recent(service="auth-service")),
            _payload(_recent(service="catalog-service")),
        ],
    )

    response = client.get("/api/services")

    assert response.status_code == 200
    assert response.json() == {"services": ["auth-service", "catalog-service"]}


def test_metrics_reports_events_inside_the_window(client: TestClient) -> None:
    client.post("/api/events", json=_payload(_recent(status_code=200)))

    response = client.get("/api/metrics", params={"window": "15m"})

    assert response.status_code == 200
    body = response.json()
    assert body["window"] == "15m"
    assert body["bucket_size"] == "15s"
    assert body["kpi"]["total_events"] == 1
    assert sum(bucket["event_count"] for bucket in body["buckets"]) == 1
    assert sum(bucket["count_2xx"] for bucket in body["buckets"]) == 1


def test_metrics_filters_by_service_and_accepts_all(client: TestClient) -> None:
    client.post(
        "/api/events",
        json=[
            _payload(_recent(service="auth-service")),
            _payload(_recent(service="catalog-service")),
        ],
    )

    filtered = client.get("/api/metrics", params={"window": "1h", "service": "auth-service"})
    all_services = client.get("/api/metrics", params={"window": "1h", "service": "all"})

    assert filtered.status_code == 200
    assert filtered.json()["service"] == "auth-service"
    assert filtered.json()["kpi"]["total_events"] == 1
    assert all_services.json()["service"] is None
    assert all_services.json()["kpi"]["total_events"] == 2


def test_metrics_rejects_unknown_window(client: TestClient) -> None:
    assert client.get("/api/metrics", params={"window": "2h"}).status_code == 422


def test_endpoints_returns_slowest_endpoint(client: TestClient) -> None:
    client.post(
        "/api/events",
        json=[
            _payload(_recent(endpoint="/api/slow", duration_ms=300.0)),
            _payload(_recent(endpoint="/api/slow", duration_ms=100.0)),
            _payload(_recent(endpoint="/api/fast", duration_ms=10.0)),
        ],
    )

    response = client.get("/api/endpoints", params={"window": "1h"})

    assert response.status_code == 200
    body = response.json()
    assert body["slowest"][0]["endpoint"] == "/api/slow"
    assert body["slowest"][0]["request_count"] == 2


def test_endpoints_rejects_limit_out_of_range(client: TestClient) -> None:
    assert client.get("/api/endpoints", params={"limit": 0}).status_code == 422
    assert client.get("/api/endpoints", params={"limit": 51}).status_code == 422


def test_logs_returns_paginated_newest_first(client: TestClient) -> None:
    events = [_recent(offset_seconds=offset, trace_id=f"tr-{offset}") for offset in range(6)]
    client.post("/api/events", json=[_payload(event) for event in events])

    response = client.get("/api/logs", params={"window": "1h", "page": 1, "page_size": 5})

    assert response.status_code == 200
    body = response.json()
    assert body["total"] == 6
    assert body["page"] == 1
    assert body["page_size"] == 5
    assert len(body["items"]) == 5
    assert body["items"][0]["trace_id"] == "tr-0"

    second_page = client.get("/api/logs", params={"window": "1h", "page": 2, "page_size": 5})
    assert len(second_page.json()["items"]) == 1
    assert second_page.json()["items"][0]["trace_id"] == "tr-5"


def test_logs_filters_by_status_endpoint_and_trace(client: TestClient) -> None:
    client.post(
        "/api/events",
        json=[
            _payload(_recent(status_code=503, endpoint="/api/pay", trace_id="tr-error")),
            _payload(_recent(status_code=200, endpoint="/api/orders", trace_id="tr-ok")),
        ],
    )

    by_status = client.get("/api/logs", params={"status": "5xx"}).json()
    by_endpoint = client.get("/api/logs", params={"endpoint": "pay"}).json()
    by_trace = client.get("/api/logs", params={"trace_id": "ok"}).json()

    assert [item["trace_id"] for item in by_status["items"]] == ["tr-error"]
    assert [item["trace_id"] for item in by_endpoint["items"]] == ["tr-error"]
    assert [item["trace_id"] for item in by_trace["items"]] == ["tr-ok"]


def test_logs_respects_explicit_time_range(client: TestClient) -> None:
    now = datetime.now(timezone.utc)
    client.post(
        "/api/events",
        json=[
            _payload(make_event(timestamp=now - timedelta(hours=2), trace_id="tr-old")),
            _payload(make_event(timestamp=now - timedelta(seconds=30), trace_id="tr-new")),
        ],
    )

    response = client.get(
        "/api/logs",
        params={
            "start": (now - timedelta(minutes=5)).isoformat(),
            "end": now.isoformat(),
        },
    )

    assert [item["trace_id"] for item in response.json()["items"]] == ["tr-new"]


def test_logs_rejects_invalid_pagination(client: TestClient) -> None:
    assert client.get("/api/logs", params={"page": 0}).status_code == 422
    assert client.get("/api/logs", params={"page_size": 4}).status_code == 422
    assert client.get("/api/logs", params={"page_size": 101}).status_code == 422


def test_stream_emits_metrics_update_frame(live_server: str) -> None:
    timeout = httpx.Timeout(5.0, read=5.0)
    with httpx.Client(base_url=live_server, timeout=timeout) as client:
        with client.stream("GET", "/api/stream", params={"window": "15m"}) as response:
            assert response.status_code == 200
            assert response.headers["content-type"].startswith("text/event-stream")

            event_name = None
            payload = None
            for line in response.iter_lines():
                if line.startswith("event: "):
                    event_name = line.removeprefix("event: ")
                elif line.startswith("data: "):
                    payload = json.loads(line.removeprefix("data: "))
                    break

    assert event_name == "metrics_update"
    assert payload is not None
    assert payload["metrics"]["window"] == "15m"
    assert "endpoints" in payload
    assert "timestamp" in payload
