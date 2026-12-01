import { fireEvent, render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it } from 'vitest';
import { AnomalyFeed } from './AnomalyFeed';
import { useDashboardStore } from '@/src/store/useDashboardStore';
import type { AnomalyAlert, MetricBucket } from '@/src/types/telemetry';

const initialState = useDashboardStore.getState();

const bucket = (overrides: Partial<MetricBucket> = {}): MetricBucket => ({
  bucket: '2026-01-01T12:00:00Z',
  rps: 1,
  p50_ms: 100,
  p95_ms: 700,
  p99_ms: 900,
  error_rate: 0.2,
  event_count: 10,
  count_2xx: 8,
  count_4xx: 0,
  count_5xx: 2,
  is_anomaly: true,
  anomaly_reason: 'Nietypowy skok p95',
  ...overrides,
});

const alert = (overrides: Partial<AnomalyAlert> = {}): AnomalyAlert => ({
  bucket: '2026-01-01T12:00:00Z',
  service: 'auth-service',
  p95_ms: 700,
  error_rate: 0.2,
  event_count: 10,
  reason: 'Alert ze strumienia',
  ...overrides,
});

beforeEach(() => {
  useDashboardStore.setState(initialState, true);
});

describe('AnomalyFeed', () => {
  it('shows the quiet state when there are no alerts or anomalies', () => {
    render(<AnomalyFeed buckets={[]} />);

    expect(screen.getByText(/Brak anomalii w bieżącym oknie/)).toBeInTheDocument();
    expect(screen.getByText(/· 0 aktywnych wpisów/)).toBeInTheDocument();
  });

  it('falls back to anomalous buckets from the active window', () => {
    render(
      <AnomalyFeed
        buckets={[
          bucket({ bucket: '2026-01-01T12:00:00Z', anomaly_reason: 'Skok p95' }),
          bucket({ bucket: '2026-01-01T12:05:00Z', anomaly_reason: 'Fala 5xx' }),
        ]}
      />,
    );

    expect(screen.getByText(/· 2 aktywnych wpisów/)).toBeInTheDocument();
    expect(screen.getByText('Skok p95')).toBeInTheDocument();
    expect(screen.getByText('Fala 5xx')).toBeInTheDocument();
  });

  it('limits the bucket fallback to the four most recent anomalies', () => {
    render(
      <AnomalyFeed
        buckets={[
          bucket({ bucket: '2026-01-01T12:00:00Z', anomaly_reason: 'r1' }),
          bucket({ bucket: '2026-01-01T12:05:00Z', anomaly_reason: 'r2' }),
          bucket({ bucket: '2026-01-01T12:10:00Z', anomaly_reason: 'r3' }),
          bucket({ bucket: '2026-01-01T12:15:00Z', anomaly_reason: 'r4' }),
          bucket({ bucket: '2026-01-01T12:20:00Z', anomaly_reason: 'r5' }),
        ]}
      />,
    );

    expect(screen.getByText(/· 4 aktywnych wpisów/)).toBeInTheDocument();
    expect(screen.queryByText('r1')).not.toBeInTheDocument();
    expect(screen.getByText('r2')).toBeInTheDocument();
    expect(screen.getByText('r5')).toBeInTheDocument();
  });

  it('prefers stream alerts over the bucket fallback', () => {
    useDashboardStore.getState().pushAlerts([alert({ reason: 'Alert SSE' })]);

    render(<AnomalyFeed buckets={[bucket({ anomaly_reason: 'Fallback' })]} />);

    expect(screen.getByText('Alert SSE')).toBeInTheDocument();
    expect(screen.queryByText('Fallback')).not.toBeInTheDocument();
    expect(screen.getByText(/ze strumienia SSE/)).toBeInTheDocument();
  });

  it('clears the stream alert list', () => {
    useDashboardStore.getState().pushAlerts([alert()]);

    render(<AnomalyFeed buckets={[]} />);
    fireEvent.click(screen.getByRole('button', { name: /Wyczyść listę SSE/ }));

    expect(useDashboardStore.getState().recentAlerts).toEqual([]);
  });

  it('selects a ±2 minute log window when an alert is clicked', () => {
    render(<AnomalyFeed buckets={[bucket()]} />);

    fireEvent.click(screen.getByRole('button', { name: /Nietypowy skok p95/ }));

    expect(useDashboardStore.getState().brushRange).toEqual({
      start: '2026-01-01T11:59:00.000Z',
      end: '2026-01-01T12:03:00.000Z',
    });
  });
});
