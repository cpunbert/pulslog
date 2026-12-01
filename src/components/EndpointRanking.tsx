import { useDashboardStore } from '@/src/store/useDashboardStore';
import type { EndpointStat } from '@/src/types/telemetry';
import { formatMs, formatNumber, formatPercent } from '@/src/utils/format';

interface EndpointRankingProps {
  slowest: EndpointStat[];
  mostErroneous: EndpointStat[];
  isLoading: boolean;
}

export function EndpointRanking({ slowest, mostErroneous, isLoading }: EndpointRankingProps) {
  const { endpointFilter, setEndpointFilter } = useDashboardStore();

  const handleSelectEndpoint = (endpoint: string) => {
    setEndpointFilter(endpointFilter === endpoint ? '' : endpoint);
    const logsEl = document.getElementById('logi');
    logsEl?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  const renderTable = (
    title: string,
    subtitle: string,
    rows: EndpointStat[],
    mode: 'latency' | 'errors',
  ) => (
    <div className="rounded-lg border border-slate-800/90 bg-[#11192C] p-4">
      <div className="mb-3 flex items-baseline justify-between gap-2">
        <div>
          <h2 className="text-sm font-semibold text-slate-100">{title}</h2>
          <p className="text-xs text-slate-400">{subtitle}</p>
        </div>
        <span className="text-[11px] text-slate-500">Kliknij wiersz, aby filtrować logi</span>
      </div>

      {isLoading && rows.length === 0 ? (
        <div className="space-y-2">
          {[...Array(5)].map((_, idx) => (
            <div key={idx} className="h-9 animate-pulse rounded bg-slate-800/70" />
          ))}
        </div>
      ) : rows.length === 0 ? (
        <p className="py-6 text-center text-xs text-slate-400">
          Brak danych o endpointach w wybranym zakresie czasu.
        </p>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full border-collapse text-left text-xs">
            <thead>
              <tr className="border-b border-slate-800 text-[11px] font-medium text-slate-400">
                <th className="py-2 pr-3">Endpoint</th>
                <th className="py-2 px-2">Serwis</th>
                <th className="py-2 px-2 text-right">Żądania</th>
                {mode === 'latency' ? (
                  <>
                    <th className="py-2 px-2 text-right">p95</th>
                    <th className="py-2 pl-2 text-right">p99</th>
                  </>
                ) : (
                  <>
                    <th className="py-2 px-2 text-right">Błędy 5xx</th>
                    <th className="py-2 pl-2 text-right">Error Rate</th>
                  </>
                )}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/60">
              {rows.map((item) => {
                const isSelected = endpointFilter === item.endpoint;
                return (
                  <tr
                    key={`${item.service}-${item.method}-${item.endpoint}`}
                    onClick={() => handleSelectEndpoint(item.endpoint)}
                    className={`h-10 cursor-pointer transition-colors ${
                      isSelected
                        ? 'bg-sky-500/15 text-sky-100'
                        : 'hover:bg-slate-800/50 text-slate-200'
                    }`}
                  >
                    <td className="py-2 pr-3 font-mono">
                      <span className="mr-2 text-[11px] text-slate-400">{item.method}</span>
                      <span className="truncate">{item.endpoint}</span>
                    </td>
                    <td className="py-2 px-2 text-slate-400 whitespace-nowrap">{item.service}</td>
                    <td className="py-2 px-2 text-right font-mono tabular-nums text-slate-300">
                      {formatNumber(item.request_count)}
                    </td>
                    {mode === 'latency' ? (
                      <>
                        <td
                          className={`py-2 px-2 text-right font-mono tabular-nums font-medium ${
                            item.p95_ms >= 500 ? 'text-amber-300' : 'text-slate-100'
                          }`}
                        >
                          {formatMs(item.p95_ms)}
                        </td>
                        <td className="py-2 pl-2 text-right font-mono tabular-nums text-slate-400">
                          {formatMs(item.p99_ms)}
                        </td>
                      </>
                    ) : (
                      <>
                        <td className="py-2 px-2 text-right font-mono tabular-nums text-slate-300">
                          {formatNumber(item.error_count)}
                        </td>
                        <td
                          className={`py-2 pl-2 text-right font-mono tabular-nums font-medium ${
                            item.error_rate >= 0.08
                              ? 'text-red-400'
                              : item.error_rate > 0
                                ? 'text-amber-300'
                                : 'text-emerald-400'
                          }`}
                        >
                          {formatPercent(item.error_rate)}
                        </td>
                      </>
                    )}
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );

  return (
    <section
      id="endpointy"
      aria-label="Ranking endpointów"
      className="grid grid-cols-1 gap-5 xl:grid-cols-2"
    >
      {renderTable(
        'Ranking najwolniejszych endpointów',
        'Posortowane malejąco według 95. percentyla opóźnień (p95)',
        slowest,
        'latency',
      )}
      {renderTable(
        'Ranking najbardziej awaryjnych endpointów',
        'Posortowane malejąco według odsetka błędów 5xx',
        mostErroneous,
        'errors',
      )}
    </section>
  );
}
