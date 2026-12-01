import type {
  BrushRange,
  EndpointsResponse,
  EventIn,
  LogsResponse,
  MetricsResponse,
  StatusFilter,
  TimeWindow,
} from '@/src/types/telemetry';

export class ApiUnavailableError extends Error {
  constructor(message = 'Backend FastAPI nie odpowiada pod adresem /api') {
    super(message);
    this.name = 'ApiUnavailableError';
  }
}

async function fetchJson<T>(url: string, init?: RequestInit): Promise<T> {
  let response: Response;
  try {
    response = await fetch(url, init);
  } catch {
    throw new ApiUnavailableError();
  }

  const contentType = response.headers.get('content-type') || '';
  if (!response.ok) {
    if (response.status === 502 || response.status === 503 || response.status === 504) {
      throw new ApiUnavailableError(`Błąd połączenia z API (${response.status})`);
    }
    throw new Error(`Żądanie API nie powiodło się (${response.status})`);
  }

  if (!contentType.includes('application/json')) {
    throw new ApiUnavailableError('Otrzymano odpowiedź spoza API (sprawdź czy działa FastAPI)');
  }

  return (await response.json()) as T;
}

export async function fetchServices(): Promise<string[]> {
  const data = await fetchJson<{ services: string[] }>('/api/services');
  return data.services;
}

export async function fetchMetrics(
  window: TimeWindow,
  service: string,
): Promise<MetricsResponse> {
  const params = new URLSearchParams({ window });
  if (service && service !== 'all') {
    params.set('service', service);
  }
  return fetchJson<MetricsResponse>(`/api/metrics?${params.toString()}`);
}

export async function fetchEndpoints(
  window: TimeWindow,
  service: string,
): Promise<EndpointsResponse> {
  const params = new URLSearchParams({ window, limit: '8' });
  if (service && service !== 'all') {
    params.set('service', service);
  }
  return fetchJson<EndpointsResponse>(`/api/endpoints?${params.toString()}`);
}

export interface LogsQueryParams {
  window: TimeWindow;
  service: string;
  brushRange: BrushRange | null;
  status: StatusFilter;
  endpoint: string;
  traceId: string;
  page: number;
  pageSize?: number;
}

export async function fetchLogs(query: LogsQueryParams): Promise<LogsResponse> {
  const params = new URLSearchParams({
    window: query.window,
    page: String(query.page),
    page_size: String(query.pageSize ?? 20),
  });

  if (query.service && query.service !== 'all') {
    params.set('service', query.service);
  }
  if (query.brushRange) {
    params.set('start', query.brushRange.start);
    params.set('end', query.brushRange.end);
  }
  if (query.status && query.status !== 'all') {
    params.set('status', query.status);
  }
  if (query.endpoint.trim()) {
    params.set('endpoint', query.endpoint.trim());
  }
  if (query.traceId.trim()) {
    params.set('trace_id', query.traceId.trim());
  }

  return fetchJson<LogsResponse>(`/api/logs?${params.toString()}`);
}

export async function ingestEventBatch(events: EventIn[]): Promise<{ accepted: number }> {
  return fetchJson<{ accepted: number }>('/api/events', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ events }),
  });
}

export function buildStreamUrl(window: TimeWindow, service: string): string {
  const params = new URLSearchParams({ window });
  if (service && service !== 'all') {
    params.set('service', service);
  }
  return `/api/stream?${params.toString()}`;
}
