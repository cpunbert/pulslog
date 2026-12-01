import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  ApiUnavailableError,
  buildStreamUrl,
  fetchEndpoints,
  fetchLogs,
  fetchMetrics,
  fetchServices,
  ingestEventBatch,
} from './client';
import type { EventIn } from '@/src/types/telemetry';

const fetchMock = vi.fn<typeof fetch>();

function jsonResponse(
  body: unknown,
  options: { status?: number; contentType?: string } = {},
): Response {
  return new Response(JSON.stringify(body), {
    status: options.status ?? 200,
    headers: { 'content-type': options.contentType ?? 'application/json' },
  });
}

function lastUrl(): URL {
  const url = fetchMock.mock.calls.at(-1)?.[0];
  return new URL(String(url), 'http://localhost');
}

beforeEach(() => {
  fetchMock.mockReset();
  vi.stubGlobal('fetch', fetchMock);
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('fetchServices', () => {
  it('returns the service list', async () => {
    fetchMock.mockResolvedValue(jsonResponse({ services: ['auth-service', 'catalog-service'] }));

    await expect(fetchServices()).resolves.toEqual(['auth-service', 'catalog-service']);
    expect(fetchMock).toHaveBeenCalledWith('/api/services', undefined);
  });
});

describe('fetchMetrics / fetchEndpoints', () => {
  it('passes the window and omits the "all" service filter', async () => {
    fetchMock.mockResolvedValue(jsonResponse({ buckets: [] }));

    await fetchMetrics('6h', 'all');

    expect(lastUrl().pathname).toBe('/api/metrics');
    expect(lastUrl().searchParams.get('window')).toBe('6h');
    expect(lastUrl().searchParams.has('service')).toBe(false);
  });

  it('adds a concrete service filter', async () => {
    fetchMock.mockResolvedValue(jsonResponse({}));

    await fetchMetrics('1h', 'auth service');

    expect(lastUrl().searchParams.get('service')).toBe('auth service');
  });

  it('requests eight endpoint rankings', async () => {
    fetchMock.mockResolvedValue(jsonResponse({}));

    await fetchEndpoints('24h', 'catalog-service');

    expect(lastUrl().pathname).toBe('/api/endpoints');
    expect(lastUrl().searchParams.get('window')).toBe('24h');
    expect(lastUrl().searchParams.get('limit')).toBe('8');
    expect(lastUrl().searchParams.get('service')).toBe('catalog-service');
  });
});

describe('fetchLogs', () => {
  it('maps every filter into query parameters', async () => {
    fetchMock.mockResolvedValue(jsonResponse({ items: [] }));

    await fetchLogs({
      window: '15m',
      service: 'payment-gateway',
      brushRange: { start: '2026-01-01T12:00:00Z', end: '2026-01-01T12:05:00Z' },
      status: '5xx',
      endpoint: '  /payments  ',
      traceId: '  tr-123  ',
      page: 3,
      pageSize: 50,
    });

    const params = lastUrl().searchParams;
    expect(lastUrl().pathname).toBe('/api/logs');
    expect(params.get('window')).toBe('15m');
    expect(params.get('page')).toBe('3');
    expect(params.get('page_size')).toBe('50');
    expect(params.get('service')).toBe('payment-gateway');
    expect(params.get('start')).toBe('2026-01-01T12:00:00Z');
    expect(params.get('end')).toBe('2026-01-01T12:05:00Z');
    expect(params.get('status')).toBe('5xx');
    expect(params.get('endpoint')).toBe('/payments');
    expect(params.get('trace_id')).toBe('tr-123');
  });

  it('omits defaults, blank filters and the "all" service', async () => {
    fetchMock.mockResolvedValue(jsonResponse({ items: [] }));

    await fetchLogs({
      window: '1h',
      service: 'all',
      brushRange: null,
      status: 'all',
      endpoint: '   ',
      traceId: '',
      page: 1,
    });

    const params = lastUrl().searchParams;
    expect(params.get('page_size')).toBe('20');
    for (const key of ['service', 'start', 'end', 'status', 'endpoint', 'trace_id']) {
      expect(params.has(key)).toBe(false);
    }
  });
});

describe('fetchJson error handling', () => {
  it('wraps network failures in ApiUnavailableError', async () => {
    fetchMock.mockRejectedValue(new TypeError('network down'));

    await expect(fetchServices()).rejects.toBeInstanceOf(ApiUnavailableError);
  });

  it('reports generic HTTP failures', async () => {
    fetchMock.mockResolvedValue(jsonResponse({ detail: 'boom' }, { status: 500 }));

    await expect(fetchServices()).rejects.toThrow('500');
  });

  it.each([502, 503, 504])('treats %i as an unavailable API', async (status) => {
    fetchMock.mockResolvedValue(jsonResponse({}, { status }));

    await expect(fetchServices()).rejects.toBeInstanceOf(ApiUnavailableError);
  });

  it('rejects non-JSON responses', async () => {
    fetchMock.mockResolvedValue(jsonResponse('<html>oops</html>', { contentType: 'text/html' }));

    await expect(fetchServices()).rejects.toBeInstanceOf(ApiUnavailableError);
  });
});

describe('ingestEventBatch', () => {
  it('POSTs an events envelope as JSON', async () => {
    fetchMock.mockResolvedValue(jsonResponse({ accepted: 2 }, { status: 201 }));
    const events: EventIn[] = [
      {
        timestamp: '2026-01-01T12:00:00Z',
        service: 'auth-service',
        endpoint: '/api/v1/auth/login',
        method: 'POST',
        status_code: 200,
        duration_ms: 42.5,
        trace_id: 'tr-1',
        error_message: null,
      },
    ];

    await expect(ingestEventBatch(events)).resolves.toEqual({ accepted: 2 });

    const init = fetchMock.mock.calls.at(-1)?.[1];
    expect(init?.method).toBe('POST');
    expect(init?.headers).toEqual({ 'Content-Type': 'application/json' });
    expect(JSON.parse(String(init?.body))).toEqual({ events });
  });
});

describe('buildStreamUrl', () => {
  it('builds a stream URL with an optional service filter', () => {
    expect(buildStreamUrl('1h', 'all')).toBe('/api/stream?window=1h');
    expect(buildStreamUrl('24h', 'auth-service')).toBe(
      '/api/stream?window=24h&service=auth-service',
    );
  });
});
