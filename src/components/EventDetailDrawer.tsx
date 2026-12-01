import { useState } from 'react';
import { Check, Copy, Search, X } from 'lucide-react';
import { useDashboardStore } from '@/src/store/useDashboardStore';
import { formatDateTimeFull, formatMs } from '@/src/utils/format';

export function EventDetailDrawer() {
  const { selectedEvent, setSelectedEvent, setTraceQuery } = useDashboardStore();
  const [copied, setCopied] = useState(false);

  if (!selectedEvent) return null;

  const statusTone =
    selectedEvent.status_code >= 500
      ? 'text-red-400'
      : selectedEvent.status_code >= 400
        ? 'text-amber-300'
        : 'text-emerald-400';

  const handleCopyJson = async () => {
    try {
      await navigator.clipboard.writeText(JSON.stringify(selectedEvent, null, 2));
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      // Ignoruj błędy schowka w środowiskach bez uprawnień
    }
  };

  const handleFilterByTrace = () => {
    setTraceQuery(selectedEvent.trace_id);
    setSelectedEvent(null);
  };

  return (
    <div
      className="fixed inset-0 z-50 flex justify-end bg-black/60 backdrop-blur-[1px]"
      role="dialog"
      aria-modal="true"
      aria-label="Szczegóły zdarzenia HTTP"
      onClick={() => setSelectedEvent(null)}
    >
      <div
        className="flex h-full w-full max-w-lg flex-col border-l border-slate-800 bg-[#0F172A] p-6 text-slate-100 shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-4 border-b border-slate-800 pb-4">
          <div>
            <p className="text-xs font-medium text-slate-400">Szczegóły zdarzenia #{selectedEvent.id}</p>
            <h3 className="mt-1 font-mono text-base font-semibold text-slate-100">
              {selectedEvent.method} {selectedEvent.endpoint}
            </h3>
          </div>
          <button
            type="button"
            onClick={() => setSelectedEvent(null)}
            aria-label="Zamknij szczegóły"
            className="rounded-md border border-slate-800 p-1.5 text-slate-400 hover:bg-slate-800 hover:text-slate-100 cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="mt-5 flex-1 space-y-5 overflow-y-auto pr-1 text-xs">
          <dl className="grid grid-cols-2 gap-4 rounded-lg border border-slate-800/90 bg-[#0B1120] p-4">
            <div>
              <dt className="text-slate-400">Serwis</dt>
              <dd className="mt-1 font-medium text-slate-100">{selectedEvent.service}</dd>
            </div>
            <div>
              <dt className="text-slate-400">Kod odpowiedzi</dt>
              <dd className={`mt-1 font-mono tabular-nums text-sm ${statusTone}`}>
                HTTP {selectedEvent.status_code}
              </dd>
            </div>
            <div>
              <dt className="text-slate-400">Czas odpowiedzi</dt>
              <dd className="mt-1 font-mono tabular-nums text-sm text-slate-100">
                {formatMs(selectedEvent.duration_ms)}
              </dd>
            </div>
            <div>
              <dt className="text-slate-400">Znacznik czasu</dt>
              <dd className="mt-1 font-mono tabular-nums text-slate-200">
                {formatDateTimeFull(selectedEvent.timestamp)}
              </dd>
            </div>
            <div className="col-span-2">
              <dt className="text-slate-400">Identyfikator śledzenia (trace_id)</dt>
              <dd className="mt-1 flex items-center justify-between gap-2 font-mono text-sky-300">
                <span>{selectedEvent.trace_id}</span>
                <button
                  type="button"
                  onClick={handleFilterByTrace}
                  className="inline-flex items-center gap-1 rounded border border-sky-500/40 bg-sky-500/10 px-2.5 py-1 text-[11px] font-sans font-medium text-sky-200 hover:bg-sky-500/20 cursor-pointer"
                >
                  <Search className="h-3 w-3" />
                  Filtruj po trace_id
                </button>
              </dd>
            </div>
          </dl>

          {selectedEvent.error_message && (
            <div className="rounded-lg border border-red-500/35 bg-red-950/25 p-4">
              <p className="font-semibold text-red-300">Komunikat błędu</p>
              <p className="mt-1.5 font-mono text-xs leading-relaxed text-red-100">
                {selectedEvent.error_message}
              </p>
            </div>
          )}

          <div>
            <div className="mb-2 flex items-center justify-between">
              <p className="font-medium text-slate-300">Surowy ładunek JSON</p>
              <button
                type="button"
                onClick={handleCopyJson}
                className="inline-flex items-center gap-1.5 rounded border border-slate-700 bg-slate-800/80 px-2.5 py-1 text-[11px] text-slate-200 hover:bg-slate-800 cursor-pointer"
              >
                {copied ? <Check className="h-3 w-3 text-emerald-400" /> : <Copy className="h-3 w-3" />}
                {copied ? 'Skopiowano' : 'Kopiuj JSON'}
              </button>
            </div>
            <pre className="overflow-x-auto rounded-lg border border-slate-800 bg-[#0B1120] p-4 font-mono text-[11px] leading-relaxed text-slate-300">
              {JSON.stringify(selectedEvent, null, 2)}
            </pre>
          </div>
        </div>
      </div>
    </div>
  );
}
