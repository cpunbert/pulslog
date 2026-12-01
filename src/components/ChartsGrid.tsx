import { useEffect, useRef } from 'react';
import * as echarts from 'echarts';
import { useDashboardStore } from '@/src/store/useDashboardStore';
import type { MetricBucket, TimeWindow } from '@/src/types/telemetry';
import { formatBucketAxisLabel, formatDateTimeFull } from '@/src/utils/format';

interface ChartsGridProps {
  buckets: MetricBucket[];
  window: TimeWindow;
  isLoading: boolean;
}

const CHART_GROUP = 'pulslog-telemetry-sync';

function estimateBucketWidthMs(buckets: MetricBucket[]): number {
  if (buckets.length < 2) return 60_000;
  const t0 = new Date(buckets[0].bucket).getTime();
  const t1 = new Date(buckets[1].bucket).getTime();
  const diff = t1 - t0;
  return Number.isFinite(diff) && diff > 0 ? diff : 60_000;
}

export function ChartsGrid({ buckets, window, isLoading }: ChartsGridProps) {
  const latencyRef = useRef<HTMLDivElement | null>(null);
  const trafficRef = useRef<HTMLDivElement | null>(null);
  const latencyChartRef = useRef<echarts.ECharts | null>(null);
  const trafficChartRef = useRef<echarts.ECharts | null>(null);
  const bucketsRef = useRef<MetricBucket[]>(buckets);
  bucketsRef.current = buckets;

  const { setBrushRange, brushRange } = useDashboardStore();

  useEffect(() => {
    if (!latencyRef.current || !trafficRef.current) return;

    const latencyChart = echarts.init(latencyRef.current, undefined, { renderer: 'canvas' });
    const trafficChart = echarts.init(trafficRef.current, undefined, { renderer: 'canvas' });

    latencyChart.group = CHART_GROUP;
    trafficChart.group = CHART_GROUP;
    echarts.connect(CHART_GROUP);

    latencyChartRef.current = latencyChart;
    trafficChartRef.current = trafficChart;

    // Obsługa wyboru zakresu na osi X (brush)
    latencyChart.on('brushSelected', (params: unknown) => {
      const event = params as {
        batch?: Array<{ areas?: Array<{ coordRange?: [number, number] }> }>;
      };
      const areas = event.batch?.[0]?.areas;
      if (!areas || areas.length === 0) return;
      const range = areas[0].coordRange;
      if (!range) return;
      const currentBuckets = bucketsRef.current;
      if (currentBuckets.length === 0) return;

      const startIdx = Math.max(0, Math.min(currentBuckets.length - 1, Math.floor(range[0])));
      const endIdx = Math.max(startIdx, Math.min(currentBuckets.length - 1, Math.ceil(range[1])));
      const widthMs = estimateBucketWidthMs(currentBuckets);

      const startIso = currentBuckets[startIdx].bucket;
      const endIso = new Date(new Date(currentBuckets[endIdx].bucket).getTime() + widthMs).toISOString();
      setBrushRange({ start: startIso, end: endIso });
    });

    // Obsługa czyszczenia brush z poziomu paska narzędzi ECharts
    latencyChart.on('brush', (params: unknown) => {
      const event = params as { command?: string };
      if (event.command === 'clear') {
        setBrushRange(null);
      }
    });

    const handleResize = () => {
      latencyChart.resize();
      trafficChart.resize();
    };

    const observer = new ResizeObserver(handleResize);
    observer.observe(latencyRef.current);
    observer.observe(trafficRef.current);

    return () => {
      observer.disconnect();
      echarts.disconnect(CHART_GROUP);
      latencyChart.dispose();
      trafficChart.dispose();
      latencyChartRef.current = null;
      trafficChartRef.current = null;
    };
  }, [setBrushRange]);

  useEffect(() => {
    const latencyChart = latencyChartRef.current;
    const trafficChart = trafficChartRef.current;
    if (!latencyChart || !trafficChart) return;

    const xLabels = buckets.map((b) => formatBucketAxisLabel(b.bucket, window));
    const p50 = buckets.map((b) => b.p50_ms);
    const p95 = buckets.map((b) => b.p95_ms);
    const p99 = buckets.map((b) => b.p99_ms);

    const anomalyPoints = buckets
      .map((b, idx) =>
        b.is_anomaly
          ? {
              name: b.anomaly_reason ?? 'Anomalia',
              coord: [idx, b.p95_ms],
              value: `${b.p95_ms.toFixed(0)} ms`,
            }
          : null,
      )
      .filter((p): p is NonNullable<typeof p> => p !== null);

    const anomalyAreas: Array<[{ xAxis: number }, { xAxis: number }]> = buckets
      .map((b, idx): [{ xAxis: number }, { xAxis: number }] | null =>
        b.is_anomaly
          ? [{ xAxis: idx }, { xAxis: Math.min(buckets.length - 1, idx + 1) }]
          : null,
      )
      .filter((area): area is [{ xAxis: number }, { xAxis: number }] => area !== null);

    const latencyOption: echarts.EChartsOption = {
      animationDuration: 220,
      backgroundColor: 'transparent',
      grid: { left: 56, right: 24, top: 44, bottom: 58 },
      tooltip: {
        trigger: 'axis',
        backgroundColor: '#0F172A',
        borderColor: '#334155',
        borderWidth: 1,
        textStyle: { color: '#F1F5F9', fontSize: 12, fontFamily: 'JetBrains Mono, monospace' },
        formatter: (params: unknown) => {
          const list = Array.isArray(params) ? params : [];
          if (list.length === 0) return '';
          const idx = (list[0] as { dataIndex?: number }).dataIndex ?? 0;
          const b = buckets[idx];
          if (!b) return '';
          const anomalyLine = b.is_anomaly
            ? `<div style="margin-top:6px;padding-top:6px;border-top:1px solid #334155;color:#FCA5A5;font-weight:600;">Anomalia: ${b.anomaly_reason ?? 'Przekroczenie progu'}</div>`
            : '';
          return `
            <div style="min-width:210px;">
              <div style="color:#94A3B8;margin-bottom:6px;">${formatDateTimeFull(b.bucket)}</div>
              <div>p99: <strong style="color:#F87171;">${b.p99_ms.toFixed(1)} ms</strong></div>
              <div>p95: <strong style="color:#FBBF24;">${b.p95_ms.toFixed(1)} ms</strong></div>
              <div>p50: <strong style="color:#38BDF8;">${b.p50_ms.toFixed(1)} ms</strong></div>
              <div style="margin-top:4px;color:#94A3B8;">Zdarzenia: ${b.event_count} · RPS: ${b.rps.toFixed(2)}</div>
              ${anomalyLine}
            </div>
          `;
        },
      },
      legend: {
        top: 6,
        left: 8,
        textStyle: { color: '#94A3B8', fontSize: 12 },
        itemWidth: 14,
        itemHeight: 8,
      },
      toolbox: {
        top: 2,
        right: 12,
        iconStyle: { borderColor: '#94A3B8' },
        emphasis: { iconStyle: { borderColor: '#38BDF8' } },
        feature: {
          brush: {
            type: ['lineX', 'clear'],
            title: {
              lineX: 'Zaznacz przedział czasu na osi X',
              clear: 'Wyczyść zaznaczenie',
            },
          },
        },
      },
      brush: {
        xAxisIndex: 0,
        brushLink: 'all',
        outOfBrush: { colorAlpha: 0.25 },
        brushStyle: {
          borderWidth: 1,
          color: 'rgba(56, 189, 248, 0.14)',
          borderColor: 'rgba(56, 189, 248, 0.7)',
        },
      },
      axisPointer: {
        link: [{ xAxisIndex: 'all' }],
      },
      xAxis: {
        type: 'category',
        data: xLabels,
        boundaryGap: false,
        axisLine: { lineStyle: { color: '#334155' } },
        axisLabel: { color: '#94A3B8', fontSize: 11, fontFamily: 'JetBrains Mono, monospace' },
      },
      yAxis: {
        type: 'value',
        name: 'ms',
        nameTextStyle: { color: '#64748B', fontSize: 11 },
        splitLine: { lineStyle: { color: 'rgba(51, 65, 85, 0.45)' } },
        axisLabel: { color: '#94A3B8', fontSize: 11, fontFamily: 'JetBrains Mono, monospace' },
      },
      dataZoom: [
        { type: 'inside', xAxisIndex: 0 },
        {
          type: 'slider',
          xAxisIndex: 0,
          height: 20,
          bottom: 10,
          borderColor: '#1E293B',
          backgroundColor: '#0B1120',
          fillerColor: 'rgba(56, 189, 248, 0.15)',
          handleStyle: { color: '#38BDF8' },
          textStyle: { color: '#94A3B8', fontSize: 10 },
        },
      ],
      series: [
        {
          name: 'p50',
          type: 'line',
          data: p50,
          showSymbol: false,
          smooth: 0.2,
          lineStyle: { width: 2, color: '#38BDF8' },
          itemStyle: { color: '#38BDF8' },
        },
        {
          name: 'p95',
          type: 'line',
          data: p95,
          showSymbol: false,
          smooth: 0.2,
          lineStyle: { width: 2.2, color: '#F59E0B' },
          itemStyle: { color: '#F59E0B' },
          markPoint: {
            symbol: 'circle',
            symbolSize: 9,
            itemStyle: { color: '#EF4444', borderColor: '#0B1120', borderWidth: 1.5 },
            label: { show: false },
            data: anomalyPoints,
          },
          markArea: {
            silent: true,
            itemStyle: { color: 'rgba(239, 68, 68, 0.10)' },
            data: anomalyAreas,
          },
        },
        {
          name: 'p99',
          type: 'line',
          data: p99,
          showSymbol: false,
          smooth: 0.2,
          lineStyle: { width: 1.6, type: 'dashed', color: '#F87171' },
          itemStyle: { color: '#F87171' },
        },
      ],
    };

    const c2xx = buckets.map((b) => b.count_2xx);
    const c4xx = buckets.map((b) => b.count_4xx);
    const c5xx = buckets.map((b) => b.count_5xx);
    const errPct = buckets.map((b) => Number((b.error_rate * 100).toFixed(2)));

    const trafficOption: echarts.EChartsOption = {
      animationDuration: 220,
      backgroundColor: 'transparent',
      grid: { left: 52, right: 54, top: 44, bottom: 58 },
      tooltip: {
        trigger: 'axis',
        backgroundColor: '#0F172A',
        borderColor: '#334155',
        borderWidth: 1,
        textStyle: { color: '#F1F5F9', fontSize: 12, fontFamily: 'JetBrains Mono, monospace' },
        formatter: (params: unknown) => {
          const list = Array.isArray(params) ? params : [];
          if (list.length === 0) return '';
          const idx = (list[0] as { dataIndex?: number }).dataIndex ?? 0;
          const b = buckets[idx];
          if (!b) return '';
          return `
            <div style="min-width:200px;">
              <div style="color:#94A3B8;margin-bottom:6px;">${formatDateTimeFull(b.bucket)}</div>
              <div>2xx: <strong style="color:#38BDF8;">${b.count_2xx}</strong></div>
              <div>4xx: <strong style="color:#F59E0B;">${b.count_4xx}</strong></div>
              <div>5xx: <strong style="color:#EF4444;">${b.count_5xx}</strong></div>
              <div style="margin-top:4px;border-top:1px solid #334155;padding-top:4px;">
                Error Rate (5xx): <strong>${(b.error_rate * 100).toFixed(2)}%</strong>
              </div>
            </div>
          `;
        },
      },
      legend: {
        top: 6,
        left: 8,
        textStyle: { color: '#94A3B8', fontSize: 12 },
        itemWidth: 12,
        itemHeight: 8,
      },
      axisPointer: {
        link: [{ xAxisIndex: 'all' }],
      },
      xAxis: {
        type: 'category',
        data: xLabels,
        axisLine: { lineStyle: { color: '#334155' } },
        axisLabel: { color: '#94A3B8', fontSize: 11, fontFamily: 'JetBrains Mono, monospace' },
      },
      yAxis: [
        {
          type: 'value',
          name: 'żądania',
          nameTextStyle: { color: '#64748B', fontSize: 11 },
          splitLine: { lineStyle: { color: 'rgba(51, 65, 85, 0.45)' } },
          axisLabel: { color: '#94A3B8', fontSize: 11, fontFamily: 'JetBrains Mono, monospace' },
        },
        {
          type: 'value',
          name: 'Error %',
          min: 0,
          max: (val) => (Number.isFinite(val.max) ? Math.max(10, Math.ceil(val.max * 1.2)) : 10),
          nameTextStyle: { color: '#64748B', fontSize: 11 },
          splitLine: { show: false },
          axisLabel: {
            color: '#F87171',
            fontSize: 11,
            fontFamily: 'JetBrains Mono, monospace',
            formatter: '{value}%',
          },
        },
      ],
      dataZoom: [
        { type: 'inside', xAxisIndex: 0 },
        {
          type: 'slider',
          xAxisIndex: 0,
          height: 20,
          bottom: 10,
          borderColor: '#1E293B',
          backgroundColor: '#0B1120',
          fillerColor: 'rgba(56, 189, 248, 0.15)',
          handleStyle: { color: '#38BDF8' },
          textStyle: { color: '#94A3B8', fontSize: 10 },
        },
      ],
      series: [
        {
          name: '2xx',
          type: 'bar',
          stack: 'http',
          data: c2xx,
          itemStyle: { color: 'rgba(56, 189, 248, 0.65)' },
        },
        {
          name: '4xx',
          type: 'bar',
          stack: 'http',
          data: c4xx,
          itemStyle: { color: '#F59E0B' },
        },
        {
          name: '5xx',
          type: 'bar',
          stack: 'http',
          data: c5xx,
          itemStyle: { color: '#EF4444' },
        },
        {
          name: 'Error Rate %',
          type: 'line',
          yAxisIndex: 1,
          data: errPct,
          showSymbol: false,
          smooth: 0.2,
          lineStyle: { width: 2, color: '#FB7185' },
          itemStyle: { color: '#FB7185' },
        },
      ],
    };

    latencyChart.setOption(latencyOption, { notMerge: true });
    trafficChart.setOption(trafficOption, { notMerge: true });
  }, [buckets, window]);

  // Gdy użytkownik wyczyści brushRange z paska narzędzi, wyczyść też nakładkę brush w ECharts
  useEffect(() => {
    if (!brushRange && latencyChartRef.current) {
      latencyChartRef.current.dispatchAction({ type: 'brush', areas: [] });
    }
  }, [brushRange]);

  return (
    <section
      id="wykresy"
      aria-label="Zsynchronizowane wykresy szeregów czasowych"
      className="grid grid-cols-1 gap-5 xl:grid-cols-2"
    >
      <div className="rounded-lg border border-slate-800/90 bg-[#11192C] p-4">
        <div className="mb-2 flex flex-wrap items-baseline justify-between gap-2">
          <div>
            <h2 className="text-sm font-semibold text-slate-100">
              Opóźnienia żądań (p50, p95, p99)
            </h2>
            <p className="text-xs text-slate-400">
              Czerwone punkty i pasma oznaczają anomalie statystyczne · użyj pędzla osi X do
              filtrowania logów
            </p>
          </div>
          {isLoading && buckets.length === 0 && (
            <span className="text-xs text-slate-400 font-mono">Ładowanie serii...</span>
          )}
        </div>
        <div ref={latencyRef} className="h-[320px] w-full" />
      </div>

      <div className="rounded-lg border border-slate-800/90 bg-[#11192C] p-4">
        <div className="mb-2 flex flex-wrap items-baseline justify-between gap-2">
          <div>
            <h2 className="text-sm font-semibold text-slate-100">
              Ruch HTTP i kody odpowiedzi (2xx / 4xx / 5xx)
            </h2>
            <p className="text-xs text-slate-400">
              Kursor i powiększenie zsynchronizowane z wykresem opóźnień · Error Rate = udział 5xx
            </p>
          </div>
        </div>
        <div ref={trafficRef} className="h-[320px] w-full" />
      </div>
    </section>
  );
}
