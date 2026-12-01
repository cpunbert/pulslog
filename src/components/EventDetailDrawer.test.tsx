import { fireEvent, render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { EventDetailDrawer } from './EventDetailDrawer';
import { useDashboardStore } from '@/src/store/useDashboardStore';
import type { EventRecord } from '@/src/types/telemetry';

const initialState = useDashboardStore.getState();

const event: EventRecord = {
  id: 123,
  timestamp: '2026-01-01T12:00:00Z',
  service: 'payment-gateway',
  endpoint: '/api/v1/payments/charge',
  method: 'POST',
  status_code: 502,
  duration_ms: 850.5,
  trace_id: 'tr-abc123',
  error_message: 'Błąd połączenia z operatorem płatności',
};

beforeEach(() => {
  useDashboardStore.setState(initialState, true);
});

describe('EventDetailDrawer', () => {
  it('renders nothing without a selected event', () => {
    render(<EventDetailDrawer />);

    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('shows the full event details', () => {
    useDashboardStore.setState({ selectedEvent: event });

    render(<EventDetailDrawer />);

    expect(screen.getByRole('dialog')).toBeInTheDocument();
    expect(screen.getByText('Szczegóły zdarzenia #123')).toBeInTheDocument();
    expect(screen.getByText('POST /api/v1/payments/charge')).toBeInTheDocument();
    expect(screen.getByText('payment-gateway')).toBeInTheDocument();
    expect(screen.getByText('HTTP 502')).toBeInTheDocument();
    expect(screen.getByText('850.5 ms')).toBeInTheDocument();
    expect(screen.getByText('tr-abc123')).toBeInTheDocument();
    expect(screen.getByText('Błąd połączenia z operatorem płatności')).toBeInTheDocument();
    expect(document.querySelector('pre')?.textContent).toContain('"trace_id": "tr-abc123"');
  });

  it('closes from the close button', () => {
    useDashboardStore.setState({ selectedEvent: event });
    render(<EventDetailDrawer />);

    fireEvent.click(screen.getByLabelText('Zamknij szczegóły'));

    expect(useDashboardStore.getState().selectedEvent).toBeNull();
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('closes when the backdrop is clicked', () => {
    useDashboardStore.setState({ selectedEvent: event });
    render(<EventDetailDrawer />);

    fireEvent.click(screen.getByRole('dialog'));

    expect(useDashboardStore.getState().selectedEvent).toBeNull();
  });

  it('filters logs by the event trace id and closes the drawer', () => {
    useDashboardStore.setState({ selectedEvent: event });
    render(<EventDetailDrawer />);

    fireEvent.click(screen.getByRole('button', { name: /Filtruj po trace_id/ }));

    expect(useDashboardStore.getState().traceQuery).toBe('tr-abc123');
    expect(useDashboardStore.getState().selectedEvent).toBeNull();
  });

  it('copies the raw event JSON to the clipboard', async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, 'clipboard', {
      configurable: true,
      value: { writeText },
    });
    useDashboardStore.setState({ selectedEvent: event });

    render(<EventDetailDrawer />);
    fireEvent.click(screen.getByRole('button', { name: /Kopiuj JSON/ }));

    expect(writeText).toHaveBeenCalledWith(JSON.stringify(event, null, 2));
    expect(await screen.findByText('Skopiowano')).toBeInTheDocument();
  });
});
