import { beforeEach, describe, expect, it } from 'vitest';
import { useDashboardStore } from './useDashboardStore';
import type { AnomalyAlert, EventRecord } from '@/src/types/telemetry';

const initialState = useDashboardStore.getState();

const alert = (bucket: string, reason = 'Anomalia'): AnomalyAlert => ({
  bucket,
  service: 'auth-service',
  p95_ms: 700,
  error_rate: 0.2,
  event_count: 10,
  reason,
});

const event: EventRecord = {
  id: 1,
  timestamp: '2026-01-01T12:00:00Z',
  service: 'auth-service',
  endpoint: '/api/v1/auth/login',
  method: 'POST',
  status_code: 500,
  duration_ms: 250,
  trace_id: 'tr-1',
  error_message: 'boom',
};

beforeEach(() => {
  useDashboardStore.setState(initialState, true);
});

describe('filter actions', () => {
  it('changing the window clears the brush and resets pagination', () => {
    useDashboardStore.getState().setBrushRange({ start: 'a', end: 'b' });
    useDashboardStore.getState().setLogPage(4);

    useDashboardStore.getState().setWindow('6h');

    expect(useDashboardStore.getState().window).toBe('6h');
    expect(useDashboardStore.getState().brushRange).toBeNull();
    expect(useDashboardStore.getState().logPage).toBe(1);
  });

  it('changing the service resets pagination', () => {
    useDashboardStore.getState().setLogPage(3);

    useDashboardStore.getState().setService('catalog-service');

    expect(useDashboardStore.getState().service).toBe('catalog-service');
    expect(useDashboardStore.getState().logPage).toBe(1);
  });

  it.each([
    ['endpoint', (value: string) => useDashboardStore.getState().setEndpointFilter(value)],
    ['status', (value: string) => useDashboardStore.getState().setStatusFilter(value as '5xx')],
    ['trace', (value: string) => useDashboardStore.getState().setTraceQuery(value)],
  ])('changing the %s filter resets pagination', (_name, apply) => {
    useDashboardStore.getState().setLogPage(3);

    apply('5xx');

    expect(useDashboardStore.getState().logPage).toBe(1);
  });

  it('changing the brush resets pagination', () => {
    useDashboardStore.getState().setLogPage(3);

    useDashboardStore.getState().setBrushRange({ start: 'a', end: 'b' });

    expect(useDashboardStore.getState().logPage).toBe(1);
  });

  it('resets all log filters at once', () => {
    useDashboardStore.getState().setBrushRange({ start: 'a', end: 'b' });
    useDashboardStore.getState().setEndpointFilter('/pay');
    useDashboardStore.getState().setStatusFilter('5xx');
    useDashboardStore.getState().setTraceQuery('tr-1');
    useDashboardStore.getState().setLogPage(5);

    useDashboardStore.getState().resetLogFilters();

    const state = useDashboardStore.getState();
    expect(state.brushRange).toBeNull();
    expect(state.endpointFilter).toBe('');
    expect(state.statusFilter).toBe('all');
    expect(state.traceQuery).toBe('');
    expect(state.logPage).toBe(1);
  });
});

describe('live mode and connection state', () => {
  it('marks the stream as connecting when live mode resumes', () => {
    useDashboardStore.getState().setLiveMode(false);
    expect(useDashboardStore.getState().sseState).toBe('paused');

    useDashboardStore.getState().setLiveMode(true);
    expect(useDashboardStore.getState().sseState).toBe('connecting');
  });

  it('stores connection and refresh metadata', () => {
    useDashboardStore.getState().setSseState('connected');
    useDashboardStore.getState().setLastUpdatedAt('2026-01-01T12:00:00Z');

    expect(useDashboardStore.getState().sseState).toBe('connected');
    expect(useDashboardStore.getState().lastUpdatedAt).toBe('2026-01-01T12:00:00Z');
  });
});

describe('alerts', () => {
  it('prepends alerts and de-duplicates by bucket and reason', () => {
    useDashboardStore.getState().pushAlerts([alert('b1')]);
    useDashboardStore.getState().pushAlerts([alert('b2')]);
    useDashboardStore.getState().pushAlerts([alert('b1')]);

    expect(useDashboardStore.getState().recentAlerts.map((item) => item.bucket)).toEqual([
      'b2',
      'b1',
    ]);
  });

  it('keeps different reasons for the same bucket', () => {
    useDashboardStore.getState().pushAlerts([alert('b1', 'p95')]);
    useDashboardStore.getState().pushAlerts([alert('b1', '5xx')]);

    expect(useDashboardStore.getState().recentAlerts).toHaveLength(2);
  });

  it('caps the feed at six entries, newest first', () => {
    for (let index = 0; index < 8; index += 1) {
      useDashboardStore.getState().pushAlerts([alert(`b${index}`)]);
    }

    expect(useDashboardStore.getState().recentAlerts.map((item) => item.bucket)).toEqual([
      'b7',
      'b6',
      'b5',
      'b4',
      'b3',
      'b2',
    ]);
  });

  it('clears the feed', () => {
    useDashboardStore.getState().pushAlerts([alert('b1')]);

    useDashboardStore.getState().clearAlerts();

    expect(useDashboardStore.getState().recentAlerts).toEqual([]);
  });
});

describe('selection and feedback', () => {
  it('stores and clears the selected event', () => {
    useDashboardStore.getState().setSelectedEvent(event);
    expect(useDashboardStore.getState().selectedEvent).toEqual(event);

    useDashboardStore.getState().setSelectedEvent(null);
    expect(useDashboardStore.getState().selectedEvent).toBeNull();
  });

  it('stores backend offline and simulator feedback flags', () => {
    useDashboardStore.getState().setBackendOffline(true);
    useDashboardStore.getState().setSimulatorFeedback('wysłano');

    expect(useDashboardStore.getState().backendOffline).toBe(true);
    expect(useDashboardStore.getState().simulatorFeedback).toBe('wysłano');
  });
});
