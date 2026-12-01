import { describe, expect, it } from 'vitest';
import {
  formatBucketAxisLabel,
  formatDateTimeFull,
  formatMs,
  formatNumber,
  formatPercent,
  formatRps,
  formatTimestampShort,
} from './format';

describe('formatNumber', () => {
  it('formats numbers with pl-PL grouping', () => {
    expect(formatNumber(1234567)).toMatch(/^1\s?234\s?567$/);
    expect(formatNumber(0)).toBe('0');
  });
});

describe('formatMs / formatRps / formatPercent', () => {
  it('formats milliseconds with one decimal', () => {
    expect(formatMs(12.34)).toBe('12.3 ms');
    expect(formatMs(0)).toBe('0.0 ms');
    expect(formatMs(500)).toBe('500.0 ms');
  });

  it('formats requests per second with two decimals', () => {
    expect(formatRps(1.234)).toBe('1.23 req/s');
    expect(formatRps(0)).toBe('0.00 req/s');
  });

  it('formats ratios as percentages with two decimals', () => {
    expect(formatPercent(0.1234)).toBe('12.34%');
    expect(formatPercent(1)).toBe('100.00%');
    expect(formatPercent(0)).toBe('0.00%');
  });
});

describe('timestamp formatting', () => {
  it('formats a valid ISO timestamp for the short label', () => {
    expect(formatTimestampShort('2026-01-01T12:34:56Z')).toMatch(/^\d{2}:\d{2}:\d{2}$/);
  });

  it('formats a valid ISO timestamp for the full label', () => {
    const formatted = formatDateTimeFull('2026-01-01T12:34:56Z');
    expect(formatted).toMatch(/2026/);
    expect(formatted).toMatch(/\d{2}:\d{2}:\d{2}/);
  });

  it('returns the raw value for invalid timestamps', () => {
    expect(formatTimestampShort('not-a-date')).toBe('not-a-date');
    expect(formatDateTimeFull('not-a-date')).toBe('not-a-date');
  });
});

describe('formatBucketAxisLabel', () => {
  it('includes seconds for the 15m window', () => {
    expect(formatBucketAxisLabel('2026-01-01T12:34:56Z', '15m')).toMatch(/^\d{2}:\d{2}:\d{2}$/);
  });

  it('omits seconds for wider windows', () => {
    expect(formatBucketAxisLabel('2026-01-01T12:34:56Z', '1h')).toMatch(/^\d{2}:\d{2}$/);
    expect(formatBucketAxisLabel('2026-01-01T12:34:56Z', '24h')).toMatch(/^\d{2}:\d{2}$/);
  });

  it('returns the raw value for invalid timestamps', () => {
    expect(formatBucketAxisLabel('not-a-date', '1h')).toBe('not-a-date');
  });
});
