import { AlertOctagon, ArrowUpRight, Trash2 } from 'lucide-react';
import { useDashboardStore } from '@/src/store/useDashboardStore';
import type { AnomalyAlert, MetricBucket } from '@/src/types/telemetry';
import { formatMs, formatPercent, formatTimestampShort } from '@/src/utils/format';

interface AnomalyFeedProps {
  buckets: MetricBucket[];
}

export function AnomalyFeed({ buckets }: AnomalyFeedProps) {
  const { recentAlerts, service, setBrushRange, clearAlerts } = useDashboardStore();

  // Jeśli strumień SSE jeszcze nie wypchnął alertów w tej sesji, pokaż ostatnie anomalie z aktywnego okna
  const fallbackFromBuckets: AnomalyAlert[] = buckets
    .filter((b) => b.is_anomaly)
    .slice(-4)
    .reverse()
    .map((b) => ({
      bucket: b.bucket,
      service: service === 'all' ? 'wszystkie' : service,
      p95_ms: b.p95_ms,
      error_rate: b.error_rate,
      event_count: b.event_count,
      reason: b.anomaly_reason ?? 'Wykryto odchylenie statystyczne',
    }));

  const items = recentAlerts.length > 0 ? recentAlerts : fallbackFromBuckets;

  const focusBucketLogs = (bucketIso: string) => {
    const startMs = new Date(bucketIso).getTime();
    if (Number.isNaN(startMs)) return;
    // Szerokość okna inspekcji wokół wykrytej anomalii (+/- 2 minuty dla łatwego podglądu surowych logów)
    const start = new Date(startMs - 60_000).toISOString();
    const end = new Date(startMs + 180_000).toISOString();
    setBrushRange({ start, end });
    const logsEl = document.getElementById('logi');
    logsEl?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  return (
    <section
      aria-label="Alerty o anomaliach"
      className="rounded-lg border border-slate-800/90 bg-[#11192C] px-4 py-3.5"
    >
      <div className="flex items-center justify-between gap-4">
        <div className="flex items-center gap-2">
          <AlertOctagon className="h-4 w-4 text-red-400" />
          <h2 className="text-sm font-semibold text-slate-100">
            Alerty anomalii {recentAlerts.length > 0 ? 'ze strumienia SSE' : 'w wybranym oknie'}
          </h2>
          <span className="text-xs text-slate-400 font-mono tabular-nums">
            · {items.length} aktywnych wpisów
          </span>
        </div>
        {recentAlerts.length > 0 && (
          <button
            type="button"
            onClick={clearAlerts}
            className="inline-flex items-center gap-1 text-xs text-slate-400 hover:text-slate-200 transition-colors cursor-pointer"
          >
            <Trash2 className="h-3.5 w-3.5" />
            Wyczyść listę SSE
          </button>
        )}
      </div>

      {items.length === 0 ? (
        <p className="mt-2.5 text-xs text-slate-400">
          Brak anomalii w bieżącym oknie czasowym. Użyj przycisków symulatora powyżej, aby
          przetestować regułę detekcji w Pandasie oraz powiadomienia SSE.
        </p>
      ) : (
        <div className="mt-3 grid grid-cols-1 gap-2.5 md:grid-cols-2 xl:grid-cols-3">
          {items.slice(0, 6).map((alert) => (
            <button
              key={`${alert.bucket}-${alert.reason}`}
              type="button"
              onClick={() => focusBucketLogs(alert.bucket)}
              className="group flex items-start justify-between gap-3 rounded-md border border-red-500/25 bg-[#0B1120] px-3.5 py-2.5 text-left hover:border-red-400/50 transition-colors cursor-pointer"
            >
              <div className="min-w-0 space-y-1">
                <div className="flex items-center gap-2 text-xs text-red-300 font-mono tabular-nums">
                  <span>{formatTimestampShort(alert.bucket)}</span>
                  <span aria-hidden="true">·</span>
                  <span className="truncate text-slate-300">{alert.service}</span>
                </div>
                <p className="truncate text-xs font-medium text-slate-100">{alert.reason}</p>
                <p className="text-[11px] text-slate-400 font-mono tabular-nums">
                  p95: {formatMs(alert.p95_ms)} · błędy: {formatPercent(alert.error_rate)} ·{' '}
                  {alert.event_count} zdarzeń
                </p>
              </div>
              <ArrowUpRight className="mt-0.5 h-4 w-4 shrink-0 text-slate-500 group-hover:text-sky-300 transition-colors" />
            </button>
          ))}
        </div>
      )}
    </section>
  );
}
