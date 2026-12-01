import { fireEvent, render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it } from 'vitest';
import { LogInspector } from './LogInspector';
import { useDashboardStore } from '@/src/store/useDashboardStore';
import type { EventRecord } from '@/src/types/telemetry';

const initialState = useDashboardStore.getState();

const event = (overrides: Partial<EventRecord> = {}): EventRecord => ({
  id: 1,
  timestamp: '2026-01-01T12:00:00Z',
  service: 'auth-service',
  endpoint: '/api/v1/auth/login',
  method: 'POST',
  status_code: 200,
  duration_ms: 42.5,
  trace_id: 'tr-1',
  error_message: null,
  ...overrides,
});

beforeEach(() => {
  useDashboardStore.setState(initialState, true);
});

describe('LogInspector', () => {
  it('renders event rows with method, endpoint, service and trace id', () => {
    render(
      <LogInspector
        items={[
          event(),
          event({
            id: 2,
            service: 'catalog-service',
            endpoint: '/api/v1/orders',
            method: 'GET',
            duration_ms: 88,
            trace_id: 'tr-2',
            status_code: 500,
            error_message: 'boom',
          }),
        ]}
        total={2}
        page={1}
        pageSize={20}
        isLoading={false}
      />,
    );

    expect(screen.getByText('auth-service')).toBeInTheDocument();
    expect(screen.getByText('catalog-service')).toBeInTheDocument();
    expect(screen.getByText('/api/v1/auth/login')).toBeInTheDocument();
    expect(screen.getByText('/api/v1/orders')).toBeInTheDocument();
    expect(screen.getByText('POST')).toBeInTheDocument();
    expect(screen.getByText('GET')).toBeInTheDocument();
    expect(screen.getByText('tr-1')).toBeInTheDocument();
    expect(screen.getByText('boom')).toBeInTheDocument();
    expect(screen.getByText('42.5 ms')).toBeInTheDocument();
  });

  it('shows an empty state when no events match', () => {
    render(
      <LogInspector items={[]} total={0} page={1} pageSize={20} isLoading={false} />,
    );

    expect(screen.getByText(/Brak zdarzeń spełniających/)).toBeInTheDocument();
  });

  it('shows skeletons instead of the empty state while loading', () => {
    const { container } = render(
      <LogInspector items={[]} total={0} page={1} pageSize={20} isLoading />,
    );

    expect(container.querySelectorAll('.animate-pulse')).toHaveLength(8);
    expect(screen.queryByText(/Brak zdarzeń spełniających/)).not.toBeInTheDocument();
  });

  it('updates the status filter and exposes the reset action', () => {
    render(
      <LogInspector items={[event()]} total={1} page={1} pageSize={20} isLoading={false} />,
    );

    fireEvent.click(screen.getByRole('button', { name: '5xx' }));

    expect(useDashboardStore.getState().statusFilter).toBe('5xx');

    fireEvent.click(screen.getByRole('button', { name: /Resetuj filtry/ }));

    expect(useDashboardStore.getState().statusFilter).toBe('all');
  });

  it('updates endpoint and trace filters from the inputs', () => {
    render(
      <LogInspector items={[event()]} total={1} page={1} pageSize={20} isLoading={false} />,
    );

    fireEvent.change(screen.getByLabelText('Filtruj po endpoincie'), {
      target: { value: '/payments' },
    });
    fireEvent.change(screen.getByLabelText('Szukaj po trace_id'), {
      target: { value: 'tr-9' },
    });

    expect(useDashboardStore.getState().endpointFilter).toBe('/payments');
    expect(useDashboardStore.getState().traceQuery).toBe('tr-9');
  });

  it('opens the selected event drawer on row click', () => {
    render(
      <LogInspector items={[event()]} total={1} page={1} pageSize={20} isLoading={false} />,
    );

    fireEvent.click(screen.getByText('/api/v1/auth/login'));

    expect(useDashboardStore.getState().selectedEvent?.id).toBe(1);
  });

  it('paginates forwards and backwards within the total', () => {
    render(
      <LogInspector items={[event()]} total={50} page={2} pageSize={20} isLoading={false} />,
    );

    expect(screen.getByText('Strona 2 z 3')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /Następna/ }));
    expect(useDashboardStore.getState().logPage).toBe(3);

    fireEvent.click(screen.getByRole('button', { name: /Poprzednia/ }));
    expect(useDashboardStore.getState().logPage).toBe(1);
  });

  it('disables out-of-range pagination buttons', () => {
    const { rerender } = render(
      <LogInspector items={[event()]} total={50} page={1} pageSize={20} isLoading={false} />,
    );

    expect(screen.getByRole('button', { name: /Poprzednia/ })).toBeDisabled();
    expect(screen.getByRole('button', { name: /Następna/ })).toBeEnabled();

    rerender(
      <LogInspector items={[event()]} total={50} page={3} pageSize={20} isLoading={false} />,
    );

    expect(screen.getByRole('button', { name: /Poprzednia/ })).toBeEnabled();
    expect(screen.getByRole('button', { name: /Następna/ })).toBeDisabled();
  });
});
