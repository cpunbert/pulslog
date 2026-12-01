import { ChevronLeft, ChevronRight, RotateCcw, Search } from 'lucide-react';
import { useDashboardStore } from '@/src/store/useDashboardStore';
import type { EventRecord, StatusFilter } from '@/src/types/telemetry';
import { formatDateTimeFull, formatMs, formatNumber, formatTimestampShort } from '@/src/utils/format';

interface LogInspectorProps {
  items: EventRecord[];
  total: number;
  page: number;
  pageSize: number;
  isLoading: boolean;
}

const STATUS_FILTERS: { value: StatusFilter; label: string }[] = [
  { value: 'all', label: 'Wszystkie' },
  { value: '2xx', label: '2xx' },
  { value: '4xx', label: '4xx' },
  { value: '5xx', label: '5xx' },
];

export function LogInspector({ items, total, page, pageSize, isLoading }: LogInspectorProps) {
  const {
    statusFilter,
    endpointFilter,
    traceQuery,
    brushRange,
    setStatusFilter,
    setEndpointFilter,
    setTraceQuery,
    setLogPage,
    setSelectedEvent,
    resetLogFilters,
  } = useDashboardStore();

  const totalPages = Math.max(1, Math.ceil(total / pageSize));
  const hasActiveFilters =
    statusFilter !== 'all' ||
    endpointFilter.trim() !== '' ||
    traceQuery.trim() !== '' ||
    brushRange !== null;

  return (
    <section
      id="logi"
      aria-label="Inspektor surowych logów HTTP"
      className="rounded-lg border border-slate-800/90 bg-[#11192C] p-4"
    >
      <div className="flex flex-col gap-3 border-b border-slate-800/80 pb-4 lg:flex-row lg:items-center lg:justify-between">
        <div>
          <h2 className="text-sm font-semibold text-slate-100">Inspektor surowych logów</h2>
          <p className="mt-0.5 text-xs text-slate-400 font-mono tabular-nums">
            Znaleziono {formatNumber(total)} zdarzeń
            {brushRange
              ? ` · przedział osi X: ${formatTimestampShort(brushRange.start)}–${formatTimestampShort(brushRange.end)}`
              : ''}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          {/* Filtr statusu HTTP */}
          <div
            role="group"
            aria-label="Klasa kodów HTTP"
            className="inline-flex items-center rounded-md border border-slate-800 bg-[#0B1120] p-1"
          >
            {STATUS_FILTERS.map((sf) => {
              const active = statusFilter === sf.value;
              return (
                <button
                  key={sf.value}
                  type="button"
                  onClick={() => setStatusFilter(sf.value)}
                  className={`rounded px-2.5 py-1 text-xs font-medium transition-colors cursor-pointer ${
                    active
                      ? 'bg-sky-500/20 text-sky-200 border border-sky-500/40'
                      : 'text-slate-400 hover:text-slate-100 border border-transparent'
                  }`}
                >
                  {sf.label}
                </button>
              );
            })}
          </div>

          {/* Filtr endpointu */}
          <div className="relative">
            <input
              type="text"
              value={endpointFilter}
              onChange={(e) => setEndpointFilter(e.target.value)}
              placeholder="Filtruj endpoint (np. /payments)"
              aria-label="Filtruj po endpoincie"
              className="w-52 rounded-md border border-slate-800 bg-[#0B1120] px-3 py-1.5 text-xs font-mono text-slate-100 placeholder:text-slate-500 focus:border-sky-500/60 focus:outline-none"
            />
          </div>

          {/* Filtr trace_id */}
          <div className="relative">
            <Search className="pointer-events-none absolute left-2.5 top-2 h-3.5 w-3.5 text-slate-500" />
            <input
              type="text"
              value={traceQuery}
              onChange={(e) => setTraceQuery(e.target.value)}
              placeholder="Szukaj trace_id..."
              aria-label="Szukaj po trace_id"
              className="w-48 rounded-md border border-slate-800 bg-[#0B1120] pl-8 pr-3 py-1.5 text-xs font-mono text-slate-100 placeholder:text-slate-500 focus:border-sky-500/60 focus:outline-none"
            />
          </div>

          {hasActiveFilters && (
            <button
              type="button"
              onClick={resetLogFilters}
              className="inline-flex items-center gap-1.5 rounded-md border border-slate-700 bg-slate-800/70 px-3 py-1.5 text-xs font-medium text-slate-200 hover:bg-slate-800 transition-colors cursor-pointer"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              Resetuj filtry
            </button>
          )}
        </div>
      </div>

      {/* Tabela surowych logów */}
      <div className="mt-3 overflow-x-auto">
        {isLoading && items.length === 0 ? (
          <div className="space-y-2 py-2">
            {[...Array(8)].map((_, idx) => (
              <div key={idx} className="h-9 animate-pulse rounded bg-slate-800/70" />
            ))}
          </div>
        ) : items.length === 0 ? (
          <div className="py-10 text-center">
            <p className="text-sm font-medium text-slate-300">
              Brak zdarzeń spełniających wybrane kryteria filtrowania
            </p>
            <p className="mt-1 text-xs text-slate-400">
              Zmień kod odpowiedzi, wyczyść wyszukiwanie trace_id lub rozszerz okno czasowe.
            </p>
            {hasActiveFilters && (
              <button
                type="button"
                onClick={resetLogFilters}
                className="mt-4 inline-flex items-center gap-1.5 rounded-md border border-sky-500/40 bg-sky-500/15 px-3.5 py-2 text-xs font-medium text-sky-200 hover:bg-sky-500/25 cursor-pointer"
              >
                <RotateCcw className="h-3.5 w-3.5" />
                Wyczyść wszystkie filtry
              </button>
            )}
          </div>
        ) : (
          <table className="w-full border-collapse text-left text-xs">
            <thead>
              <tr className="border-b border-slate-800 text-[11px] font-medium text-slate-400">
                <th className="py-2.5 pr-3">Znacznik czasu</th>
                <th className="py-2.5 px-2">Serwis</th>
                <th className="py-2.5 px-2">Metoda / Endpoint</th>
                <th className="py-2.5 px-2 text-right">Status</th>
                <th className="py-2.5 px-2 text-right">Czas</th>
                <th className="py-2.5 px-2">trace_id</th>
                <th className="py-2.5 pl-2">Komunikat błędu</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/60">
              {items.map((ev) => {
                const statusColor =
                  ev.status_code >= 500
                    ? 'text-red-400 font-semibold'
                    : ev.status_code >= 400
                      ? 'text-amber-300 font-semibold'
                      : 'text-emerald-400';

                return (
                  <tr
                    key={ev.id}
                    onClick={() => setSelectedEvent(ev)}
                    className="h-10 cursor-pointer hover:bg-slate-800/50 transition-colors"
                  >
                    <td className="py-2 pr-3 font-mono tabular-nums text-slate-300 whitespace-nowrap">
                      {formatDateTimeFull(ev.timestamp)}
                    </td>
                    <td className="py-2 px-2 text-slate-200 whitespace-nowrap">{ev.service}</td>
                    <td className="py-2 px-2 font-mono text-slate-200 whitespace-nowrap">
                      <span className="mr-2 text-slate-400">{ev.method}</span>
                      <span>{ev.endpoint}</span>
                    </td>
                    <td className={`py-2 px-2 text-right font-mono tabular-nums ${statusColor}`}>
                      {ev.status_code}
                    </td>
                    <td
                      className={`py-2 px-2 text-right font-mono tabular-nums ${
                        ev.duration_ms >= 500 ? 'text-amber-300' : 'text-slate-200'
                      }`}
                    >
                      {formatMs(ev.duration_ms)}
                    </td>
                    <td className="py-2 px-2 font-mono tabular-nums text-sky-300/90 whitespace-nowrap">
                      {ev.trace_id}
                    </td>
                    <td className="max-w-[260px] truncate py-2 pl-2 text-slate-400">
                      {ev.error_message ?? '—'}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}
      </div>

      {/* Paginacja */}
      {total > 0 && (
        <div className="mt-4 flex items-center justify-between border-t border-slate-800/80 pt-3 text-xs text-slate-400">
          <span className="font-mono tabular-nums">
            Strona {page} z {totalPages}
          </span>
          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={page <= 1}
              onClick={() => setLogPage(page - 1)}
              className="inline-flex items-center gap-1 rounded-md border border-slate-800 bg-[#0B1120] px-3 py-1.5 font-medium text-slate-200 hover:bg-slate-800 disabled:opacity-40 cursor-pointer disabled:cursor-not-allowed"
            >
              <ChevronLeft className="h-3.5 w-3.5" />
              Poprzednia
            </button>
            <button
              type="button"
              disabled={page >= totalPages}
              onClick={() => setLogPage(page + 1)}
              className="inline-flex items-center gap-1 rounded-md border border-slate-800 bg-[#0B1120] px-3 py-1.5 font-medium text-slate-200 hover:bg-slate-800 disabled:opacity-40 cursor-pointer disabled:cursor-not-allowed"
            >
              Następna
              <ChevronRight className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>
      )}
    </section>
  );
}
