import { RefreshCw } from 'lucide-react';

interface TopBarProps {
  onManualRefresh: () => void;
  isRefreshing: boolean;
}

export function TopBar({ onManualRefresh, isRefreshing }: TopBarProps) {
  return (
    <header className="sticky top-0 z-30 border-b border-slate-800/90 bg-[#0B1120]/95 backdrop-blur-sm">
      <div className="mx-auto flex max-w-[1440px] items-center justify-between gap-8 px-6 py-3.5">
        <a
          href="#przeglad"
          className="font-[var(--font-display)] text-lg font-bold tracking-tight text-slate-100 whitespace-nowrap shrink-0"
        >
          PulsLog
        </a>

        <nav
          aria-label="Nawigacja główna"
          className="hidden md:flex items-center gap-6 text-sm font-medium text-slate-400"
        >
          <a
            href="#przeglad"
            className="hover:text-slate-100 transition-colors whitespace-nowrap shrink-0"
          >
            Przegląd
          </a>
          <a
            href="#wykresy"
            className="hover:text-slate-100 transition-colors whitespace-nowrap shrink-0"
          >
            Wykresy
          </a>
          <a
            href="#endpointy"
            className="hover:text-slate-100 transition-colors whitespace-nowrap shrink-0"
          >
            Endpointy
          </a>
          <a
            href="#logi"
            className="hover:text-slate-100 transition-colors whitespace-nowrap shrink-0"
          >
            Inspektor logów
          </a>
        </nav>

        <div className="flex items-center shrink-0">
          <button
            type="button"
            onClick={onManualRefresh}
            disabled={isRefreshing}
            className="inline-flex items-center gap-2 rounded-md border border-sky-500/40 bg-sky-500/15 px-4 py-2 text-xs font-semibold text-sky-200 hover:bg-sky-500/25 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-sky-400 disabled:opacity-60 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${isRefreshing ? 'animate-spin' : ''}`} />
            Odśwież teraz
          </button>
        </div>
      </div>
    </header>
  );
}
