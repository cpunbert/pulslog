import { useState } from 'react';
import { Activity, AlertTriangle, Flame, Pause, Play, X } from 'lucide-react';
import { useQueryClient } from '@tanstack/react-query';
import { ApiUnavailableError, ingestEventBatch } from '@/src/api/client';
import { useDashboardStore } from '@/src/store/useDashboardStore';
import type { TimeWindow } from '@/src/types/telemetry';
import { formatTimestampShort } from '@/src/utils/format';
import { buildSimulationBatch, type SimulationScenario } from '@/src/utils/simulator';

interface FilterToolbarProps {
  services: string[];
  bucketSize?: string;
}

const WINDOWS: { value: TimeWindow; label: string; hint: string }[] = [
  { value: '15m', label: '15 min', hint: '15s' },
  { value: '1h', label: '1 godz.', hint: '1m' },
  { value: '6h', label: '6 godz.', hint: '5m' },
  { value: '24h', label: '24 godz.', hint: '15m' },
];

export function FilterToolbar({ services, bucketSize }: FilterToolbarProps) {
  const queryClient = useQueryClient();
  const {
    window,
    service,
    liveMode,
    sseState,
    lastUpdatedAt,
    brushRange,
    simulatorFeedback,
    setWindow,
    setService,
    setLiveMode,
    setBrushRange,
    setBackendOffline,
    setSimulatorFeedback,
  } = useDashboardStore();

  const [busyScenario, setBusyScenario] = useState<SimulationScenario | null>(null);

  const handleSimulate = async (scenario: SimulationScenario) => {
    setBusyScenario(scenario);
    setSimulatorFeedback(null);
    try {
      const batch = buildSimulationBatch(scenario, service);
      const res = await ingestEventBatch(batch);
      setBackendOffline(false);
      const label =
        scenario === 'latency_spike'
          ? 'Wysłano skok opóźnień p95'
          : scenario === 'error_wave'
            ? 'Wysłano falę błędów 5xx'
            : 'Wysłano paczkę ruchu';
      setSimulatorFeedback(`${label} (${res.accepted} zdarzeń -> POST /api/events)`);
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['metrics'] }),
        queryClient.invalidateQueries({ queryKey: ['endpoints'] }),
        queryClient.invalidateQueries({ queryKey: ['logs'] }),
      ]);
    } catch (err) {
      if (err instanceof ApiUnavailableError) {
        setBackendOffline(true);
        setSimulatorFeedback('Brak połączenia z FastAPI — uruchom backend, aby wysłać paczkę.');
      } else {
        setSimulatorFeedback('Nie udało się wysłać paczki zdarzeń.');
      }
    } finally {
      setBusyScenario(null);
    }
  };

  return (
    <section
      aria-label="Filtry widoku i symulator obciążenia"
      className="rounded-lg border border-slate-800/90 bg-[#11192C] px-4 py-3.5"
    >
      <div className="flex flex-col gap-3 xl:flex-row xl:items-center xl:justify-between">
        {/* Lewa strona: Zakres czasu + Serwis + Tryb odświeżania */}
        <div className="flex flex-wrap items-center gap-3">
          <div
            role="group"
            aria-label="Okno czasowe"
            className="inline-flex items-center rounded-md border border-slate-800 bg-[#0B1120] p-1"
          >
            {WINDOWS.map((item) => {
              const active = window === item.value;
              return (
                <button
                  key={item.value}
                  type="button"
                  onClick={() => setWindow(item.value)}
                  className={`rounded px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    active
                      ? 'bg-sky-500/20 text-sky-200 border border-sky-500/40'
                      : 'text-slate-400 hover:text-slate-100 border border-transparent'
                  }`}
                >
                  {item.label}
                </button>
              );
            })}
          </div>

          <div className="flex items-center gap-2">
            <label htmlFor="service-select" className="text-xs font-medium text-slate-400 whitespace-nowrap">
              Serwis:
            </label>
            <select
              id="service-select"
              value={service}
              onChange={(e) => setService(e.target.value)}
              className="rounded-md border border-slate-800 bg-[#0B1120] px-3 py-1.5 text-xs font-medium text-slate-200 focus:border-sky-500/60 focus:outline-none cursor-pointer"
            >
              <option value="all">Wszystkie serwisy</option>
              {services.map((svc) => (
                <option key={svc} value={svc}>
                  {svc}
                </option>
              ))}
            </select>
          </div>

          <button
            type="button"
            onClick={() => setLiveMode(!liveMode)}
            className={`inline-flex items-center gap-2 rounded-md border px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              liveMode
                ? 'border-emerald-500/40 bg-emerald-500/10 text-emerald-300 hover:bg-emerald-500/20'
                : 'border-slate-700 bg-slate-800/70 text-slate-300 hover:bg-slate-800'
            }`}
          >
            {liveMode ? (
              <>
                <span
                  aria-hidden="true"
                  className={`h-2 w-2 rounded-full ${
                    sseState === 'connected'
                      ? 'bg-emerald-400'
                      : sseState === 'error'
                        ? 'bg-red-400'
                        : 'bg-amber-400'
                  }`}
                />
                <Pause className="h-3.5 w-3.5" />
                Na żywo · SSE 5s
              </>
            ) : (
              <>
                <Play className="h-3.5 w-3.5" />
                Wstrzymane · Wznów SSE
              </>
            )}
          </button>

          <div className="hidden sm:flex items-center gap-2 text-xs text-slate-400 font-mono tabular-nums">
            <span>Kubełek: {bucketSize ?? WINDOWS.find((w) => w.value === window)?.hint}</span>
            {lastUpdatedAt && (
              <>
                <span aria-hidden="true">·</span>
                <span>Aktualizacja: {formatTimestampShort(lastUpdatedAt)}</span>
              </>
            )}
          </div>
        </div>

        {/* Prawa strona: Ręczne wyzwalanie anomalii i paczek na POST /api/events */}
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-xs font-medium text-slate-400 mr-1 whitespace-nowrap">
            Symulator POST /api/events:
          </span>
          <button
            type="button"
            disabled={busyScenario !== null}
            onClick={() => handleSimulate('latency_spike')}
            className="inline-flex items-center gap-1.5 rounded-md border border-amber-500/40 bg-amber-500/10 px-3 py-1.5 text-xs font-medium text-amber-200 hover:bg-amber-500/20 disabled:opacity-50 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <AlertTriangle className="h-3.5 w-3.5" />
            {busyScenario === 'latency_spike' ? 'Wysyłanie...' : 'Symuluj skok p95'}
          </button>
          <button
            type="button"
            disabled={busyScenario !== null}
            onClick={() => handleSimulate('error_wave')}
            className="inline-flex items-center gap-1.5 rounded-md border border-red-500/40 bg-red-500/10 px-3 py-1.5 text-xs font-medium text-red-200 hover:bg-red-500/20 disabled:opacity-50 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Flame className="h-3.5 w-3.5" />
            {busyScenario === 'error_wave' ? 'Wysyłanie...' : 'Symuluj falę 5xx'}
          </button>
          <button
            type="button"
            disabled={busyScenario !== null}
            onClick={() => handleSimulate('normal_burst')}
            className="inline-flex items-center gap-1.5 rounded-md border border-slate-700 bg-slate-800/80 px-3 py-1.5 text-xs font-medium text-slate-200 hover:bg-slate-800 disabled:opacity-50 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Activity className="h-3.5 w-3.5" />
            {busyScenario === 'normal_burst' ? 'Wysyłanie...' : 'Paczka ruchu'}
          </button>
        </div>
      </div>

      {(brushRange || simulatorFeedback) && (
        <div className="mt-3 flex flex-wrap items-center justify-between gap-3 border-t border-slate-800/80 pt-2.5 text-xs">
          {brushRange ? (
            <div className="flex items-center gap-2 text-sky-300 font-mono tabular-nums">
              <span>
                Zaznaczony przedział na osi X: {formatTimestampShort(brushRange.start)} –{' '}
                {formatTimestampShort(brushRange.end)}
              </span>
              <button
                type="button"
                onClick={() => setBrushRange(null)}
                className="inline-flex items-center gap-1 rounded border border-sky-500/30 bg-sky-500/10 px-2 py-0.5 text-sky-200 hover:bg-sky-500/20 cursor-pointer"
              >
                <X className="h-3 w-3" />
                Wyczyść zakres
              </button>
            </div>
          ) : (
            <div />
          )}
          {simulatorFeedback && (
            <span className="text-slate-300 font-mono">{simulatorFeedback}</span>
          )}
        </div>
      )}
    </section>
  );
}
