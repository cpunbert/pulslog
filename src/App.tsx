import { useEffect } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  ApiUnavailableError,
  buildStreamUrl,
  fetchEndpoints,
  fetchLogs,
  fetchMetrics,
  fetchServices,
} from '@/src/api/client';
import { AnomalyFeed } from '@/src/components/AnomalyFeed';
import { BackendOfflineBanner } from '@/src/components/BackendOfflineBanner';
import { ChartsGrid } from '@/src/components/ChartsGrid';
import { EndpointRanking } from '@/src/components/EndpointRanking';
import { EventDetailDrawer } from '@/src/components/EventDetailDrawer';
import { FilterToolbar } from '@/src/components/FilterToolbar';
import { KpiStrip } from '@/src/components/KpiStrip';
import { LogInspector } from '@/src/components/LogInspector';
import { TopBar } from '@/src/components/TopBar';
import { useDashboardStore } from '@/src/store/useDashboardStore';
import type { AnomalyAlert, EndpointsResponse, MetricsResponse } from '@/src/types/telemetry';

export default function App() {
  const queryClient = useQueryClient();
  const {
    window: timeWindow,
    service,
    liveMode,
    brushRange,
    statusFilter,
    endpointFilter,
    traceQuery,
    logPage,
    backendOffline,
    setSseState,
    setLastUpdatedAt,
    pushAlerts,
    setBackendOffline,
  } = useDashboardStore();

  const servicesQuery = useQuery({
    queryKey: ['services'],
    queryFn: fetchServices,
    retry: false,
  });

  const metricsQuery = useQuery({
    queryKey: ['metrics', timeWindow, service],
    queryFn: () => fetchMetrics(timeWindow, service),
    retry: false,
  });

  const endpointsQuery = useQuery({
    queryKey: ['endpoints', timeWindow, service],
    queryFn: () => fetchEndpoints(timeWindow, service),
    retry: false,
  });

  const logsQuery = useQuery({
    queryKey: [
      'logs',
      timeWindow,
      service,
      brushRange?.start ?? null,
      brushRange?.end ?? null,
      statusFilter,
      endpointFilter,
      traceQuery,
      logPage,
    ],
    queryFn: () =>
      fetchLogs({
        window: timeWindow,
        service,
        brushRange,
        status: statusFilter,
        endpoint: endpointFilter,
        traceId: traceQuery,
        page: logPage,
        pageSize: 20,
      }),
    retry: false,
  });

  // Wykrywanie braku połączenia z backendem FastAPI
  useEffect(() => {
    const errors = [
      servicesQuery.error,
      metricsQuery.error,
      endpointsQuery.error,
      logsQuery.error,
    ].filter(Boolean);

    const hasOfflineError = errors.some((err) => err instanceof ApiUnavailableError);
    if (hasOfflineError) {
      setBackendOffline(true);
    } else if (metricsQuery.isSuccess || logsQuery.isSuccess) {
      setBackendOffline(false);
    }
  }, [
    servicesQuery.error,
    metricsQuery.error,
    endpointsQuery.error,
    logsQuery.error,
    metricsQuery.isSuccess,
    logsQuery.isSuccess,
    setBackendOffline,
  ]);

  useEffect(() => {
    if (metricsQuery.dataUpdatedAt) {
      setLastUpdatedAt(new Date(metricsQuery.dataUpdatedAt).toISOString());
    }
  }, [metricsQuery.dataUpdatedAt, setLastUpdatedAt]);

  // Strumień Server-Sent Events (SSE) co 5 sekund
  useEffect(() => {
    if (!liveMode || backendOffline) {
      setSseState(liveMode ? 'error' : 'paused');
      return;
    }

    setSseState('connecting');
    const url = buildStreamUrl(timeWindow, service);
    const source = new EventSource(url);

    source.onopen = () => {
      setSseState('connected');
      setBackendOffline(false);
    };

    source.addEventListener('metrics_update', (event: MessageEvent) => {
      try {
        const parsed = JSON.parse(event.data) as {
          timestamp: string;
          metrics: MetricsResponse;
          endpoints: EndpointsResponse;
        };
        queryClient.setQueryData(['metrics', timeWindow, service], parsed.metrics);
        queryClient.setQueryData(['endpoints', timeWindow, service], parsed.endpoints);
        setLastUpdatedAt(parsed.timestamp);
        setSseState('connected');
        // Odśwież aktywną stronę surowych logów w tle, jeśli nie przeglądamy starszych stron
        if (logPage === 1 && !brushRange) {
          void queryClient.invalidateQueries({ queryKey: ['logs'] });
        }
      } catch {
        // Ignoruj niepoprawną ramkę JSON
      }
    });

    source.addEventListener('anomaly_alert', (event: MessageEvent) => {
      try {
        const parsed = JSON.parse(event.data) as { alerts?: AnomalyAlert[] };
        if (parsed.alerts && parsed.alerts.length > 0) {
          pushAlerts(parsed.alerts);
        }
      } catch {
        // Ignoruj niepoprawny alert
      }
    });

    source.onerror = () => {
      setSseState('error');
    };

    return () => {
      source.close();
    };
  }, [
    liveMode,
    backendOffline,
    timeWindow,
    service,
    logPage,
    brushRange,
    queryClient,
    setSseState,
    setLastUpdatedAt,
    pushAlerts,
    setBackendOffline,
  ]);

  const handleManualRefresh = () => {
    setBackendOffline(false);
    void Promise.all([
      servicesQuery.refetch(),
      metricsQuery.refetch(),
      endpointsQuery.refetch(),
      logsQuery.refetch(),
    ]);
  };

  const isRefreshing =
    metricsQuery.isFetching || endpointsQuery.isFetching || logsQuery.isFetching;

  const apiError =
    (!backendOffline &&
      (metricsQuery.error || endpointsQuery.error || logsQuery.error || servicesQuery.error)) ||
    null;

  const metrics = metricsQuery.data;
  const endpoints = endpointsQuery.data;
  const logs = logsQuery.data;

  return (
    <div className="min-h-screen bg-[#0B1120] text-slate-100">
      <TopBar onManualRefresh={handleManualRefresh} isRefreshing={isRefreshing} />

      <main className="mx-auto max-w-[1440px] space-y-5 px-6 py-6">
        {backendOffline && <BackendOfflineBanner onRetry={handleManualRefresh} />}
        {apiError && (
          <div
            role="alert"
            className="rounded-lg border border-red-500/40 bg-red-950/30 px-4 py-3 text-xs text-red-200"
          >
            Błąd zapytania do API:{' '}
            <span className="font-mono">
              {apiError instanceof Error ? apiError.message : 'Nieznany błąd'}
            </span>
          </div>
        )}

        <FilterToolbar
          services={servicesQuery.data ?? []}
          bucketSize={metrics?.bucket_size}
        />

        <KpiStrip
          kpi={metrics?.kpi}
          bucketSize={metrics?.bucket_size}
          isLoading={metricsQuery.isLoading}
        />

        <AnomalyFeed buckets={metrics?.buckets ?? []} />

        <ChartsGrid
          buckets={metrics?.buckets ?? []}
          window={timeWindow}
          isLoading={metricsQuery.isLoading}
        />

        <EndpointRanking
          slowest={endpoints?.slowest ?? []}
          mostErroneous={endpoints?.most_erroneous ?? []}
          isLoading={endpointsQuery.isLoading}
        />

        <LogInspector
          items={logs?.items ?? []}
          total={logs?.total ?? 0}
          page={logs?.page ?? logPage}
          pageSize={logs?.page_size ?? 20}
          isLoading={logsQuery.isLoading}
        />
      </main>

      <EventDetailDrawer />
    </div>
  );
}
