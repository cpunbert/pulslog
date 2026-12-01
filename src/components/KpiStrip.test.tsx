import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { KpiStrip } from './KpiStrip';
import type { KpiSummary } from '@/src/types/telemetry';

const kpi: KpiSummary = {
  total_events: 1234,
  avg_rps: 1.5,
  p95_ms: 620,
  error_rate: 0.1234,
  anomalies_count: 3,
};

describe('KpiStrip', () => {
  it('renders placeholders while loading without data', () => {
    const { container } = render(<KpiStrip isLoading />);

    expect(screen.getByText('Liczba zdarzeń')).toBeInTheDocument();
    expect(container.querySelectorAll('.animate-pulse')).toHaveLength(5);
  });

  it('renders formatted KPI values', () => {
    render(<KpiStrip kpi={kpi} bucketSize="1m" isLoading={false} />);

    expect(screen.getByText(/^1\s?234$/)).toBeInTheDocument();
    expect(screen.getByText('1.50 req/s')).toBeInTheDocument();
    expect(screen.getByText('620.0 ms')).toBeInTheDocument();
    expect(screen.getByText('12.34%')).toBeInTheDocument();
    expect(screen.getByText('3')).toBeInTheDocument();
    expect(screen.getByText('Okno · kubełek 1m')).toBeInTheDocument();
  });

  it('flags latency, error-rate and anomaly thresholds', () => {
    render(<KpiStrip kpi={kpi} bucketSize="1m" isLoading={false} />);

    expect(screen.getByText('Przekroczony próg 500 ms')).toBeInTheDocument();
    expect(screen.getByText('Podwyższona awaryjność (>= 8%)')).toBeInTheDocument();
    expect(screen.getByText('Wymaga inspekcji zdarzeń')).toBeInTheDocument();
  });

  it('reports nominal states below the thresholds', () => {
    render(
      <KpiStrip
        kpi={{ ...kpi, p95_ms: 100, error_rate: 0.01, anomalies_count: 0 }}
        bucketSize="1m"
        isLoading={false}
      />,
    );

    expect(screen.getByText('W normie wydajnościowej')).toBeInTheDocument();
    expect(screen.getByText('Poziom stabilny')).toBeInTheDocument();
    expect(screen.getByText('Brak incydentów w oknie')).toBeInTheDocument();
  });
});
