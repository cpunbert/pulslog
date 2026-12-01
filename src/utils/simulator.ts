import type { EventIn } from '@/src/types/telemetry';

export type SimulationScenario = 'latency_spike' | 'error_wave' | 'normal_burst';

interface TargetSpec {
  service: string;
  endpoint: string;
  method: string;
  baseMs: number;
}

const TARGETS: TargetSpec[] = [
  { service: 'payment-gateway', endpoint: '/api/v1/payments/charge', method: 'POST', baseMs: 185 },
  { service: 'checkout-api', endpoint: '/api/v1/checkout/confirm', method: 'POST', baseMs: 140 },
  { service: 'search-engine', endpoint: '/api/v1/search/query', method: 'GET', baseMs: 75 },
  { service: 'auth-service', endpoint: '/api/v1/auth/login', method: 'POST', baseMs: 65 },
  { service: 'catalog-service', endpoint: '/api/v1/products', method: 'GET', baseMs: 45 },
];

function randomTraceId(): string {
  const chars = '0123456789abcdef';
  let out = 'tr-';
  for (let i = 0; i < 16; i += 1) {
    out += chars[Math.floor(Math.random() * chars.length)];
  }
  return out;
}

function randomBetween(min: number, max: number): number {
  return min + Math.random() * (max - min);
}

export function buildSimulationBatch(
  scenario: SimulationScenario,
  preferredService: string,
): EventIn[] {
  const now = Date.now();
  const candidates =
    preferredService && preferredService !== 'all'
      ? TARGETS.filter((t) => t.service === preferredService)
      : TARGETS;
  const pool = candidates.length > 0 ? candidates : TARGETS;

  const count = scenario === 'normal_burst' ? 25 : 32;
  const events: EventIn[] = [];

  for (let i = 0; i < count; i += 1) {
    const spec = pool[i % pool.length];
    const ts = new Date(now - randomBetween(0, 6000)).toISOString();

    if (scenario === 'latency_spike') {
      const isTimeout = i % 9 === 0;
      events.push({
        timestamp: ts,
        service: spec.service,
        endpoint: spec.endpoint,
        method: spec.method,
        status_code: isTimeout ? 504 : 200,
        duration_ms: Math.round(randomBetween(680, 1450) * 10) / 10,
        trace_id: randomTraceId(),
        error_message: isTimeout
          ? 'Symulacja przeciążenia: przekroczony limit czasu połączenia upstream (504)'
          : null,
      });
    } else if (scenario === 'error_wave') {
      const isError = i % 5 !== 0;
      const status = isError ? [500, 502, 503][i % 3] : 200;
      events.push({
        timestamp: ts,
        service: spec.service,
        endpoint: spec.endpoint,
        method: spec.method,
        status_code: status,
        duration_ms: Math.round(randomBetween(spec.baseMs * 1.6, spec.baseMs * 4.2) * 10) / 10,
        trace_id: randomTraceId(),
        error_message: isError
          ? 'Symulacja awarii: przerwane połączenie z pulą bazy danych / operatorem'
          : null,
      });
    } else {
      events.push({
        timestamp: ts,
        service: spec.service,
        endpoint: spec.endpoint,
        method: spec.method,
        status_code: i % 19 === 0 ? 404 : 200,
        duration_ms: Math.round(randomBetween(spec.baseMs * 0.65, spec.baseMs * 1.45) * 10) / 10,
        trace_id: randomTraceId(),
        error_message: i % 19 === 0 ? 'Nie znaleziono zasobu dla podanego klucza' : null,
      });
    }
  }

  return events;
}
