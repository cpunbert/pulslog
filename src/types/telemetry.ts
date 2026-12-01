export type TimeWindow = '15m' | '1h' | '6h' | '24h';

export type StatusFilter = 'all' | '2xx' | '4xx' | '5xx';

export interface EventIn {
  timestamp: string;
  service: string;
  endpoint: string;
  method: string;
  status_code: number;
  duration_ms: number;
  trace_id: string;
  error_message?: string | null;
}

export interface EventRecord extends EventIn {
  id: number;
}

export interface MetricBucket {
  bucket: string;
  rps: number;
  p50_ms: number;
  p95_ms: number;
  p99_ms: number;
  error_rate: number;
  event_count: number;
  count_2xx: number;
  count_4xx: number;
  count_5xx: number;
  is_anomaly: boolean;
  anomaly_reason: string | null;
}

export interface KpiSummary {
  total_events: number;
  avg_rps: number;
  p95_ms: number;
  error_rate: number;
  anomalies_count: number;
}

export interface MetricsResponse {
  window: TimeWindow;
  bucket_size: string;
  service: string | null;
  start_time: string;
  end_time: string;
  kpi: KpiSummary;
  buckets: MetricBucket[];
}

export interface EndpointStat {
  service: string;
  endpoint: string;
  method: string;
  request_count: number;
  avg_ms: number;
  p95_ms: number;
  p99_ms: number;
  error_count: number;
  error_rate: number;
}

export interface EndpointsResponse {
  window: TimeWindow;
  service: string | null;
  slowest: EndpointStat[];
  most_erroneous: EndpointStat[];
}

export interface LogsResponse {
  total: number;
  page: number;
  page_size: number;
  items: EventRecord[];
}

export interface AnomalyAlert {
  bucket: string;
  service: string;
  p95_ms: number;
  error_rate: number;
  event_count: number;
  reason: string;
}

export interface BrushRange {
  start: string;
  end: string;
}

export type SseConnectionState = 'connecting' | 'connected' | 'paused' | 'error';
