import { ServerCrash, RefreshCw } from 'lucide-react';

interface BackendOfflineBannerProps {
  onRetry: () => void;
}

export function BackendOfflineBanner({ onRetry }: BackendOfflineBannerProps) {
  return (
    <div
      role="alert"
      className="rounded-lg border border-amber-500/40 bg-amber-950/30 px-5 py-4 text-sm text-amber-100"
    >
      <div className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
        <div className="flex items-start gap-3">
          <ServerCrash className="mt-0.5 h-5 w-5 shrink-0 text-amber-400" />
          <div className="space-y-1">
            <p className="font-semibold text-amber-200">
              Brak połączenia z backendem FastAPI pod ścieżką /api
            </p>
            <p className="text-xs leading-relaxed text-amber-100/80">
              W tutejszym podglądzie działa warstwa React + Vite. Aby zasilić wykresy, agregacje w
              Pandasie, bazę SQLite i strumień SSE co 5 s, uruchom lokalnie{' '}
              <code className="rounded bg-slate-900/90 px-1.5 py-0.5 font-mono text-amber-200">
                uvicorn app.main:app --reload --port 8000
              </code>{' '}
              (w katalogu <code className="font-mono">backend</code>) lub{' '}
              <code className="rounded bg-slate-900/90 px-1.5 py-0.5 font-mono text-amber-200">
                docker compose up --build
              </code>
              .
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={onRetry}
          className="inline-flex items-center gap-2 self-start rounded-md border border-amber-400/40 bg-amber-500/15 px-3.5 py-2 text-xs font-semibold text-amber-100 hover:bg-amber-500/25 whitespace-nowrap shrink-0 cursor-pointer"
        >
          <RefreshCw className="h-3.5 w-3.5" />
          Sprawdź ponownie
        </button>
      </div>
    </div>
  );
}
