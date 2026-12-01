import { describe, expect, it } from 'vitest';
import { buildSimulationBatch } from './simulator';

const TRACE_ID = /^tr-[0-9a-f]{16}$/;

describe('buildSimulationBatch', () => {
  it('creates a 25-event normal burst', () => {
    const before = Date.now();
    const events = buildSimulationBatch('normal_burst', 'all');
    const after = Date.now();

    expect(events).toHaveLength(25);
    for (const event of events) {
      expect(event.trace_id).toMatch(TRACE_ID);
      expect(event.timestamp).toMatch(/^\d{4}-\d{2}-\d{2}T/);
      const timestamp = Date.parse(event.timestamp);
      expect(timestamp).toBeGreaterThanOrEqual(before - 6_500);
      expect(timestamp).toBeLessThanOrEqual(after);
    }
  });

  it('creates 32 events for anomaly scenarios', () => {
    expect(buildSimulationBatch('latency_spike', 'all')).toHaveLength(32);
    expect(buildSimulationBatch('error_wave', 'all')).toHaveLength(32);
  });

  it('narrows the target pool to the preferred service', () => {
    const events = buildSimulationBatch('normal_burst', 'payment-gateway');

    expect(events).toHaveLength(25);
    expect(new Set(events.map((event) => event.service))).toEqual(new Set(['payment-gateway']));
  });

  it('falls back to all targets for an unknown service', () => {
    const events = buildSimulationBatch('normal_burst', 'does-not-exist');

    expect(new Set(events.map((event) => event.service)).size).toBeGreaterThan(1);
  });

  it('builds a latency spike with periodic timeouts', () => {
    const events = buildSimulationBatch('latency_spike', 'checkout-api');

    events.forEach((event, index) => {
      expect(event.service).toBe('checkout-api');
      if (index % 9 === 0) {
        expect(event.status_code).toBe(504);
        expect(event.error_message).toContain('504');
      } else {
        expect(event.status_code).toBe(200);
        expect(event.error_message).toBeNull();
      }
      expect(event.duration_ms).toBeGreaterThanOrEqual(680);
      expect(event.duration_ms).toBeLessThanOrEqual(1_450);
    });
  });

  it('builds an error wave with a small success ratio', () => {
    const events = buildSimulationBatch('error_wave', 'search-engine');

    events.forEach((event, index) => {
      expect(event.service).toBe('search-engine');
      if (index % 5 === 0) {
        expect(event.status_code).toBe(200);
        expect(event.error_message).toBeNull();
      } else {
        expect([500, 502, 503]).toContain(event.status_code);
        expect(event.status_code).toBe([500, 502, 503][index % 3]);
        expect(event.error_message).toContain('Symulacja awarii');
      }
    });
  });

  it('builds a normal burst with an occasional 404', () => {
    const events = buildSimulationBatch('normal_burst', 'auth-service');

    events.forEach((event, index) => {
      expect(event.service).toBe('auth-service');
      if (index % 19 === 0) {
        expect(event.status_code).toBe(404);
        expect(event.error_message).toContain('Nie znaleziono');
      } else {
        expect(event.status_code).toBe(200);
        expect(event.error_message).toBeNull();
      }
    });
  });
});
