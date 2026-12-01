from datetime import datetime, timedelta, timezone
from typing import Optional

import numpy as np
import pandas as pd

from app.schemas import (
    EndpointStat,
    EndpointsResponse,
    KpiSummary,
    MetricBucket,
    MetricsResponse,
    WindowType,
    normalize_utc_iso,
)

WINDOW_CONFIG: dict[WindowType, tuple[timedelta, str, int, str]] = {
    # window -> (duration, pandas_freq, bucket_seconds, human_label)
    "15m": (timedelta(minutes=15), "15s", 15, "15s"),
    "1h": (timedelta(hours=1), "1min", 60, "1m"),
    "6h": (timedelta(hours=6), "5min", 300, "5m"),
    "24h": (timedelta(hours=24), "15min", 900, "15m"),
}

P95_ABSOLUTE_THRESHOLD_MS = 500.0
P95_BASELINE_FLOOR_MS = 220.0
ERROR_RATE_THRESHOLD = 0.08
MIN_EVENTS_FOR_ANOMALY = 3


def resolve_window_bounds(
    window: WindowType,
    now: Optional[datetime] = None,
) -> tuple[datetime, datetime, str, int, str]:
    end_dt = now or datetime.now(timezone.utc)
    if end_dt.tzinfo is None:
        end_dt = end_dt.replace(tzinfo=timezone.utc)
    else:
        end_dt = end_dt.astimezone(timezone.utc)
    duration, freq, bucket_seconds, label = WINDOW_CONFIG[window]
    start_dt = end_dt - duration
    return start_dt, end_dt, freq, bucket_seconds, label


