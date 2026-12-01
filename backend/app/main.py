import asyncio
import json
import os
from contextlib import asynccontextmanager
from datetime import datetime, timezone
from typing import Optional, Union

from fastapi import Body, FastAPI, Query, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import StreamingResponse

from app.analytics import (
    compute_endpoint_rankings,
    compute_metrics,
    resolve_window_bounds,
)
from app.database import (
    count_all_events,
    fetch_events_slice,
    fetch_logs,
    fetch_services,
    init_db,
    insert_events,
)
from app.generator import run_background_generator, seed_initial_data_if_empty
from app.schemas import (
    AnomalyAlert,
    EndpointsResponse,
    EventBatchIn,
    EventIn,
    EventOut,
    IngestResponse,
    LogsResponse,
    MetricsResponse,
    WindowType,
    normalize_utc_iso,
)


@asynccontextmanager
async def lifespan(app: FastAPI):
    init_db()
    await asyncio.to_thread(seed_initial_data_if_empty)

    stop_event = asyncio.Event()
    generator_task: Optional[asyncio.Task] = None
    if os.getenv("ENABLE_GENERATOR", "true").lower() in ("1", "true", "yes"):
        generator_task = asyncio.create_task(run_background_generator(stop_event))

    try:
        yield
    finally:
        stop_event.set()
        if generator_task:
            generator_task.cancel()
            try:
                await generator_task
            except asyncio.CancelledError:
                pass


app = FastAPI(
    title="PulsLog API — Analizator logów i metryk wydajności",
    version="1.0.0",
    lifespan=lifespan,
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


@app.get("/")
async def root() -> dict[str, object]:
    return {
        "service": "PulsLog API",
        "dashboard_url": "http://localhost:3000",
        "docs": "/docs",
        "health": "/api/health",
        "endpoints": [
            "POST /api/events",
            "GET /api/metrics",
            "GET /api/endpoints",
            "GET /api/logs",
            "GET /api/services",
            "GET /api/stream",
        ],
    }


@app.get("/api/health")
async def health() -> dict[str, object]:
    total = await asyncio.to_thread(count_all_events)
    return {"status": "ok", "total_events": total}


@app.post("/api/events", response_model=IngestResponse, status_code=201)
async def ingest_events(
    payload: Union[EventBatchIn, list[EventIn], EventIn] = Body(...),
) -> IngestResponse:
    if isinstance(payload, EventBatchIn):
        events = payload.events
    elif isinstance(payload, list):
        events = payload
    else:
        events = [payload]

    accepted = await asyncio.to_thread(insert_events, events)
    return IngestResponse(accepted=accepted)


@app.get("/api/services")
async def get_services() -> dict[str, list[str]]:
    services = await asyncio.to_thread(fetch_services)
    return {"services": services}


@app.get("/api/metrics", response_model=MetricsResponse)
async def get_metrics(
    window: WindowType = Query("1h"),
    service: Optional[str] = Query(None),
) -> MetricsResponse:
    start_dt, end_dt, _, _, _ = resolve_window_bounds(window)
    rows = await asyncio.to_thread(
        fetch_events_slice,
        normalize_utc_iso(start_dt),
        normalize_utc_iso(end_dt),
        service,
    )
    return await asyncio.to_thread(
        compute_metrics,
        rows,
        window,
        start_dt,
        end_dt,
        service,
    )


@app.get("/api/endpoints", response_model=EndpointsResponse)
async def get_endpoints(
    window: WindowType = Query("1h"),
    service: Optional[str] = Query(None),
    limit: int = Query(8, ge=1, le=50),
) -> EndpointsResponse:
    start_dt, end_dt, _, _, _ = resolve_window_bounds(window)
    rows = await asyncio.to_thread(
        fetch_events_slice,
        normalize_utc_iso(start_dt),
        normalize_utc_iso(end_dt),
        service,
    )
    return await asyncio.to_thread(
        compute_endpoint_rankings,
        rows,
        window,
        service,
        limit,
    )


@app.get("/api/logs", response_model=LogsResponse)
async def get_logs(
    window: WindowType = Query("1h"),
    start: Optional[datetime] = Query(None),
    end: Optional[datetime] = Query(None),
    service: Optional[str] = Query(None),
    status: Optional[str] = Query(None),
    endpoint: Optional[str] = Query(None),
    trace_id: Optional[str] = Query(None),
    page: int = Query(1, ge=1),
    page_size: int = Query(25, ge=5, le=100),
) -> LogsResponse:
    win_start, win_end, _, _, _ = resolve_window_bounds(window)
    effective_start = start or win_start
    effective_end = end or win_end

    total, items = await asyncio.to_thread(
        fetch_logs,
        normalize_utc_iso(effective_start),
        normalize_utc_iso(effective_end),
        service,
        status,
        endpoint,
        trace_id,
        page,
        page_size,
    )

    return LogsResponse(
        total=total,
        page=page,
        page_size=page_size,
        items=[EventOut(**row) for row in items],
    )


@app.get("/api/stream")
async def stream_metrics(
    request: Request,
    window: WindowType = Query("1h"),
    service: Optional[str] = Query(None),
):
    async def event_generator():
        seen_anomaly_buckets: set[str] = set()
        first_cycle = True

        while not await request.is_disconnected():
            start_dt, end_dt, _, _, _ = resolve_window_bounds(window)
            rows = await asyncio.to_thread(
                fetch_events_slice,
                normalize_utc_iso(start_dt),
                normalize_utc_iso(end_dt),
                service,
            )
            metrics = await asyncio.to_thread(
                compute_metrics,
                rows,
                window,
                start_dt,
                end_dt,
                service,
            )
            endpoints = await asyncio.to_thread(
                compute_endpoint_rankings,
                rows,
                window,
                service,
                8,
            )

            payload = {
                "timestamp": datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ"),
                "metrics": metrics.model_dump(),
                "endpoints": endpoints.model_dump(),
            }
            yield f"event: metrics_update\ndata: {json.dumps(payload)}\n\n"

            anomalous = [b for b in metrics.buckets if b.is_anomaly]
            if first_cycle:
                # Zapisz dotychczasowe anomalie jako znane, aby alerty wypychać dla nowo wykrytych lub ostatnich 2
                for b in anomalous[:-2]:
                    seen_anomaly_buckets.add(b.bucket)
                first_cycle = False

            new_alerts: list[dict] = []
            for b in anomalous:
                if b.bucket not in seen_anomaly_buckets:
                    seen_anomaly_buckets.add(b.bucket)
                    alert = AnomalyAlert(
                        bucket=b.bucket,
                        service=service if service and service != "all" else "wszystkie",
                        p95_ms=b.p95_ms,
                        error_rate=b.error_rate,
                        event_count=b.event_count,
                        reason=b.anomaly_reason or "Wykryto anomalię wydajności",
                    )
                    new_alerts.append(alert.model_dump())

            if new_alerts:
                yield f"event: anomaly_alert\ndata: {json.dumps({'alerts': new_alerts})}\n\n"

            for _ in range(5):
                if await request.is_disconnected():
                    return
                await asyncio.sleep(1)

    return StreamingResponse(
        event_generator(),
        media_type="text/event-stream",
        headers={
            "Cache-Control": "no-cache",
            "Connection": "keep-alive",
            "X-Accel-Buffering": "no",
        },
    )
