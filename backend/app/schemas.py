from datetime import datetime, timezone
from typing import Literal, Optional
from pydantic import BaseModel, Field, field_validator


WindowType = Literal["15m", "1h", "6h", "24h"]


def normalize_utc_iso(dt: datetime) -> str:
    if dt.tzinfo is None:
        dt = dt.replace(tzinfo=timezone.utc)
    else:
        dt = dt.astimezone(timezone.utc)
    return dt.strftime("%Y-%m-%dT%H:%M:%S.%fZ")


class EventIn(BaseModel):
    timestamp: datetime
    service: str = Field(..., min_length=1, max_length=100)
    endpoint: str = Field(..., min_length=1, max_length=255)
    method: str = Field(..., min_length=1, max_length=16)
    status_code: int = Field(..., ge=100, le=599)
    duration_ms: float = Field(..., ge=0.0, le=600000.0)
    trace_id: str = Field(..., min_length=1, max_length=128)
    error_message: Optional[str] = Field(default=None, max_length=1000)

    @field_validator("method")
    @classmethod
    def uppercase_method(cls, value: str) -> str:
        cleaned = value.strip()
        if not cleaned:
            raise ValueError("Pole nie może być puste")
        return cleaned.upper()

    @field_validator("service", "endpoint", "trace_id")
    @classmethod
    def strip_required_str(cls, value: str) -> str:
        cleaned = value.strip()
        if not cleaned:
            raise ValueError("Pole nie może być puste")
        return cleaned


class EventBatchIn(BaseModel):
    events: list[EventIn] = Field(..., min_length=1, max_length=5000)


class EventOut(BaseModel):
    id: int
    timestamp: str
    service: str
    endpoint: str
    method: str
    status_code: int
    duration_ms: float
    trace_id: str
    error_message: Optional[str] = None


class MetricBucket(BaseModel):
    bucket: str
    rps: float
    p50_ms: float
    p95_ms: float
    p99_ms: float
    error_rate: float
    event_count: int
    count_2xx: int
    count_4xx: int
    count_5xx: int
    is_anomaly: bool
    anomaly_reason: Optional[str] = None


class KpiSummary(BaseModel):
    total_events: int
    avg_rps: float
    p95_ms: float
    error_rate: float
    anomalies_count: int


class MetricsResponse(BaseModel):
    window: WindowType
    bucket_size: str
    service: Optional[str] = None
    start_time: str
    end_time: str
    kpi: KpiSummary
    buckets: list[MetricBucket]


class EndpointStat(BaseModel):
    service: str
    endpoint: str
    method: str
    request_count: int
    avg_ms: float
    p95_ms: float
    p99_ms: float
    error_count: int
    error_rate: float


class EndpointsResponse(BaseModel):
    window: WindowType
    service: Optional[str] = None
    slowest: list[EndpointStat]
    most_erroneous: list[EndpointStat]


class LogsResponse(BaseModel):
    total: int
    page: int
    page_size: int
    items: list[EventOut]


class AnomalyAlert(BaseModel):
    bucket: str
    service: str
    p95_ms: float
    error_rate: float
    event_count: int
    reason: str


class IngestResponse(BaseModel):
    accepted: int