def _build_bucket_labels(start_dt: datetime, end_dt: datetime, bucket_seconds: int) -> list[str]:
    start_epoch = (int(start_dt.timestamp()) // bucket_seconds) * bucket_seconds
    end_epoch = (int(end_dt.timestamp()) // bucket_seconds) * bucket_seconds
    return [
        datetime.fromtimestamp(ep, tz=timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")
        for ep in range(start_epoch, end_epoch + 1, bucket_seconds)
    ]


def compute_metrics(
    rows: list[dict],
    window: WindowType,
    start_dt: datetime,
    end_dt: datetime,
    service: Optional[str] = None,
) -> MetricsResponse:
    _, freq, bucket_seconds, bucket_label = WINDOW_CONFIG[window]
    grid_labels = _build_bucket_labels(start_dt, end_dt, bucket_seconds)

    if not rows:
        empty_buckets = [
            MetricBucket(
                bucket=label,
                rps=0.0,
                p50_ms=0.0,
                p95_ms=0.0,
                p99_ms=0.0,
                error_rate=0.0,
                event_count=0,
                count_2xx=0,
                count_4xx=0,
                count_5xx=0,
                is_anomaly=False,
                anomaly_reason=None,
            )
            for label in grid_labels
        ]
        return MetricsResponse(
            window=window,
            bucket_size=bucket_label,
            service=None if not service or service == "all" else service,
            start_time=normalize_utc_iso(start_dt),
            end_time=normalize_utc_iso(end_dt),
            kpi=KpiSummary(
                total_events=0,
                avg_rps=0.0,
                p95_ms=0.0,
                error_rate=0.0,
                anomalies_count=0,
            ),
            buckets=empty_buckets,
        )

    df = pd.DataFrame(rows)
    ts_utc = pd.to_datetime(df["timestamp"], utc=True, format="ISO8601")
    df["bucket"] = ts_utc.dt.floor(freq).dt.strftime("%Y-%m-%dT%H:%M:%SZ")
    df["is_2xx"] = (df["status_code"] >= 200) & (df["status_code"] < 300)
    df["is_4xx"] = (df["status_code"] >= 400) & (df["status_code"] < 500)
    df["is_5xx"] = (df["status_code"] >= 500) & (df["status_code"] < 600)

    grouped = df.groupby("bucket", sort=True)
    agg = pd.DataFrame(
        {
            "event_count": grouped["duration_ms"].count(),
            "p50_ms": grouped["duration_ms"].quantile(0.50),
            "p95_ms": grouped["duration_ms"].quantile(0.95),
            "p99_ms": grouped["duration_ms"].quantile(0.99),
            "count_2xx": grouped["is_2xx"].sum(),
            "count_4xx": grouped["is_4xx"].sum(),
            "count_5xx": grouped["is_5xx"].sum(),
        }
    ).reindex(grid_labels)

    agg["event_count"] = agg["event_count"].fillna(0).astype(int)
    agg["count_2xx"] = agg["count_2xx"].fillna(0).astype(int)
    agg["count_4xx"] = agg["count_4xx"].fillna(0).astype(int)
    agg["count_5xx"] = agg["count_5xx"].fillna(0).astype(int)
    agg["p50_ms"] = agg["p50_ms"].fillna(0.0).astype(float)
    agg["p95_ms"] = agg["p95_ms"].fillna(0.0).astype(float)
    agg["p99_ms"] = agg["p99_ms"].fillna(0.0).astype(float)

    agg["rps"] = agg["event_count"] / float(bucket_seconds)
    agg["error_rate"] = np.where(
        agg["event_count"] > 0,
        agg["count_5xx"] / agg["event_count"],
        0.0,
    )

    # Statystyczne wykrywanie anomalii na bazie odchylenia od średniej kroczącej p95 oraz error_rate
    active_p95 = agg["p95_ms"].where(agg["event_count"] > 0)
    rolling_mean = active_p95.rolling(window=8, min_periods=3).mean().shift(1)
    rolling_std = active_p95.rolling(window=8, min_periods=3).std().shift(1).fillna(0.0)
    adaptive_p95_limit = np.maximum(
        P95_BASELINE_FLOOR_MS,
        rolling_mean.fillna(P95_ABSOLUTE_THRESHOLD_MS) + 2.5 * rolling_std,
    )

    has_volume = agg["event_count"] >= MIN_EVENTS_FOR_ANOMALY
    agg["is_lat"] = has_volume & (
        (agg["p95_ms"] >= P95_ABSOLUTE_THRESHOLD_MS)
        | (agg["p95_ms"] > adaptive_p95_limit)
    )
    agg["is_err"] = has_volume & (agg["error_rate"] >= ERROR_RATE_THRESHOLD)
    agg["is_anomaly"] = agg["is_lat"] | agg["is_err"]

    buckets: list[MetricBucket] = []
    for row in agg.itertuples():
        is_lat = bool(row.is_lat)
        is_err = bool(row.is_err)
        reason: Optional[str] = None
        if is_lat and is_err:
            reason = "Skok opóźnień p95 oraz fala błędów 5xx"
        elif is_lat:
            reason = f"Nietypowy skok p95 ({round(float(row.p95_ms), 1)} ms)"
        elif is_err:
            reason = f"Podwyższony odsetek błędów 5xx ({round(float(row.error_rate) * 100, 1)}%)"

        buckets.append(
            MetricBucket(
                bucket=str(row.Index),
                rps=round(float(row.rps), 2),
                p50_ms=round(float(row.p50_ms), 1),
                p95_ms=round(float(row.p95_ms), 1),
                p99_ms=round(float(row.p99_ms), 1),
                error_rate=round(float(row.error_rate), 4),
                event_count=int(row.event_count),
                count_2xx=int(row.count_2xx),
                count_4xx=int(row.count_4xx),
                count_5xx=int(row.count_5xx),
                is_anomaly=bool(row.is_anomaly),
                anomaly_reason=reason,
            )
        )

    total_events = int(len(df))
    window_seconds = max(1.0, (end_dt - start_dt).total_seconds())
    avg_rps = round(total_events / window_seconds, 2)
    overall_p95 = round(float(np.quantile(df["duration_ms"].to_numpy(), 0.95)), 1) if total_events > 0 else 0.0
    total_5xx = int(df["is_5xx"].sum())
    overall_error_rate = round(total_5xx / total_events, 4) if total_events > 0 else 0.0
    anomalies_count = int(agg["is_anomaly"].sum())

    return MetricsResponse(
        window=window,
        bucket_size=bucket_label,
        service=None if not service or service == "all" else service,
        start_time=normalize_utc_iso(start_dt),
        end_time=normalize_utc_iso(end_dt),
        kpi=KpiSummary(
            total_events=total_events,
            avg_rps=avg_rps,
            p95_ms=overall_p95,
            error_rate=overall_error_rate,
            anomalies_count=anomalies_count,
        ),
        buckets=buckets,
    )


def compute_endpoint_rankings(
    rows: list[dict],
    window: WindowType,
    service: Optional[str] = None,
    limit: int = 8,
) -> EndpointsResponse:
    if not rows:
        return EndpointsResponse(
            window=window,
            service=None if not service or service == "all" else service,
            slowest=[],
            most_erroneous=[],
        )

    df = pd.DataFrame(rows)
    df["is_5xx"] = (df["status_code"] >= 500) & (df["status_code"] < 600)

    grouped = df.groupby(["service", "endpoint", "method"], as_index=False).agg(
        request_count=("duration_ms", "count"),
        avg_ms=("duration_ms", "mean"),
        p95_ms=("duration_ms", lambda s: float(np.quantile(s.to_numpy(), 0.95))),
        p99_ms=("duration_ms", lambda s: float(np.quantile(s.to_numpy(), 0.99))),
        error_count=("is_5xx", "sum"),
    )
    grouped["error_rate"] = grouped["error_count"] / grouped["request_count"]

    def to_models(frame: pd.DataFrame) -> list[EndpointStat]:
        return [
            EndpointStat(
                service=str(r["service"]),
                endpoint=str(r["endpoint"]),
                method=str(r["method"]),
                request_count=int(r["request_count"]),
                avg_ms=round(float(r["avg_ms"]), 1),
                p95_ms=round(float(r["p95_ms"]), 1),
                p99_ms=round(float(r["p99_ms"]), 1),
                error_count=int(r["error_count"]),
                error_rate=round(float(r["error_rate"]), 4),
            )
            for _, r in frame.iterrows()
        ]

    slowest_df = grouped.sort_values(
        by=["p95_ms", "request_count"], ascending=[False, False]
    ).head(limit)

    erroneous_df = grouped.sort_values(
        by=["error_rate", "error_count", "p95_ms"], ascending=[False, False, False]
    ).head(limit)

    return EndpointsResponse(
        window=window,
        service=None if not service or service == "all" else service,
        slowest=to_models(slowest_df),
        most_erroneous=to_models(erroneous_df),
    )
