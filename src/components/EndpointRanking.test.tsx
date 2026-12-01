import { fireEvent, render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it } from 'vitest';
import { EndpointRanking } from './EndpointRanking';
import { useDashboardStore } from '@/src/store/useDashboardStore';
import type { EndpointStat } from '@/src/types/telemetry';

const initialState = useDashboardStore.getState();

const stat = (overrides: Partial<EndpointStat> = {}): EndpointStat => ({
  service: 'payment-gateway',
  endpoint: '/api/v1/payments/charge',
  method: 'POST',
  request_count: 120,
  avg_ms: 350,
  p95_ms: 600,
  p99_ms: 800,
  error_count: 12,
  error_rate: 0.1,
  ...overrides,
});

beforeEach(() => {
  useDashboardStore.setState(initialState, true);
});

describe('EndpointRanking', () => {
  it('shows empty states for both tables', () => {
    render(<EndpointRanking slowest={[]} mostErroneous={[]} isLoading={false} />);

    expect(screen.getAllByText(/Brak danych o endpointach/)).toHaveLength(2);
  });

  it('shows skeletons while loading without rows', () => {
    const { container } = render(<EndpointRanking slowest={[]} mostErroneous={[]} isLoading />);

    expect(container.querySelectorAll('.animate-pulse')).toHaveLength(10);
  });

  it('renders latency and error columns for each ranking', () => {
    render(
      <EndpointRanking slowest={[stat()]} mostErroneous={[stat()]} isLoading={false} />,
    );

    expect(screen.getAllByText('/api/v1/payments/charge')).toHaveLength(2);
    expect(screen.getAllByText('payment-gateway')).toHaveLength(2);
    expect(screen.getAllByText('600.0 ms')).toHaveLength(1);
    expect(screen.getAllByText('10.00%')).toHaveLength(1);
    expect(screen.getAllByText('800.0 ms')).toHaveLength(1);
    expect(screen.getAllByText('12')).toHaveLength(1);
  });

  it('toggles the endpoint filter when a row is clicked', () => {
    render(
      <EndpointRanking slowest={[stat()]} mostErroneous={[stat()]} isLoading={false} />,
    );

    const row = screen.getAllByText('/api/v1/payments/charge')[0].closest('tr');
    expect(row).not.toBeNull();

    fireEvent.click(row as HTMLTableRowElement);
    expect(useDashboardStore.getState().endpointFilter).toBe('/api/v1/payments/charge');

    fireEvent.click(row as HTMLTableRowElement);
    expect(useDashboardStore.getState().endpointFilter).toBe('');
  });
});
