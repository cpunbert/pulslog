import type { KpiSummary } from '@/src/types/telemetry';
import { formatMs, formatNumber, formatPercent, formatRps } from '@/src/utils/format';

interface KpiStripProps {
  kpi?: KpiSummary;
  bucketSize?: string;
  isLoading: boolean;
}

export function KpiStrip({ kpi, bucketSize, isLoading }: KpiStripProps) {
  const highLatency = (kpi?.p95_ms ?? 0) >= 500;
  const highError = (kpi?.error_rate ?? 0) >= 0.08;
  const hasAnomalies = (kpi?.anomalies_count ?? 0) > 0;

  const cards = [
    {
      label: 'Liczba zdarzeń',
      sub: `Okno · kubełek ${bucketSize ?? '1m'}`,
      value: kpi ? formatNumber(kpi.total_events) : '—',
      tone: 'neutral' as const,
      stateText: 'Zarejestrowane żądania HTTP',
    },
    {
      label: 'Średnie natężenie (RPS)',
      sub: 'Przepustowość okna',
      value: kpi ? formatRps(kpi.avg_rps) : '—',
      tone: 'neutral' as const,
      stateText: 'Średnio z całego zakresu',
    },
    {
      label: 'Opóźnienie p95',
      sub: '95. percentyl czasu odpowiedzi',
      value: kpi ? formatMs(kpi.p95_ms) : '—',
      tone: highLatency ? ('alert' as const) : ('nominal' as const),
      stateText: highLatency ? 'Przekroczony próg 500 ms' : 'W normie wydajnościowej',
    },
    {
      label: 'Odsetek błędów (5xx)',
      sub: 'Udział odpowiedzi serwera 5xx',
      value: kpi ? formatPercent(kpi.error_rate) : '—',
      tone: highError ? ('alert' as const) : ('nominal' as const),
      stateText: highError ? 'Podwyższona awaryjność (>= 8%)' : 'Poziom stabilny',
    },
    {
      label: 'Wykryte anomalie',
      sub: 'Kubełki z odchyleniem p95 / 5xx',
      value: kpi ? formatNumber(kpi.anomalies_count) : '—',
      tone: hasAnomalies ? ('warn' as const) : ('nominal' as const),
      stateText: hasAnomalies ? 'Wymaga inspekcji zdarzeń' : 'Brak incydentów w oknie',
    },
  ];

  return (
    <section
      id="przeglad"
      aria-label="Kluczowe wskaźniki wydajności"
      className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-5"
    >
      {cards.map((card) => {
        const valueColor =
          card.tone === 'alert'
            ? 'text-red-400'
            : card.tone === 'warn'
              ? 'text-amber-300'
              : 'text-slate-100';

        const stateColor =
          card.tone === 'alert'
            ? 'text-red-300'
            : card.tone === 'warn'
              ? 'text-amber-300'
              : card.tone === 'nominal'
                ? 'text-emerald-400'
                : 'text-slate-400';

        return (
          <div
            key={card.label}
            className="rounded-lg border border-slate-800/90 bg-[#11192C] px-4 py-4 transition-colors"
          >
            <div className="flex items-baseline justify-between gap-2">
              <h2 className="text-xs font-medium text-slate-400">{card.label}</h2>
            </div>

            {isLoading && !kpi ? (
              <div className="mt-3 h-8 w-28 animate-pulse rounded bg-slate-800/80" />
            ) : (
              <p
                className={`mt-2.5 font-mono text-2xl font-semibold tracking-tight tabular-nums ${valueColor}`}
              >
                {card.value}
              </p>
            )}

            <div className="mt-2.5 flex items-center gap-1.5 text-[11px] text-slate-400">
              <span className={stateColor}>{card.stateText}</span>
              <span aria-hidden="true">·</span>
              <span className="truncate">{card.sub}</span>
            </div>
          </div>
        );
      })}
    </section>
  );
}
